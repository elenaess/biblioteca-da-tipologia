#!/usr/bin/env python3
"""Copy the verified snapshot's files using the authenticated Wrangler REST session.

Single operator only: the dedicated staging bucket must not be used by another
writer. The REST upload endpoint does not document atomic conditional PUT.
For concurrent writers use the S3 conditional implementation in stage_r2.py.
No deletes, no public bucket, no production changes.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import Request, build_opener
import fcntl

from stage_r2 import inventory, read_bytes, save_json
from backup_storage import PROJECT, NoRedirect, digest

OLD="biblioteca-da-tipologia"
DEST="biblioteca-migration-stage"
D1="35ffbdfe-b420-4c7f-b200-8d2e75b5dbbc"
ROOT=Path.home()/".biblioteca-migration-private"
REF="ghendeqnxybayhzhsjgz"
API="https://api.cloudflare.com/client/v4"

def cli(cmd, timeout=45):
    try:
        proc=subprocess.run(cmd,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,timeout=timeout)
    except subprocess.TimeoutExpired:
        raise RuntimeError("CLI timeout") from None
    if proc.returncode: raise RuntimeError("CLI failed")
    return json.loads(proc.stdout)

def cloud_token():
    data=cli(["npx","wrangler","auth","token","--json"])
    if data.get("type") not in ("oauth","api_token") or not data.get("token"):
        raise RuntimeError("Wrangler precisa de sessão OAuth ou API token")
    return data["token"]

class Cloud:
    def __init__(self):
        self.token=cloud_token()
        self.opener=build_opener(NoRedirect())
    def open(self,path,method="GET",data=None,headers=None):
        if not path.startswith("/accounts/"):
            raise ValueError("Invalid Cloudflare API path")
        for attempt in range(2):
            h={"Authorization":"Bearer "+self.token,**(headers or {})}
            try:
                return self.opener.open(Request(API+path,data=data,headers=h,method=method),timeout=120)
            except HTTPError as exc:
                if exc.code!=401 or attempt:raise
                exc.close()
                self.token=cloud_token()
    def json(self,path,**kwargs):
        with self.open(path,**kwargs) as resp:
            data=json.load(resp)
        if data.get("success") is not True:
            raise RuntimeError("Cloudflare API returned unsuccessful response")
        return data
    def account(self):
        candidates=set()
        val=os.environ.get("CLOUDFLARE_ACCOUNT_ID","")
        if re.fullmatch(r"[a-f0-9]{32}",val):candidates.add(val)
        try:
            info=cli(["npx","wrangler","whoami","--json"])
            def find(v):
                if isinstance(v,dict):
                    for k,x in v.items():
                        if k in ("id","account_id","accountId","accountID") and isinstance(x,str) and re.fullmatch(r"[a-f0-9]{32}",x):candidates.add(x)
                        elif isinstance(x,(dict,list)):find(x)
                elif isinstance(v,list):
                    for x in v:find(x)
            find(info)
        except (ValueError,RuntimeError):pass
        if not candidates:
            val=input("ID da conta Cloudflare (não é uma chave): ").strip()
            if re.fullmatch(r"[a-f0-9]{32}",val):candidates.add(val)
        found=[]
        for candidate in candidates:
            try:
                self.json(f"/accounts/{candidate}/d1/database/{D1}")
                for b in (OLD,DEST):
                    self.json(f"/accounts/{candidate}/r2/buckets/{b}")
                found.append(candidate)
            except HTTPError as e:
                e.close()
        if len(found)!=1:raise ValueError("Conta não identificada com D1 e buckets esperados. Confira o Wrangler.")
        self.id=found[0]
        print("Conta Cloudflare conferida.",flush=True)
    def bucket_path(self,bucket):
        if bucket not in (OLD,DEST):raise ValueError("Unexpected bucket")
        return f"/accounts/{self.id}/r2/buckets/{bucket}/objects"
    def object_path(self,bucket,key):
        return self.bucket_path(bucket)+"/"+quote(key,safe="")
    def objects(self,bucket):
        result={};cursor=None;seen=set()
        while True:
            q={"per_page":1000}
            if cursor:q["cursor"]=cursor
            response=self.json(self.bucket_path(bucket)+"?"+urlencode(q))
            for i in response["result"]:
                if i["key"] in result:raise ValueError("Duplicate R2 object")
                result[i["key"]]=i
            info=response.get("result_info") or {}
            if not info.get("is_truncated"):return result
            cursor=info.get("cursor")
            if not cursor or cursor in seen:raise ValueError("Invalid list pagination")
            seen.add(cursor)
    def get(self,bucket,key):
        return self.open(self.object_path(bucket,key))
    def present(self,bucket,key,expected,sha):
        try:
            response=self.get(bucket,key)
        except HTTPError as e:
            if e.code==404:e.close();return False
            raise
        with response:
            h=hashlib.sha256();total=0
            while piece:=response.read(1024*1024):
                total+=len(piece);h.update(piece)
                if total>expected:raise ValueError("Destination has different content; retained unchanged")
            if total!=expected or h.hexdigest()!=sha:raise ValueError("Destination has different content; retained unchanged")
        return True
    def put_new(self,key,path,size,mime,sha):
        # Preflight exact GET; never overwrite a known object. Stage must have
        # no other writer (the local process lock prevents accidental parallel runs).
        if self.present(DEST,key,size,sha):return
        headers={"Content-Type":mime,"Content-Length":str(size),"cf-r2-storage-class":"Standard"}
        self.json(self.object_path(DEST,key),method="PUT",data=path.read_bytes(),headers=headers)
        if not self.present(DEST,key,size,sha):raise ValueError("Verification failed")

def service_key():
    env=os.environ.get("SUPABASE_SERVICE_ROLE_KEY","").strip()
    if env:return env
    print("Obtendo credencial Supabase pela CLI (até 60 segundos no total)...",flush=True)
    base=[shutil.which("supabase")] if shutil.which("supabase") else ["npx","--offline","--yes","supabase"]
    for args in (
        base+["projects","api-keys","--project-ref",REF,"--output","json"],
        base+["projects","api-keys","--remote="+REF,"--reveal","--output","json"],
    ):
        try:
            keys=cli(args,timeout=30)
            if isinstance(keys,dict):keys=keys.get("keys",keys.get("data",[]))
            for row in keys:
                name=row.get("name")
                key=row.get("api_key") or row.get("apiKey") or row.get("key")
                if not isinstance(key,str) or len(key)<20 or "***" in key:continue
                if key.startswith("sb_secret_") or name=="service_role" and len(key.split("."))==3:
                    print("Credencial Supabase recuperada localmente pela sessão CLI.",flush=True)
                    return key
        except (ValueError,TypeError,RuntimeError):continue
    print("Não existe sessão CLI Supabase utilizável. Cole a service_role/secret APENAS neste terminal; não envie a chave nem esta parte da saída ao chat.",flush=True)
    return input("SUPABASE_SERVICE_ROLE_KEY: ").strip()

def supabase_open(key,item):
    url=PROJECT+"/storage/v1/object/authenticated/"+quote(item["bucket"],safe="")+"/"+quote(item["name"],safe="/")
    headers={"apikey":key}
    if not key.startswith("sb_secret_"):headers["Authorization"]="Bearer "+key
    # Redirects are prohibited, so no credentials can leave the known origin.
    return build_opener(NoRedirect()).open(Request(url,headers=headers),timeout=120)

def order_plan(items,old):
    # All R2-authoritative books first. Editorial old copies were verified
    # by the historical migration. Only use a candidate when the UUID and
    # length match; record "old_r2_editorial" separately for review. Supabase
    # remains untouched, and the final cutover needs an incremental snapshot.
    for item in items:
        old_key="books/"+item["name"] if item["source"]=="r2" else item["key"]
        candidate=old.get(old_key)
        if item["source"]=="r2":
            if not candidate or candidate.get("size")!=item["size"]:
                raise ValueError("Original R2 inexistente ou tamanho diferente")
            item["read_from"]="old_r2";item["old_key"]=old_key
        elif item["bucket"]=="editorial-images" and candidate and candidate.get("size")==item["size"]:
            # Reuse known historical copies only if the original object name
            # uses the immutable UUID pattern. The snapshot update time must
            # be no later than the R2 object creation/modification time.
            timestamp=item.get("updated_at")
            modified=candidate.get("last_modified")
            try:
                newer=dt.datetime.fromisoformat(modified.replace("Z","+00:00"))>=dt.datetime.fromisoformat(timestamp.replace("Z","+00:00"))
            except (ValueError,AttributeError,TypeError):newer=False
            if newer and re.fullmatch(r"[a-f0-9-]{36}\.(?:png|jpe?g|webp)",item["name"],re.I):
                item["read_from"]="old_r2_editorial";item["old_key"]=old_key
            else:item["read_from"]="supabase"
        else:item["read_from"]="supabase"
    return sorted(items,key=lambda item:(item["read_from"]=="supabase",item["key"]))

def main():
    os.umask(0o077)
    p=argparse.ArgumentParser()
    p.add_argument("--snapshot",type=Path,default=ROOT/"bdt-backup-2026-12-22")
    p.add_argument("--dry-run",action="store_true")
    args=p.parse_args()
    entries=inventory(args.snapshot)
    print("Inventário:",len(entries),"arquivos,",sum(i["size"] for i in entries),"bytes",flush=True)
    if args.dry_run:return
    cache=ROOT/"r2-session-cache";cache.mkdir(mode=0o700,parents=True,exist_ok=True)
    with (cache/"lock").open("a") as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        transfer(entries,args.snapshot,cache)

def transfer(entries,snapshot,cache):
    state_path=cache/"manifest.json"
    plan_id=hashlib.sha256(json.dumps(entries,sort_keys=True).encode()).hexdigest()
    state=json.loads(state_path.read_text()) if state_path.exists() else {"plan":plan_id,"verified":{}}
    if state["plan"]!=plan_id:raise ValueError("Snapshot differs from earlier run")
    cloud=Cloud();cloud.account()
    if state.get("account",cloud.id)!=cloud.id:raise ValueError("Cloudflare account changed")
    state["account"]=cloud.id
    state["bucket"]=DEST
    dest=cloud.objects(DEST)
    expected_keys={x["key"] for x in entries}
    if any(k not in expected_keys for k in dest):
        raise ValueError("Bucket de staging contém objetos inesperados, não será modificado")
    old=cloud.objects(OLD)
    timestamps={i["bucket_id"]+"/"+i["name"]:i.get("updated_at") for i in json.loads((snapshot/"storage-objects.json").read_text())}
    for item in entries:item["updated_at"]=timestamps.get(item["key"])
    entries=order_plan(entries,old)
    print("Origem R2:",sum(x["read_from"]!="supabase" for x in entries),
          "| Supabase:",sum(x["read_from"]=="supabase" for x in entries),flush=True)
    key=None
    completed=0
    for item in entries:
        obj=item["key"];size=item["size"];source=item["read_from"]
        path=cache/(hashlib.sha256(obj.encode()).hexdigest()+".bin")
        previous=state["verified"].get(obj)
        try:
            if previous and path.exists() and path.stat().st_size==size and digest(path)==previous["sha256"]:
                sha=previous["sha256"];source=previous["source"]
            else:
                if source.startswith("old_r2"):
                    response=cloud.get(OLD,item["old_key"])
                else:
                    if key is None:key=service_key()
                    if not key:raise ValueError("Missing Supabase key")
                    print(f"Baixando do Supabase: {completed+1}/{len(entries)} ({size} bytes)...",flush=True)
                    response=supabase_open(key,item)
                with response:sha=read_bytes(response,path,size)
                print(f"Origem verificada: {completed+1}/{len(entries)}; conferindo R2...",flush=True)
            state["verified"][obj]={"sha256":sha,"bytes":size,"remote":False,"source":source}
            save_json(state_path,state)
            if not cloud.present(DEST,obj,size,sha):
                cloud.put_new(obj,path,size,item["mime"],sha)
            state["verified"][obj]["remote"]=True
            save_json(state_path,state)
            completed+=1
            print(f"R2 verificado: {completed}/{len(entries)}",flush=True)
        except HTTPError as exc:
            print(f"Parada no objeto {completed+1}/{len(entries)}: HTTP {exc.code}. O cache privado permite retomar; originais preservados.",flush=True)
            exc.close()
            raise SystemExit(1)
        except Exception as exc:
            print(f"Parada no objeto {completed+1}/{len(entries)}: {type(exc).__name__}. Nenhum objeto conhecido foi sobrescrito.",flush=True)
            raise SystemExit(1)
    final=cloud.objects(DEST)
    if set(final)!=expected_keys or any(final[x["key"]].get("size")!=x["size"] for x in entries):
        raise ValueError("Manifesto remoto divergente")
    if len(state["verified"])!=len(entries) or not all(x["remote"] for x in state["verified"].values()):
        raise ValueError("Verificação incompleta")
    print("R2: todos os",len(entries),"arquivos copiados e verificados por SHA-256.",flush=True)
    print("Nenhum original excluído. Não envie manifesto, chaves ou cache.",flush=True)

if __name__=="__main__":
    try:main()
    except (ValueError,RuntimeError,HTTPError,OSError) as exc:
        # Do not emit remote error body, credentials, user IDs or object keys.
        print("Interrompido:",type(exc).__name__,flush=True)
        if isinstance(exc,ValueError):print(str(exc),flush=True)
        sys.exit(1)
