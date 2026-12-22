#!/usr/bin/env python3
"""Provision dedicated migration resources and optionally import a verified snapshot.
Run from the existing checkout using: git fetch ... && python3 <(git show FETCH_HEAD:scripts/migration/bootstrap.py)
No production edits, billing upgrades, credentials in chat, or deletes.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import zipfile

NAME="biblioteca-migration-stage"
BACKUP="Biblioteca_backup_privado_2026-12-22.zip"
BACKUP_SHA="7cb7e1483f15a62b6b98661321ae6b24a8896cb1829830ef60ffee202f4c5522"
ROOT=Path.home()/".biblioteca-migration-private"
WR=["npx","wrangler"]
FB=["npx","--yes","firebase-tools@latest"]

def run(cmd, *, cwd=None, capture=False):
    return subprocess.run(cmd,cwd=cwd,check=True,text=True,stdout=subprocess.PIPE if capture else None).stdout

def parse_json(raw):
    return json.loads(raw)

def fb_json(args):
    data=parse_json(run(FB+args+["--json"],cwd=ROOT,capture=True))
    if data.get("status")!="success":
        raise ValueError("Firebase CLI did not return a successful result")
    return data["result"]

def array(result, key):
    if isinstance(result,list):return result
    if isinstance(result,dict) and isinstance(result.get(key),list):return result[key]
    raise ValueError("Unrecognized CLI response; stopped safely")

def write(path,data):
    temp=path.with_suffix(path.suffix+".tmp")
    temp.write_text(json.dumps(data,indent=2),encoding="utf-8")
    temp.replace(path)

def file_sha(path):
    h=hashlib.sha256()
    with path.open("rb") as f:
        for piece in iter(lambda:f.read(1024*1024),b""):h.update(piece)
    return h.hexdigest()

def cloudflare():
    print("\n[1/3] Provisionando Cloudflare...",flush=True)
    # R2 bucket list is text in Wrangler. Require a successful list, never create on auth failure.
    listing=run(WR+["r2","bucket","list"],capture=True)
    names=re.findall(r"(?m)^\s*name:\s*([^\s]+)\s*$",listing)
    if "biblioteca-da-tipologia" not in names:
        raise ValueError("Bucket original não encontrado; confira a conta Cloudflare.")
    if NAME not in names:
        run(WR+["r2","bucket","create",NAME,"--storage-class","Standard","--update-config=false"])
    dbs=array(parse_json(run(WR+["d1","list","--json"],capture=True)),"databases")
    found=[d for d in dbs if d.get("name")==NAME]
    if not found:
        run(WR+["d1","create",NAME,"--update-config=false"])
        dbs=array(parse_json(run(WR+["d1","list","--json"],capture=True)),"databases")
        found=[d for d in dbs if d.get("name")==NAME]
    if len(found)!=1 or not found[0].get("uuid"):
        raise ValueError("Não foi possível confirmar o D1 dedicado.")
    print("R2:",NAME,"| D1:",found[0]["uuid"],flush=True)
    return found[0]["uuid"]

def firebase():
    print("\n[2/3] Provisionando Firebase...",flush=True)
    try:
        projects=array(fb_json(["projects:list"]),"projects")
    except (subprocess.CalledProcessError,ValueError):
        print("Autorize sua conta Google no link que aparecer. Não compartilhe o código.",flush=True)
        run(FB+["login","--no-localhost"],cwd=ROOT)
        projects=array(fb_json(["projects:list"]),"projects")
    state=ROOT/"firebase-project.json"
    if state.exists():
        project=json.loads(state.read_text())["project"]
        if not re.fullmatch(r"biblioteca-tipologia-[a-f0-9]{6}",project):
            raise ValueError("ID de migração inválido")
    else:
        while True:
            project="biblioteca-tipologia-"+secrets.token_hex(3)
            if not any(p.get("projectId")==project for p in projects):break
        write(state,{"project":project})
    existing=[p for p in projects if p.get("projectId")==project]
    if not existing:
        run(FB+["projects:create",project,"--display-name","Biblioteca da Tipologia","--non-interactive"],cwd=ROOT)
    elif len(existing)!=1 or existing[0].get("displayName")!="Biblioteca da Tipologia":
        raise ValueError("Projeto existente diferente do esperado.")
    apps=array(fb_json(["apps:list","WEB","--project",project]),"apps")
    if not apps:
        run(FB+["apps:create","WEB","Biblioteca da Tipologia","--project",project,"--non-interactive"],cwd=ROOT)
        apps=array(fb_json(["apps:list","WEB","--project",project]),"apps")
    if len(apps)!=1 or apps[0].get("displayName")!="Biblioteca da Tipologia":
        raise ValueError("Apps inesperados no projeto dedicado.")
    app_id=apps[0]["appId"]
    config=fb_json(["apps:sdkconfig","WEB",app_id,"--project",project])
    write(ROOT/"firebase-web-config.json",config)
    print("Firebase:",project,"| Web app:",app_id,flush=True)
    print("Nenhuma ativação de faturamento será solicitada pelo script.",flush=True)
    return project

def backup_path(explicit=None):
    if explicit:
        p=Path(explicit).expanduser()
        if not p.is_file():raise ValueError("ZIP informado não encontrado.")
        return p
    choices=[ROOT/BACKUP,Path("/mnt/downloads")/BACKUP,Path("/sdcard/Download")/BACKUP,
             Path.home()/"storage/downloads"/BACKUP,Path.home()/"Downloads"/BACKUP,Path.home()/BACKUP]
    return next((p for p in choices if p.is_file()),None)

def prepare_and_import(backup, db_id, ref):
    print("\n[3/3] Verificando backup e D1...",flush=True)
    if not backup:
        print("Backup não encontrado. Baixe "+BACKUP+" e rode novamente. Recursos criados; nenhuma informação foi importada.",flush=True)
        return None
    if file_sha(backup)!=BACKUP_SHA:
        raise ValueError("SHA-256 do ZIP diferente do backup validado. Pare e confira o arquivo.")
    snapshot=ROOT/"bdt-backup-2026-12-22"
    if not snapshot.exists():
        with zipfile.ZipFile(backup) as archive:
            # The archive already matched the verified immutable digest.
            archive.extractall(ROOT)
    for script in ["prepare_d1.py","verify_d1_export.py"]:
        (ROOT/script).write_text(run(["git","show",ref+":scripts/migration/"+script],capture=True))
    output=ROOT/"d1-verified"
    if not output.exists():
        run([sys.executable,str(ROOT/"prepare_d1.py"),str(snapshot),str(output)])
    if not (output/"validation.json").is_file():
        raise ValueError("Conversão incompleta. Não importe este diretório.")
    data=parse_json(run(WR+["d1","execute",NAME,"--remote","--json","--command",
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'"],capture=True))
    if not isinstance(data,list) or not data or not all(x.get("success") and isinstance(x.get("results"),list) for x in data):
        raise ValueError("Não foi possível verificar se o D1 está vazio.")
    if not any(x["results"] for x in data):
        run(WR+["d1","execute",NAME,"--remote","--file",str(output/"d1-import.sql")])
    # Never replay over a populated database. Export and compare ALL rows instead.
    export=ROOT/("d1-export-"+secrets.token_hex(4)+".sql")
    run(WR+["d1","export",NAME,"--remote","--output",str(export)])
    run([sys.executable,str(ROOT/"verify_d1_export.py"),str(output/"validated.sqlite"),str(export)])
    print("D1 remoto verificado; dados privados não foram exibidos.",flush=True)
    return output

def configure_auth(project):
    config=ROOT/"firebase.json"
    if not config.exists():
        print("\nConfiguração Google: indique o e-mail de suporte da conta Google autorizada.",flush=True)
        email=input("E-mail de suporte: ").strip()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+",email):
            raise ValueError("E-mail inválido.")
        write(config,{"auth":{"providers":{"googleSignIn":{
            "oAuthBrandDisplayName":"Biblioteca da Tipologia","supportEmail":email,
            "authorizedRedirectUris":["https://"+project+".firebaseapp.com/__/auth/handler"]
        }}}})
    run(FB+["deploy","--only","auth","--project",project,"--config",str(config),"--non-interactive"],cwd=ROOT)
    print("Configuração de Google Auth aplicada ao projeto dedicado.",flush=True)

def planned_users(path):
    result={}
    emails=set();subjects=set()
    for row in json.loads(path.read_text()):
        uid=row["uid"]
        if not re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}",uid,re.I) or uid in result:
            raise ValueError("UID inválido/duplicado")
        providers=row.get("providerData",[])
        record={"localId":uid}
        if providers:
            if len(providers)!=1 or providers[0].get("providerId")!="google.com":
                raise ValueError("Vínculo não suportado")
            email=row.get("email","").strip().lower()
            subject=providers[0]["uid"]
            if not email or not subject or email in emails or subject in subjects:
                raise ValueError("Provedor Google inválido/duplicado")
            emails.add(email);subjects.add(subject)
            record.update(email=email,emailVerified=row.get("emailVerified") is True,
                          providerUserInfo=[{"providerId":"google.com","rawId":subject,"email":email}])
        # Discord users are UID-only placeholders; never link by email.
        result[uid]=record
    if not result:raise ValueError("Arquivo de contas vazio")
    return result

def matches_account(actual,expected):
    if actual.get("localId")!=expected["localId"] or actual.get("disabled") or actual.get("passwordHash"):
        return False
    if actual.get("email","").lower()!=expected.get("email","").lower() or bool(actual.get("emailVerified"))!=bool(expected.get("emailVerified")):
        return False
    a=sorted((x["providerId"],x["rawId"]) for x in actual.get("providerUserInfo",[]))
    b=sorted((x["providerId"],x["rawId"]) for x in expected.get("providerUserInfo",[]))
    return a==b

def import_accounts(project,output):
    expected=planned_users(output/"firebase-users-private.json")
    def exported():
        f=ROOT/("firebase-export-"+secrets.token_hex(4)+".json")
        run(FB+["auth:export",str(f),"--format=json","--project",project,"--non-interactive"],cwd=ROOT)
        data=json.loads(f.read_text())
        if not isinstance(data.get("users"),list):raise ValueError("Exportação Firebase não reconhecida")
        return data["users"]
    current=exported()
    seen=set()
    for a in current:
        uid=a.get("localId")
        if uid in seen or uid not in expected or not matches_account(a,expected[uid]):
            raise ValueError("Conta inesperada ou divergente no Firebase; nenhuma importação efetuada")
        seen.add(uid)
    pending=[row for uid,row in expected.items() if uid not in seen]
    if pending:
        f=ROOT/"firebase-import-pending.json"
        write(f,{"users":pending})
        run(FB+["auth:import",str(f),"--project",project,"--non-interactive"],cwd=ROOT)
    result=exported()
    if len(result)!=len(expected) or {a.get("localId") for a in result}!=set(expected) or not all(matches_account(a,expected[a["localId"]]) for a in result):
        raise ValueError("A verificação das contas Firebase falhou")
    print("Firebase: "+str(len(result))+" contas verificadas. Discord ainda exige OAuth próprio.",flush=True)

def main():
    os.umask(0o077)
    p=argparse.ArgumentParser()
    p.add_argument("--ref",default="FETCH_HEAD")
    p.add_argument("--backup")
    p.add_argument("--dry-run",action="store_true")
    args=p.parse_args()
    if args.dry_run:
        print("Dry run: R2/D1 dedicados, Firebase novo, importação opcional do ZIP verificado. Nenhuma alteração.")
        return
    ROOT.mkdir(mode=0o700,parents=True,exist_ok=True)
    db_id=cloudflare()
    project=firebase()
    output=prepare_and_import(backup_path(args.backup),db_id,args.ref)
    configure_auth(project)
    if output: import_accounts(project,output)
    print("\nRESUMO:",flush=True)
    print("D1:",db_id,"\nR2:",NAME,"\nFirebase:",project)
    print("D1:", "importado e verificado" if output else "aguardando backup")
    print("Firebase Auth:", "contas importadas e verificadas" if output else "Google configurado; aguardando backup")
    print("Pendentes: cópia R2, Discord OAuth e integração do site/APK; nenhum deploy oficial.")
    print("Não envie arquivos da pasta",ROOT,"nem tokens/chaves.")
if __name__=="__main__":
    try:main()
    except (ValueError,KeyError,FileNotFoundError,subprocess.CalledProcessError,json.JSONDecodeError) as exc:
        print("Interrompido com segurança:",type(exc).__name__,flush=True)
        if isinstance(exc,ValueError): print(str(exc),flush=True)
        sys.exit(1)
