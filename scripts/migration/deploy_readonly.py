#!/usr/bin/env python3
"""Build and deploy ONLY the isolated, read-only web preview.
Requires the verified migration resources and local Firebase web SDK config.
Never imports data, deletes resources, merges branches or changes Pages.
"""
import argparse
import json
import os
from pathlib import Path
import re
import secrets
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
ORIGIN_RE = re.compile(r"https://biblioteca-migration-app\.[a-z0-9-]+\.workers\.dev")
ACTIVE_STEP = "inicialização"


def find_origin(explicit=None):
    if explicit:
        candidate = explicit.strip().rstrip("/")
        if not candidate.startswith("https://"):
            candidate = "https://" + candidate
        if not ORIGIN_RE.fullmatch(candidate):
            raise ValueError("Informe somente o endereço workers.dev da prévia dedicada.")
        return candidate
    state = PRIVATE / "migration-preview-origin.txt"
    if state.is_file():
        value = state.read_text().strip()
        if ORIGIN_RE.fullmatch(value):
            return value
    # Search only Wrangler's local log files for the dedicated public URL.
    # Never print or upload log contents (they may contain credentials).
    dirs = {Path.home() / ".config/.wrangler/logs", Path.home() / ".wrangler/logs",
            Path.home() / ".cache/.wrangler/logs",
            Path(os.environ.get("XDG_CONFIG_HOME", str(Path.home() / ".config"))) / ".wrangler/logs"}
    if os.environ.get("WRANGLER_LOG_PATH"):
        log = Path(os.environ["WRANGLER_LOG_PATH"]).expanduser()
        dirs.add(log if log.is_dir() else log.parent)
    files = []
    for directory in dirs:
        if directory.is_dir():
            for f in directory.glob("*.log"):
                if f.is_file():
                    files.append(f)
    for f in sorted(files, key=lambda f: f.stat().st_mtime, reverse=True)[:30]:
        try:
            matches = ORIGIN_RE.findall(f.read_text(errors="replace"))
            if matches:
                return matches[-1]
        except OSError:
            continue
    return find_origin(input("Cole somente o endereço https://biblioteca-migration-app....workers.dev do deploy anterior: "))


def report_error(error):
    print("Etapa:", ACTIVE_STEP, flush=True)
    if isinstance(error, HTTPError):
        print("HTTP:", error.code, flush=True)
        # Cloudflare Ray ID is a public request correlation identifier, not a token.
        ray = error.headers.get("cf-ray", "") if error.headers else ""
        if re.fullmatch(r"[a-fA-F0-9]+-[A-Z]{3}", ray):
            print("CF-Ray:", ray, flush=True)
        # Recognize only fixed errors from the public API; do not print response bodies.
        try:
            body = error.read(8192)
            obj = json.loads(body)
            message = obj.get("error") if isinstance(obj, dict) else None
            if message in ("Migration service unavailable", "Not found", "Migrated Google identity required",
                           "Migration preview is read-only", "Object changed"):
                print("Resposta da API:", message, flush=True)
        except (ValueError, OSError):
            pass
    elif isinstance(error, URLError):
        print("Falha de conexão:", type(error.reason).__name__, flush=True)
    elif type(error) is ValueError:
        print(str(error), flush=True)
    elif isinstance(error, subprocess.CalledProcessError):
        print("Código de saída do comando:", error.returncode, flush=True)
    print("Interrompido com segurança:", type(error).__name__, flush=True)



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


def request(url, method="GET", headers=None, data=None):
    return urlopen(Request(url, data=data, method=method, headers={"User-Agent": "BibliotecaMigrationVerifier/1.1", **(headers or {})}), timeout=45)


def get_json(url):
    with request(url) as response:
        return json.load(response)


