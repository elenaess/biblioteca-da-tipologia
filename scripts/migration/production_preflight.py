#!/usr/bin/env python3
"""Read-only cutover preflight. Never publishes, modifies records, or deletes anything."""
import os
import sqlite3
import subprocess
import sys
import time
from pathlib import Path
from verify_d1_export import quote

PRIVATE=Path.home()/".biblioteca-migration-private"
DB="biblioteca-migration-stage"
PAGES="bibliotecadatipologia"
def main():
    os.umask(0o077)
    original=PRIVATE/"d1-verified/validated.sqlite"
    if not original.is_file():
        raise ValueError("Snapshot validado ausente; não publique.")
    archive=PRIVATE/("preflight-production-"+time.strftime("%Y%m%d-%H%M%S"))
    archive.mkdir(mode=0o700,exist_ok=False)
    remote=archive/"d1-export.sql"
    print("[1/3] Exportando D1 para uma cópia privada de rollback, somente leitura...",flush=True)
    out=subprocess.run(["npx","wrangler","d1","export",DB,"--remote","--output",str(remote)],
                       text=True,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
    if out.returncode!=0 or not remote.is_file():
        raise ValueError("Exportação D1 não foi concluída; não publique.")
    old=sqlite3.connect(original.resolve().as_uri()+"?mode=ro",uri=True)
    live=sqlite3.connect(":memory:")
    live.executescript(remote.read_text(encoding="utf-8"))
    tables=[x[0] for x in old.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    differences=[]
    print("[2/3] Comparando snapshot original e D1 remoto (sem exibir dados pessoais)...",flush=True)
    for name in tables:
        t=quote(name)
        before=old.execute("PRAGMA table_info("+t+")").fetchall()
        after=live.execute("PRAGMA table_info("+t+")").fetchall()
        if before!=after:
            differences.append(name)
            print(name+": estrutura diferente",flush=True)
            continue
        keys=sorted((x[5],x[1]) for x in before if x[5])
        if not keys:
            differences.append(name);print(name+": chave primária ausente",flush=True);continue
        q="SELECT * FROM "+t+" ORDER BY "+",".join(quote(k) for _,k in keys)
        rows_before=old.execute(q).fetchall()
        rows_after=live.execute(q).fetchall()
        same=rows_before==rows_after
        if not same:differences.append(name)
        print(f"{name}: {len(rows_before)} -> {len(rows_after)}; "+("idêntico" if same else "DIVERGENTE"),flush=True)
    if live.execute("PRAGMA foreign_key_check").fetchall():
        raise ValueError("D1 tem divergência de chaves estrangeiras; não publique.")
    print("Cópia privada de rollback preservada (contém dados sensíveis).")
    print("[3/3] Consultando o projeto Pages e os deploys atuais, sem alterações...",flush=True)
    subprocess.run(["npx","wrangler","pages","project","list"],check=True)
    subprocess.run(["npx","wrangler","pages","deployment","list","--project-name",PAGES,"--environment","production"],check=True)
    if differences:
        print("RECONCILIAR antes de publicar:",", ".join(differences),flush=True)
        print("Não sobrescreva contas, histórico ou alterações feitas na prévia.")
        return 2
    print("D1 original idêntico ao snapshot. Ainda é necessário verificar o Supabase atual e a decisão de cutover.",flush=True)
    print("Pré-verificação concluída: nenhum deploy ou alteração oficial.",flush=True)
    return 0
if __name__=="__main__":
    try:
        sys.exit(main())
    except (ValueError,OSError,sqlite3.Error,subprocess.CalledProcessError) as e:
        print("Pré-verificação interrompida:",type(e).__name__,flush=True)
        print("Nenhuma publicação executada. Não envie exportações, chaves ou arquivos privados.")
        sys.exit(1)
