#!/usr/bin/env python3
"""Copy original bytes to a private local directory, without deleting cloud objects."""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import urllib.error
import urllib.parse
import urllib.request
import subprocess

PROJECT = "https://ghendeqnxybayhzhsjgz.supabase.co"
BUCKETS = {"editorial-images", "library-files", "profile-photos", "book-assets"}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def safe_path(root, bucket, name):
    path = PurePosixPath(name)
    if bucket not in BUCKETS or path.is_absolute() or any(part in ("..",".","") for part in path.parts) or not path.parts:
        raise ValueError("Unsafe storage path")
    dest=root.joinpath(bucket,*path.parts)
    dest.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    if not dest.resolve().is_relative_to(root.resolve()):
        raise ValueError("Path escapes backup root")
    return dest

def digest(path):
    h=hashlib.sha256()
    with path.open("rb") as f:
        for data in iter(lambda:f.read(1024*1024),b""):
            h.update(data)
    return h.hexdigest()

def main():
    os.umask(0o077)
    ap=argparse.ArgumentParser()
    ap.add_argument("snapshot",type=Path)
    ap.add_argument("output",type=Path)
    ap.add_argument("--r2-bucket",help="Existing private R2 bucket, for backup of already migrated PDFs; requires authenticated wrangler")
    args=ap.parse_args()
    key=os.environ.get("SUPABASE_SERVICE_ROLE_KEY","")
    if not key:
        raise SystemExit("Set SUPABASE_SERVICE_ROLE_KEY locally; never send it in chat or GitHub.")
    root=args.output
    root.mkdir(mode=0o700,parents=True,exist_ok=False)
    opener=urllib.request.build_opener(NoRedirect())
    manifest=[]
    failures=[]
    for item in json.loads((args.snapshot/"storage-objects.json").read_text()):
        bucket,name=item["bucket_id"],item["name"]
        dest=safe_path(root,bucket,name)
        temp=dest.with_name(dest.name+".partial")
        try:
            url=PROJECT+"/storage/v1/object/authenticated/"+urllib.parse.quote(bucket,safe="")+"/"+urllib.parse.quote(name,safe="/")
            headers={"apikey":key}
            if not key.startswith("sb_secret_"):
                headers["Authorization"]="Bearer "+key
            request=urllib.request.Request(url,headers=headers)
            with opener.open(request,timeout=60) as stream,temp.open("xb") as f:
                while (chunk:=stream.read(1024*1024)):
                    f.write(chunk)
            expected=(item.get("metadata") or {}).get("size")
            if expected is not None and temp.stat().st_size!=int(expected):
                raise ValueError("Size mismatch")
            temp.rename(dest)
            manifest.append({"bucket":bucket,"name":name,"bytes":dest.stat().st_size,"sha256":digest(dest)})
        except Exception as e:
            failures.append({"bucket":bucket,"name":name,"error":type(e).__name__,"http":getattr(e,"code",None)})
            temp.unlink(missing_ok=True)
            if getattr(e,"code",None)==402:
                break
    # The R2 catalogue stores paths relative to the old private "books/" prefix.
    if args.r2_bucket:
        for source in sorted(args.snapshot.glob("public.books-*.jsonl")):
            for line in source.read_text(encoding="utf-8").splitlines():
                if not line: continue
                book=json.loads(line)
                if book.get("file_provider")!="r2" or book.get("source_type")!="upload": continue
                name=book["file_path"]
                dest=safe_path(root,"library-files",name)
                temp=dest.with_name(dest.name+".r2.partial")
                try:
                    subprocess.run(["wrangler","r2","object","get",args.r2_bucket+"/books/"+name,"--file",str(temp),"--remote"],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
                    if temp.stat().st_size!=int(book["file_size"]):
                        raise ValueError("Size mismatch")
                    if dest.exists():
                        if digest(dest)!=digest(temp):
                            raise ValueError("R2 differs from Supabase copy")
                        temp.unlink()
                    else:
                        temp.rename(dest)
                    manifest.append({"bucket":"library-files","name":name,"provider":"r2","bytes":dest.stat().st_size,"sha256":digest(dest)})
                except Exception as e:
                    failures.append({"bucket":"library-files","name":name,"provider":"r2","error":type(e).__name__})
                    temp.unlink(missing_ok=True)
    (root/"storage-backup-manifest.json").write_text(json.dumps({"verified":manifest,"errors":failures,"r2_checked":bool(args.r2_bucket)},ensure_ascii=False,indent=2),encoding="utf-8")
    print("Verified:",len(manifest),"Errors:",len(failures),"R2 checked:",bool(args.r2_bucket))
    if failures:
        raise SystemExit(1)

if __name__=="__main__":
    main()