def smoke(origin, expected_mode=None):
    global ACTIVE_STEP
    ACTIVE_STEP = "API D1 — /v1/health"
    print("Verificando:", ACTIVE_STEP, flush=True)
    health = get_json(origin + "/v1/health")
    if expected_mode and health.get("status") != expected_mode:
        raise ValueError("O modo remoto não corresponde ao modo solicitado.")
    ACTIVE_STEP = "API D1 — /v1/catalog/books"
    print("Verificando:", ACTIVE_STEP, flush=True)
    books = get_json(origin + "/v1/catalog/books")
    ACTIVE_STEP = "API D1 — /v1/catalog/publications"
    print("Verificando:", ACTIVE_STEP, flush=True)
    publications = get_json(origin + "/v1/catalog/publications")
    if health.get("status") not in ("read-only", "member-writes", "community", "admin") or health.get("books") != len(books) or health.get("publications") != len(publications):
        raise ValueError("Catálogo remoto diverge da contagem do D1.")
    if health["status"] != "admin" and (len(books) != 92 or len(publications) != 3):
        raise ValueError("Catálogo remoto diverge do snapshot verificado.")
    ACTIVE_STEP = "Interface Web — /"
    print("Verificando:", ACTIVE_STEP, flush=True)
    with request(origin + "/") as r:
        if r.status != 200 or b'id="root"' not in r.read(1024 * 1024):
            raise ValueError("O HTML da aplicação não foi servido.")
    print(f"D1: {len(books)} livros e {len(publications)} publicações; interface Web acessível.", flush=True)
    ACTIVE_STEP = "R2 — capa publicada"
    print("Verificando:", ACTIVE_STEP, flush=True)
    cover = next(b["cover_url"] for b in books if (b.get("cover_url") or "").startswith(origin + "/v1/catalog/editorial-images/"))
    with request(cover, "HEAD") as r:
        if r.status != 200 or not r.headers.get("Content-Type", "").startswith("image/"):
            raise ValueError("Falha na verificação de capa.")
    uploads = [b for b in books if b.get("source_type") == "upload"]
    for index, book in enumerate(uploads, 1):
        ACTIVE_STEP = f"R2 — original publicado {index}/{len(uploads)} (HEAD)"
        print("Verificando:", ACTIVE_STEP, flush=True)
        url = origin + "/v1/catalog/books/" + book["id"] + "/original"
        with request(url, "HEAD") as r:
            if r.status != 200 or int(r.headers["Content-Length"]) != book["file_size"]:
                raise ValueError("Tamanho divergente em original publicado.")
    ACTIVE_STEP = "R2 — intervalo de PDF"
    pdf = next(b for b in uploads if b["file_name"].lower().endswith(".pdf"))
    with request(origin + "/v1/catalog/books/" + pdf["id"] + "/original",
                 headers={"Range": "bytes=0-3"}) as r:
        if r.status != 206 or r.read() != b"%PDF":
            raise ValueError("PDF não passou no teste de leitura parcial.")
    print(f"R2: {len(uploads)} originais publicados verificados; capa e PDF parcial OK.", flush=True)
    ACTIVE_STEP = "Segurança — /v1/me sem autenticação"
    try:
        request(origin + "/v1/me")
    except HTTPError as error:
        if error.code != 401:
            raise
    else:
        raise ValueError("A API privada não exigiu autenticação.")
    ACTIVE_STEP = "Segurança — tentativa de escrita"
    try:
        request(origin + "/v1/catalog/books", "POST")
    except HTTPError as error:
        if error.code != 405:
            raise
    else:
        raise ValueError("API aceitou alteração na prévia.")
    ACTIVE_STEP = "Segurança — tentativa de editar perfil sem autenticação"
    try:
        request(origin + "/v1/me/profile", "PATCH", {"Content-Type": "application/json"}, b"{}")
    except HTTPError as error:
        expected = 401 if health["status"] in ("member-writes", "community", "admin") else 405
        if error.code != expected:
            raise
    else:
        raise ValueError("API aceitou editar perfil sem autenticação.")
    print("Segurança: dados privados, escritas anônimas e alterações não habilitadas bloqueados.", flush=True)
    if health["status"] in ("community", "admin"):
        ACTIVE_STEP = "Comunidade — feed público"
        feed = get_json(origin + "/v1/community/feed?mode=recent")
        if not isinstance(feed.get("posts"), list) or any(p.get("my_vote") is not None or p.get("liked") for p in feed["posts"]):
            raise ValueError("Feed anônimo inválido.")
        profiles = get_json(origin + "/v1/community/profiles")
        if not isinstance(profiles, list):
            raise ValueError("Perfis públicos indisponíveis.")
        for route in ("notifications", "notifications/unread", "reports"):
            ACTIVE_STEP = "Comunidade — bloqueio anônimo de " + route
            try:
                request(origin + "/v1/community/" + route)
            except HTTPError as error:
                if error.code != 401:
                    raise
            else:
                raise ValueError("A rota privada da Comunidade não exigiu login.")
        print(f"Comunidade: {len(feed['posts'])} publicações na primeira página; {len(profiles)} perfis na primeira página; notificações, votos individuais e denúncias protegidos.", flush=True)
    if health["status"] == "admin":
        for route in ("books", "publications", "members", "storage/status"):
            ACTIVE_STEP = "Administração — proteção anônima de " + route
            try:
                request(origin + "/v1/admin/" + route)
            except HTTPError as error:
                if error.code != 401:
                    raise
            else:
                raise ValueError("Rota administrativa não exigiu autenticação.")
        print("Administração: catálogo privado, membros e armazenamento protegidos.", flush=True)
    print("Modo do Worker:", health["status"], flush=True)


