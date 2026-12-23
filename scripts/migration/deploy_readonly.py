#!/usr/bin/env python3
"""Build and deploy ONLY the isolated, read-only web preview.
Requires the verified migration resources and local Firebase web SDK config.
Never imports data, deletes resources, merges branches or changes Pages.
"""
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
PRIVATE = Path.home() / ".biblioteca-migration-private"
PROJECT = "biblioteca-tipologia-45f62a"
STAGE = "biblioteca-migration-stage"
WORKER = "biblioteca-migration-app"
D1_ID = "35ffbdfe-b420-4c7f-b200-8d2e75b5dbbc"


def find_config(node):
    if isinstance(node, dict):
        if all(isinstance(node.get(k), str) and node[k] for k in
               ("apiKey", "appId", "authDomain", "projectId")):
            return {k: node[k] for k in ("apiKey", "appId", "authDomain", "projectId",
                    "messagingSenderId", "storageBucket", "measurementId") if isinstance(node.get(k), str)}
        for value in node.values():
            result = find_config(value)
            if result:
                return result
    elif isinstance(node, str):
        try:
            return find_config(json.loads(node))
        except json.JSONDecodeError:
            pass
    elif isinstance(node, list):
        for value in node:
            result = find_config(value)
            if result:
                return result
    return None


def public_config():
    raw = json.loads((PRIVATE / "firebase-web-config.json").read_text())
    config = find_config(raw)
    if not config or config["projectId"] != PROJECT or config["authDomain"] != PROJECT + ".firebaseapp.com":
        raise ValueError("Configuração Web do Firebase dedicado não reconhecida. Não envie o arquivo.")
    return config


def request(url, method="GET", headers=None):
    return urlopen(Request(url, method=method, headers=headers or {}), timeout=45)


def get_json(url):
    with request(url) as response:
        return json.load(response)


def smoke(origin):
    health = get_json(origin + "/v1/health")
    books = get_json(origin + "/v1/catalog/books")
    publications = get_json(origin + "/v1/catalog/publications")
    if health != {"status": "read-only", "books": 92, "publications": 3} or len(books) != 92 or len(publications) != 3:
        raise ValueError("Catálogo remoto diverge do snapshot verificado.")
    with request(origin + "/") as r:
        if r.status != 200 or b'id="root"' not in r.read(1024 * 1024):
            raise ValueError("O HTML da aplicação não foi servido.")
    print("D1: 92 livros e 3 publicações; interface Web acessível.", flush=True)
    cover = next(b["cover_url"] for b in books if (b.get("cover_url") or "").startswith(origin + "/v1/catalog/editorial-images/"))
    with request(cover, "HEAD") as r:
        if r.status != 200 or not r.headers.get("Content-Type", "").startswith("image/"):
            raise ValueError("Falha na verificação de capa.")
    uploads = [b for b in books if b.get("source_type") == "upload"]
    for book in uploads:
        url = origin + "/v1/catalog/books/" + book["id"] + "/original"
        with request(url, "HEAD") as r:
            if r.status != 200 or int(r.headers["Content-Length"]) != book["file_size"]:
                raise ValueError("Tamanho divergente em original publicado.")
    pdf = next(b for b in uploads if b["file_name"].lower().endswith(".pdf"))
    with request(origin + "/v1/catalog/books/" + pdf["id"] + "/original",
                 headers={"Range": "bytes=0-3"}) as r:
        if r.status != 206 or r.read() != b"%PDF":
            raise ValueError("PDF não passou no teste de leitura parcial.")
    print(f"R2: {len(uploads)} originais publicados verificados; capa e PDF parcial OK.", flush=True)
    try:
        request(origin + "/v1/me")
    except HTTPError as error:
        if error.code != 401:
            raise
    else:
        raise ValueError("A API privada não exigiu autenticação.")
    try:
        request(origin + "/v1/catalog/books", "POST")
    except HTTPError as error:
        if error.code != 405:
            raise
    else:
        raise ValueError("API aceitou alteração na prévia.")
    print("Segurança: leitura anônima de conta bloqueada; escrita bloqueada.", flush=True)


