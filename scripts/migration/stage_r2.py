#!/usr/bin/env python3
"""Inventory and stage private objects in a NEW R2 Standard bucket.

Dry-run by default. No deletes, ACL changes, or replacement of existing objects.
All source bytes are kept in a private, resumable cache with SHA-256 receipts.
"""
import argparse
import hashlib
import json
import mimetypes
import os
import re
from pathlib import Path, PurePosixPath
from urllib.parse import quote
from urllib.request import Request, build_opener
from urllib.error import HTTPError
from backup_storage import PROJECT, BUCKETS, NoRedirect, digest

def inventory(snapshot):
    entries = {}
    for item in json.loads((snapshot / "storage-objects.json").read_text()):
        bucket, name = item["bucket_id"], item["name"]
        meta = item.get("metadata") or {}
        if meta.get("size") is None:
            raise ValueError("Storage inventory lacks size")
        add(entries, bucket, name, int(meta["size"]), "supabase", meta.get("mimetype"))
    # R2 books are authoritative in R2 even if an older Supabase copy also exists.
    for path in sorted(snapshot.glob("public.books-*.jsonl")):
        for line in path.read_text().splitlines():
            if not line.strip():
                continue
            b = json.loads(line)
            if b.get("source_type") == "upload" and b.get("file_provider") == "r2":
                add(entries, "library-files", b["file_path"], int(b["file_size"]), "r2", None)
    return sorted(entries.values(), key=lambda item: item["key"])

def add(entries, bucket, name, size, source, mime):
    parts = name.split("/")
    if bucket not in BUCKETS or any(p in ("", ".", "..") for p in parts) or "\\" in name or not 0 < size <= 100 * 1024 * 1024:
        raise ValueError("Invalid storage entry")
    key = bucket + "/" + name
    old = entries.get(key)
    if old and old["size"] != size:
        raise ValueError("Conflicting source sizes")
    entries[key] = {"key": key, "bucket": bucket, "name": name, "size": size,
                    "source": source, "mime": mime or mimetypes.guess_type(name)[0] or "application/octet-stream"}

def read_bytes(source, path, expected):
    temp = path.with_name(path.name + ".partial")
    temp.unlink(missing_ok=True)
    try:
        size = 0
        with temp.open("xb") as out:
            while chunk := source.read(1024 * 1024):
                size += len(chunk)
                if size > expected:
                    raise ValueError("Source larger than inventory")
                out.write(chunk)
        if size != expected:
            raise ValueError("Source size differs from inventory")
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)
    return digest(path)

def status(exc):
    return getattr(exc, "response", {}).get("ResponseMetadata", {}).get("HTTPStatusCode")

def verify_remote(s3, bucket, key, expected_hash, expected_size):
    result = s3.get_object(Bucket=bucket, Key=key)
    h = hashlib.sha256()
    size = 0
    with result["Body"] as body:
        while chunk := body.read(1024 * 1024):
            size += len(chunk)
            h.update(chunk)
            if size > expected_size:
                raise ValueError("Destination size mismatch")
    if size != expected_size or h.hexdigest() != expected_hash:
        raise ValueError("Destination differs; no overwrite performed")

def client(prefix, account):
    import boto3
    from botocore.config import Config
    return boto3.client("s3", endpoint_url="https://" + account + ".r2.cloudflarestorage.com",
                        aws_access_key_id=os.environ[prefix + "_ACCESS_KEY_ID"],
                        aws_secret_access_key=os.environ[prefix + "_SECRET_ACCESS_KEY"],
                        region_name="auto", config=Config(signature_version="s3v4",
                        retries={"max_attempts": 3, "mode": "standard"},
                        request_checksum_calculation="when_required",
                        response_checksum_validation="when_required"))

def save_json(path, payload):
    temp = path.with_name(path.name + ".tmp")
    temp.write_text(json.dumps(payload, ensure_ascii=False, indent=2))
    temp.replace(path)