def verify(origin, expected_mode=None):
    global ACTIVE_STEP
    ACTIVE_STEP = "verificação remota"
    print("Endereço da prévia:", origin, flush=True)
    for attempt in range(3):
        try:
            smoke(origin, expected_mode)
            break
        except (URLError, TimeoutError) as error:
            if attempt == 2 or (isinstance(error, HTTPError) and error.code not in (408, 429, 500, 502, 503, 504)):
                raise
            print("Aguardando nova tentativa:", ACTIVE_STEP, "HTTP " + str(error.code) if isinstance(error, HTTPError) else "conexão", flush=True)
            time.sleep(8)
    print("[4/4] PRÉVIA PRONTA:", origin, flush=True)
    print("Autorize este domínio no Firebase Authentication > Settings > Authorized domains:", origin.split("//")[1])
    print("Depois teste o Login Google com uma conta já migrada. Não use contas novas na prévia.")
    print("Discord, Serafina, pagamentos e APK pendentes. Nenhum deploy oficial.")
    print("Não compartilhe tokens, chaves, cache ou arquivos da pasta privada.")


def main():
    global ACTIVE_STEP
    os.umask(0o077)
    parser = argparse.ArgumentParser()
    parser.add_argument("--verify-only", action="store_true", help="Somente verifica o Worker publicado; não compila nem publica.")
    parser.add_argument("--url", help="Endereço workers.dev dedicado, se necessário.")
    parser.add_argument("--enable-member-writes", action="store_true", help="Habilita somente nome, foto, comentários e progresso na prévia.")
    parser.add_argument("--enable-community", action="store_true", help="Habilita a Comunidade na prévia (inclui operações de conta).")
    parser.add_argument("--enable-admin", action="store_true", help="Habilita administração, Comunidade e conta no ambiente isolado.")
    parser.add_argument("--reuse-deps", action="store_true", help="Reaproveita node_modules do mesmo worktree, se instalado.")

    args = parser.parse_args()
    if args.verify_only:
        if args.enable_member_writes or args.enable_community or args.enable_admin or args.reuse_deps:
            parser.error("--verify-only não compila nem altera o modo do Worker")
        ACTIVE_STEP = "localizar endereço do Worker"
        verify(find_origin(args.url))
        return
    if args.url:
        parser.error("--url só pode ser usado com --verify-only")
    if args.enable_admin:
        args.enable_community = True
    if args.enable_community:
        args.enable_member_writes = True
    config = public_config()
    if subprocess.check_output(["git", "rev-parse", "--show-toplevel"], cwd=ROOT, text=True).strip() != str(ROOT):
        raise ValueError("Execute no worktree da migração.")
    if subprocess.run(["git", "symbolic-ref", "-q", "HEAD"], cwd=ROOT, stdout=subprocess.DEVNULL).returncode == 0:
        raise ValueError("Use um worktree separado com HEAD destacado, não sua branch ativa.")
    env = dict(os.environ, VITE_MIGRATION_READONLY="1",
               VITE_MIGRATION_MEMBER_WRITES="1" if args.enable_member_writes else "0",
               VITE_MIGRATION_COMMUNITY="1" if args.enable_community else "0",
               VITE_MIGRATION_ADMIN="1" if args.enable_admin else "0",
               VITE_FIREBASE_CONFIG=json.dumps(config, separators=(",", ":")),
               WRANGLER_SEND_METRICS="false")
    ACTIVE_STEP = "compilação"
    print("[1/4] Instalando dependências e compilando a prévia...", flush=True)
    if args.reuse_deps and (ROOT / "node_modules/.bin/vite").exists() and (ROOT / "node_modules/.package-lock.json").exists():
        print("Reaproveitando dependências instaladas no worktree.", flush=True)
    else:
        subprocess.run(["npm", "ci", "--no-audit", "--no-fund"], cwd=ROOT, check=True)
    subprocess.run(["npm", "run", "build"], cwd=ROOT, env=env, check=True)
    index = ROOT / "dist" / "index.html"
    if not index.is_file():
        raise ValueError("Build não produziu dist/index.html.")
    index.write_text(index.read_text().replace("</head>", '<meta name="robots" content="noindex,nofollow,noarchive"></head>'))
    if any(f.is_file() and f.stat().st_size > 25 * 1024 * 1024 for f in (ROOT / "dist").rglob("*")):
        raise ValueError("O build contém um ativo superior ao limite do Workers Static Assets.")
    ACTIVE_STEP = "publicação do Worker dedicado"
    print("[2/4] Deploy exclusivamente no Worker dedicado...", flush=True)
    wrangler = {
        "name": WORKER, "main": "index.mjs", "compatibility_date": "2026-12-22",
        "workers_dev": True, "preview_urls": False,
        "vars": {"MIGRATION_READONLY": "true", "MIGRATION_MEMBER_WRITES": "true" if args.enable_member_writes else "false", "MIGRATION_COMMUNITY": "true" if args.enable_community else "false", "MIGRATION_ADMIN": "true" if args.enable_admin else "false", "FIREBASE_PROJECT_ID": PROJECT, "FIREBASE_WEB_API_KEY": config["apiKey"]},
        "d1_databases": [{"binding": "DB", "database_name": STAGE, "database_id": D1_ID}],
        "r2_buckets": [{"binding": "FILES", "bucket_name": STAGE}],
        "assets": {"directory": "../../dist", "binding": "ASSETS", "run_worker_first": ["/v1/*"]},
    }
    with tempfile.NamedTemporaryFile(mode="w", suffix=".json", prefix="wrangler-preview-",
                                     dir=ROOT / "workers/migration-app") as cfg:
        json.dump(wrangler, cfg)
        cfg.flush()
        # Redact even the public Web API key to keep copied CLI output minimal.
        command = ["npx", "--yes", "wrangler", "deploy", "--config", cfg.name]
        if args.enable_admin:
            ACTIVE_STEP = "tabelas temporárias do leitor no D1 dedicado"
            subprocess.run(["npx", "--yes", "wrangler", "d1", "execute", STAGE, "--remote", "--yes",
                            "--config", cfg.name, "--file", str(ROOT / "scripts/migration/admin-stage.sql")],
                           cwd=ROOT, env=env, check=True)
            PRIVATE.mkdir(mode=0o700, exist_ok=True)
            secret_path = PRIVATE / "migration-asset-secret.txt"
            if not secret_path.exists():
                secret_path.write_text(secrets.token_hex(32))
            secret = secret_path.read_text().strip()
            if not re.fullmatch(r"[a-f0-9]{64}", secret):
                raise ValueError("Chave interna do Worker inválida; não compartilhe esse arquivo.")
            ACTIVE_STEP = "publicação do Worker administrativo dedicado"
            with tempfile.NamedTemporaryFile(mode="w", suffix=".json", dir=PRIVATE) as secret_file:
                json.dump({"MIGRATION_ASSET_SECRET": secret}, secret_file)
                secret_file.flush()
                result = subprocess.run(command + ["--secrets-file", secret_file.name], cwd=ROOT, env=env,
                                        text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
                print(result.stdout.replace(config["apiKey"], "[web API key]").replace(secret, "[secret]"), flush=True)
        else:
            result = subprocess.run(command, cwd=ROOT, env=env, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            print(result.stdout.replace(config["apiKey"], "[web API key]"), flush=True)
        result.check_returncode()
    origin = ORIGIN_RE.search(result.stdout)
    if not origin:
        raise ValueError("Deploy retornou sem o endereço workers.dev esperado. Confira a saída.")
    origin = origin.group(0)
    # Persist the non-secret address even when the smoke test fails.
    PRIVATE.mkdir(mode=0o700, exist_ok=True)
    (PRIVATE / "migration-preview-origin.txt").write_text(origin + "\n")
    print("[3/4] Verificando dados e arquivos no endereço da prévia...", flush=True)
    verify(origin, "admin" if args.enable_admin else "community" if args.enable_community else "member-writes" if args.enable_member_writes else "read-only")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError, StopIteration) as error:
        report_error(error)
        sys.exit(1)