def main():
    os.umask(0o077)
    config = public_config()
    if subprocess.check_output(["git", "rev-parse", "--show-toplevel"], cwd=ROOT, text=True).strip() != str(ROOT):
        raise ValueError("Execute no worktree da migração.")
    if subprocess.run(["git", "symbolic-ref", "-q", "HEAD"], cwd=ROOT, stdout=subprocess.DEVNULL).returncode == 0:
        raise ValueError("Use um worktree separado com HEAD destacado, não sua branch ativa.")
    env = dict(os.environ, VITE_MIGRATION_READONLY="1",
               VITE_FIREBASE_CONFIG=json.dumps(config, separators=(",", ":")),
               WRANGLER_SEND_METRICS="false")
    print("[1/4] Instalando dependências e compilando a prévia...", flush=True)
    subprocess.run(["npm", "ci", "--no-audit", "--no-fund"], cwd=ROOT, check=True)
    subprocess.run(["npm", "run", "build"], cwd=ROOT, env=env, check=True)
    index = ROOT / "dist" / "index.html"
    if not index.is_file():
        raise ValueError("Build não produziu dist/index.html.")
    index.write_text(index.read_text().replace("</head>", '<meta name="robots" content="noindex,nofollow,noarchive"></head>'))
    if any(f.is_file() and f.stat().st_size > 25 * 1024 * 1024 for f in (ROOT / "dist").rglob("*")):
        raise ValueError("O build contém um ativo superior ao limite do Workers Static Assets.")
    print("[2/4] Deploy exclusivamente no Worker dedicado...", flush=True)
    wrangler = {
        "name": WORKER, "main": "index.mjs", "compatibility_date": "2026-12-22",
        "workers_dev": True, "preview_urls": False,
        "vars": {"MIGRATION_READONLY": "true", "FIREBASE_PROJECT_ID": PROJECT, "FIREBASE_WEB_API_KEY": config["apiKey"]},
        "d1_databases": [{"binding": "DB", "database_name": STAGE, "database_id": D1_ID}],
        "r2_buckets": [{"binding": "FILES", "bucket_name": STAGE}],
        "assets": {"directory": "../../dist", "binding": "ASSETS", "run_worker_first": ["/v1/*"]},
    }
    with tempfile.NamedTemporaryFile(mode="w", suffix=".json", prefix="wrangler-preview-",
                                     dir=ROOT / "workers/migration-app") as cfg:
        json.dump(wrangler, cfg)
        cfg.flush()
        # Redact even the public Web API key to keep copied CLI output minimal.
        result = subprocess.run(["npx", "--yes", "wrangler", "deploy", "--config", cfg.name],
                                cwd=ROOT, env=env, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        print(result.stdout.replace(config["apiKey"], "[web API key]"), flush=True)
        result.check_returncode()
    origin = re.search(r"https://biblioteca-migration-app\.[a-z0-9-]+\.workers\.dev", result.stdout)
    if not origin:
        raise ValueError("Deploy retornou sem o endereço workers.dev esperado. Confira a saída.")
    origin = origin.group(0)
    print("[3/4] Verificando dados e arquivos no endereço da prévia...", flush=True)
    for attempt in range(3):
        try:
            smoke(origin)
            break
        except (URLError, TimeoutError):
            if attempt == 2:
                raise
            time.sleep(8)
    print("[4/4] PRÉVIA PRONTA:", origin, flush=True)
    print("Autorize este domínio no Firebase Authentication > Settings > Authorized domains:", origin.split("//")[1])
    print("Depois teste o Login Google com uma conta já migrada. Não use contas novas na prévia.")
    print("Discord, escritas, comunidade, Serafina e APK ainda não integrados. Nenhum deploy oficial.")
    print("Não compartilhe tokens, chaves, cache ou arquivos da pasta privada.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError) as error:
        # No raw HTTP URLs, credentials, private data or tracebacks.
        print("Interrompido com segurança:", type(error).__name__, flush=True)
        if type(error) is ValueError:
            print(str(error), flush=True)
        sys.exit(1)