def main():
    os.umask(0o077)
    p = argparse.ArgumentParser()
    p.add_argument("snapshot", type=Path)
    p.add_argument("cache", type=Path)
    p.add_argument("--bucket", required=True, help="New private R2 Standard bucket")
    p.add_argument("--old-bucket", help="Existing R2 bucket with books/ keys")
    p.add_argument("--apply", action="store_true")
    args = p.parse_args()
    if args.bucket == args.old_bucket:
        p.error("Use a separate destination bucket")
    for name in (args.bucket, args.old_bucket):
        if name and not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,61}[a-z0-9]", name):
            p.error("Invalid bucket name")
    entries = inventory(args.snapshot)
    print("Objects:", len(entries), "Bytes:", sum(i["size"] for i in entries),
          "R2 originals:", sum(i["source"] == "r2" for i in entries))
    if not args.apply:
        print("Dry run: no network or writes. Add --apply after creating a private Standard bucket.")
        return
    if not args.old_bucket and any(i["source"] == "r2" for i in entries):
        p.error("Existing --old-bucket is required for R2 originals")
    account = os.environ.get("R2_ACCOUNT_ID", "")
    if not re.fullmatch(r"[a-f0-9]{32}", account):
        p.error("Set your Cloudflare R2 account ID")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not key:
        p.error("Set SUPABASE_SERVICE_ROLE_KEY locally")
    dest = client("R2", account)
    old = client("OLD_R2", account) if args.old_bucket else None
    args.cache.mkdir(parents=True, exist_ok=True, mode=0o700)
    receipt = args.cache / "r2-stage-manifest.json"
    # Refuse to reuse cache for a different snapshot or destination.
    plan_id = hashlib.sha256(json.dumps(entries,sort_keys=True).encode()).hexdigest()
    state = json.loads(receipt.read_text()) if receipt.exists() else {"plan":plan_id,"bucket":args.bucket,"account":account,"verified":{}}
    if (state["plan"],state["bucket"],state["account"]) != (plan_id,args.bucket,account):
        p.error("Use a fresh cache for another snapshot or destination")
    opener = build_opener(NoRedirect())
    for index,item in enumerate(entries,1):
        k = item["key"]
        path = args.cache / "objects" / Path(*PurePosixPath(k).parts)
        path.parent.mkdir(parents=True, exist_ok=True)
        if not path.resolve().is_relative_to(args.cache.resolve()):
            raise ValueError("Cache path escapes root")
        cached = state["verified"].get(k)
        try:
            if cached and path.exists() and path.stat().st_size == item["size"] and digest(path) == cached["sha256"]:
                sha = cached["sha256"]
            elif item["source"] == "r2":
                obj = old.get_object(Bucket=args.old_bucket, Key="books/"+item["name"])
                with obj["Body"] as body:
                    sha = read_bytes(body,path,item["size"])
            else:
                url = PROJECT+"/storage/v1/object/authenticated/"+quote(item["bucket"],safe="")+"/"+quote(item["name"],safe="/")
                headers={"apikey":key}
                if not key.startswith("sb_secret_"):
                    headers["Authorization"]="Bearer "+key
                with opener.open(Request(url,headers=headers), timeout=60) as body:
                    sha = read_bytes(body,path,item["size"])
            # Retain the verified local source even if remote transfer fails.
            state["verified"][k] = {"sha256":sha,"bytes":item["size"],"remote":False}
            save_json(receipt,state)
            with path.open("rb") as body:
                try:
                    dest.put_object(Bucket=args.bucket,Key=k,Body=body,
                                    ContentLength=item["size"], ContentType=item["mime"],
                                    CacheControl="private, no-store", IfNoneMatch="*",
                                    Metadata={"sha256":sha}, StorageClass="STANDARD")
                except Exception as exc:
                    if status(exc) != 412:
                        raise
            verify_remote(dest,args.bucket,k,sha,item["size"])
            state["verified"][k]["remote"]=True
            save_json(receipt,state)
            print(f"Verified {index}/{len(entries)}",flush=True)
        except Exception as exc:
            # Avoid printing URLs, storage paths, user IDs or credentials.
            print(f"Stopped at object {index}/{len(entries)}: {type(exc).__name__}; HTTP {getattr(exc,'code',None) or status(exc)}. Resume with the same cache.",flush=True)
            raise SystemExit(1)
    if len(state["verified"]) != len(entries) or not all(i["remote"] for i in state["verified"].values()):
        raise SystemExit("Incomplete remote verification")
    print("All objects verified by SHA-256; originals preserved.")

if __name__ == "__main__":
    main()
