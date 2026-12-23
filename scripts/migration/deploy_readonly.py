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


def discord_config():
    """Collect credentials on this device only; never print their values."""
    path = PRIVATE / "discord-config.json"
    if path.is_file():
        data = json.loads(path.read_text())
    else:
        print("Configure a aplicação Discord no Developer Portal e a chave JSON de uma conta de serviço do Firebase dedicado.")
        print("ATENÇÃO: os campos serão visíveis neste terminal. Não envie a saída dessa etapa nem as chaves.")
        client_id = input("Discord Application ID: ").strip()
        client_secret = input("Discord Client Secret: ").strip()
        signer_path = Path(input("Caminho local do JSON da conta de serviço Firebase: ").strip()).expanduser()
        raw = json.loads(signer_path.read_text())
        data = {"client_id": client_id, "client_secret": client_secret,
                "signer": {k: raw.get(k) for k in ("project_id", "client_email", "private_key", "private_key_id")}}
    signer = data.get("signer") or {}
    if (not re.fullmatch(r"\d{15,24}", str(data.get("client_id", ""))) or
            not re.fullmatch(r"[a-zA-Z0-9_.-]{20,128}", str(data.get("client_secret", ""))) or
            signer.get("project_id") != PROJECT or
            not str(signer.get("client_email", "")).endswith("@" + PROJECT + ".iam.gserviceaccount.com") or
            not str(signer.get("private_key", "")).startswith("-----BEGIN PRIVATE KEY-----")):
        raise ValueError("Credenciais Discord/Firebase inválidas. Confira os arquivos localmente; não os envie.")
    if not path.is_file():
        path.write_text(json.dumps(data))
        path.chmod(0o600)
    return data


def serafina_config():
    """Optional provider keys: only use existing free-tier credentials."""
    name = PRIVATE / "serafina-secrets.json"
    fields = ("GROQ_API_KEY", "GEMINI_API_KEY", "FISH_API_KEY", "TAVILY_API_KEY")
    if name.is_file():
        raw = json.loads(name.read_text())
    else:
        print("Configuração opcional dos provedores externos. Use somente chaves de planos gratuitos.")
        print("A entrada é visível localmente. Não compartilhe a saída desta etapa.")
        raw = {}
        for field in fields:
            value = os.environ.get(field) or input(field + " (Enter para pular): ").strip()
            if value:
                raw[field] = value
    if not isinstance(raw, dict) or any(k not in fields or not isinstance(v, str) or not re.fullmatch(r"[^\s]{10,512}", v) for k,v in raw.items()):
        raise ValueError("Configuração dos provedores inválida. Não envie chaves.")
    if not raw:
        raise ValueError("Nenhuma chave externa informada; use apenas --enable-serafina.")
    if not name.is_file():
        name.write_text(json.dumps(raw))
        name.chmod(0o600)
    return raw


def stripe_test_config():
    """Only test credentials are accepted on the preview Worker."""
    path = PRIVATE / "stripe-test.json"
    if path.is_file():
        data = json.loads(path.read_text())
    else:
        print("Use o modo de teste do Stripe; não cole chaves de produção.")
        print("Os campos serão visíveis apenas neste terminal. Não compartilhe essa saída.")
        data = {"publishable": input("Stripe pk_test_: ").strip(),
                "secret": input("Stripe sk_test_ ou rk_test_: ").strip()}
    if not isinstance(data, dict) or not re.fullmatch(r"pk_test_[a-zA-Z0-9]{12,}", str(data.get("publishable", ""))) or not re.fullmatch(r"(sk|rk)_test_[a-zA-Z0-9]{12,}", str(data.get("secret", ""))):
        raise ValueError("Somente chaves Stripe de teste são aceitas. Não envie as chaves.")
    if not path.is_file():
        path.write_text(json.dumps(data))
        path.chmod(0o600)
    return data


def request(url, method="GET", headers=None, data=None):
    return urlopen(Request(url, data=data, method=method, headers={"User-Agent": "BibliotecaMigrationVerifier/1.1", **(headers or {})}), timeout=45)


def get_json(url):
    with request(url) as response:
        return json.load(response)


def smoke(origin, expected_mode=None, expected_auth=None, expected_serafina=None, expected_payments=False, expected_mobile=False):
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
    if expected_auth is not None:
        ACTIVE_STEP = "Autenticação — recursos habilitados"
        status = get_json(origin + "/v1/auth/status")
        if status != {"googleSignup": True, "discord": expected_auth}:
            raise ValueError("Modo de autenticação não corresponde ao solicitado.")
        ACTIVE_STEP = "Autenticação — cadastro sem token"
        try:
            request(origin + "/v1/auth/register", "POST", {"Origin": origin})
        except HTTPError as error:
            if error.code != 401:
                raise
        else:
            raise ValueError("Cadastro anônimo aceito.")
        if expected_auth:
            ACTIVE_STEP = "Discord — bloqueio de origem externa"
            try:
                request(origin + "/v1/auth/discord/start", "POST", {"Origin": "https://invalid.example"})
            except HTTPError as error:
                if error.code != 403:
                    raise
            else:
                raise ValueError("OAuth aceitou origem externa.")
            ACTIVE_STEP = "Discord — concessão OAuth ausente"
            try:
                request(origin + "/v1/auth/discord/finish", "POST", {"Origin": origin})
            except HTTPError as error:
                if error.code != 401:
                    raise
            else:
                raise ValueError("OAuth aceitou concessão ausente.")
        print("Autenticação: cadastro exige Firebase válido; Discord " + ("habilitado, teste real pendente" if expected_auth else "aguarda credenciais") + ".", flush=True)
    if expected_serafina is not None:
        ACTIVE_STEP = "Serafina — binding AI"
        if get_json(origin + "/v1/serafina/status") != {"enabled": True, "ai": True, "external": expected_serafina}:
            raise ValueError("Binding ou configuração da Serafina indisponível.")
        for route, method, data in (("/v1/me/serafina", "GET", None),
                                    ("/v1/me/serafina", "PUT", b'{"messages":[]}'),
                                    ("/api/morgana", "POST", b'{"messages":[{"role":"user","content":"test"}]}')):
            ACTIVE_STEP = "Serafina — proteção anônima de " + route + " " + method
            try:
                request(origin + route, method, {"Origin": origin, "Content-Type": "application/json"}, data)
            except HTTPError as error:
                if error.code != 401:
                    raise
            else:
                raise ValueError("Serafina permitiu acesso anônimo.")
        print("Serafina: binding AI presente; histórico e inferência protegidos. Teste real de conversa pendente.", flush=True)
    if expected_payments:
        ACTIVE_STEP = "Stripe — somente modo de teste"
        if get_json(origin + "/v1/payments/status") != {"mode": "test", "configured": True}:
            raise ValueError("Stripe de teste indisponível.")
        ACTIVE_STEP = "Stripe — bloqueio anônimo sem criação de pagamento"
        try:
            request(origin + "/v1/payments/support", "POST",
                    {"Origin": origin, "Content-Type": "application/json"},
                    b'{"amount":500,"mode":"test","requestId":"11111111-1111-4111-8111-111111111111"}')
        except HTTPError as error:
            if error.code != 401:
                raise
        else:
            raise ValueError("Pagamento de teste aceitou usuário anônimo.")
        print("Stripe: modo de teste e autenticação verificados; nenhum pagamento criado pelo verificador.", flush=True)
    if expected_mobile:
        ACTIVE_STEP = "APK — login e proteção da autorização"
        if get_json(origin + "/v1/auth/mobile/status") != {"enabled": True, "redirectUri": "bibliotecadatipologia-migration://auth/callback"}:
            raise ValueError("Login móvel indisponível.")
        try:
            request(origin + "/v1/auth/mobile/authorize", "POST", {"Origin":origin,"Content-Type":"application/json"}, b'{"flow":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}')
        except HTTPError as error:
            if error.code != 401:
                raise
        else:
            raise ValueError("Login móvel aceitou autorização anônima.")
        print("APK: endpoint de autenticação protegido; teste no aparelho pendente.", flush=True)
    print("Modo do Worker:", health["status"], flush=True)


def verify(origin, expected_mode=None, expected_auth=None, expected_serafina=None, expected_payments=False, expected_mobile=False):
    global ACTIVE_STEP
    ACTIVE_STEP = "verificação remota"
    print("Endereço da prévia:", origin, flush=True)
    for attempt in range(3):
        try:
            smoke(origin, expected_mode, expected_auth, expected_serafina, expected_payments, expected_mobile)
            break
        except (URLError, TimeoutError) as error:
            if attempt == 2 or (isinstance(error, HTTPError) and error.code not in (408, 429, 500, 502, 503, 504)):
                raise
            print("Aguardando nova tentativa:", ACTIVE_STEP, "HTTP " + str(error.code) if isinstance(error, HTTPError) else "conexão", flush=True)
            time.sleep(8)
    print("[4/4] PRÉVIA PRONTA:", origin, flush=True)
    print("Autorize este domínio no Firebase Authentication > Settings > Authorized domains:", origin.split("//")[1])
    if expected_auth is not None:
        print("Teste o Google com uma conta migrada; cadastros novos na prévia são apenas testes, não vão automaticamente para a produção.")
        if expected_auth:
            print("Teste o Discord com uma conta já migrada e confirme perfil e permissões.")
        else:
            print("Discord aguarda a configuração local do OAuth.")
        if expected_serafina is not None:
            print("Serafina: entre com uma conta migrada, teste conversa e histórico. Evite relatos íntimos durante a prévia.")
            if expected_payments:
                print("Stripe: teste com cartão fictício; Pix e Ko-fi desativados. APK pendente. Nenhum deploy oficial.")
            else:
                print("Pagamentos e APK pendentes. Nenhum deploy oficial.")
        else:
            print("Serafina, pagamentos e APK pendentes. Nenhum deploy oficial.")
    else:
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
    parser.add_argument("--enable-auth", action="store_true", help="Habilita cadastro Google preservando identidades antigas.")
    parser.add_argument("--enable-discord", action="store_true", help="Habilita Discord OAuth e cadastro no Worker dedicado; requer credenciais locais.")
    parser.add_argument("--enable-serafina", action="store_true", help="Habilita a Serafina com histórico privado no D1 e Workers AI.")
    parser.add_argument("--serafina-external", action="store_true", help="Opcional: também habilita chaves locais dos provedores externos gratuitos.")
    parser.add_argument("--enable-mobile", action="store_true", help="Habilita login do APK na prévia; requer Discord/configuração Firebase local.")
    parser.add_argument("--enable-payments", action="store_true", help="Integra somente Stripe em modo de teste; requer chaves de teste locais.")
    parser.add_argument("--reuse-deps", action="store_true", help="Reaproveita node_modules do mesmo worktree, se instalado.")

    args = parser.parse_args()
    if args.verify_only:
        if args.enable_member_writes or args.enable_community or args.enable_admin or args.enable_auth or args.enable_discord or args.enable_serafina or args.serafina_external or args.enable_payments or args.enable_mobile or args.reuse_deps:
            parser.error("--verify-only não compila nem altera o modo do Worker")
        ACTIVE_STEP = "localizar endereço do Worker"
        verify(find_origin(args.url))
        return
    if args.url:
        parser.error("--url só pode ser usado com --verify-only")
    if args.enable_mobile:
        args.enable_discord = True
        args.enable_serafina = True
    if args.enable_payments:
        args.enable_serafina = True
    if args.serafina_external and not args.enable_serafina:
        parser.error("--serafina-external requer --enable-serafina")
    if args.enable_discord or args.enable_serafina:
        args.enable_auth = True
    if args.enable_auth:
        args.enable_admin = True
    if args.enable_admin:
        args.enable_community = True
    if args.enable_community:
        args.enable_member_writes = True
    config = public_config()
    if subprocess.check_output(["git", "rev-parse", "--show-toplevel"], cwd=ROOT, text=True).strip() != str(ROOT):
        raise ValueError("Execute no worktree da migração.")
    if subprocess.run(["git", "symbolic-ref", "-q", "HEAD"], cwd=ROOT, stdout=subprocess.DEVNULL).returncode == 0:
        raise ValueError("Use um worktree separado com HEAD destacado, não sua branch ativa.")
    discord = None
    redirect_uri = None
    if args.enable_discord:
        ACTIVE_STEP = "configuração OAuth local"
        PRIVATE.mkdir(mode=0o700, exist_ok=True)
        redirect_uri = find_origin() + "/v1/auth/discord/callback"
        print("URI de redirecionamento a registrar no Discord:", redirect_uri, flush=True)
        discord = discord_config()
    serafina_secrets = {}
    if args.serafina_external:
        ACTIVE_STEP = "configuração local da Serafina"
        PRIVATE.mkdir(mode=0o700, exist_ok=True)
        serafina_secrets = serafina_config()
    stripe = None
    if args.enable_payments:
        ACTIVE_STEP = "configuração Stripe de teste"
        PRIVATE.mkdir(mode=0o700, exist_ok=True)
        stripe = stripe_test_config()
    env = dict(os.environ, VITE_MIGRATION_READONLY="1",
               VITE_MIGRATION_MEMBER_WRITES="1" if args.enable_member_writes else "0",
               VITE_MIGRATION_COMMUNITY="1" if args.enable_community else "0",
               VITE_MIGRATION_ADMIN="1" if args.enable_admin else "0",
               VITE_MIGRATION_AUTH="1" if args.enable_auth else "0",
               VITE_MIGRATION_DISCORD="1" if args.enable_discord else "0",
               VITE_MIGRATION_SERAFINA="1" if args.enable_serafina else "0",
               VITE_MIGRATION_MOBILE="1" if args.enable_mobile else "0",
               VITE_MIGRATION_PAYMENTS="1" if args.enable_payments else "0",
               VITE_STRIPE_PUBLISHABLE_KEY=stripe["publishable"] if stripe else "",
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
    wrangler["vars"]["MIGRATION_AUTH_EXTENDED"] = "true" if args.enable_auth else "false"
    wrangler["vars"]["MIGRATION_DISCORD"] = "true" if args.enable_discord else "false"
    wrangler["vars"]["MIGRATION_MOBILE"] = "true" if args.enable_mobile else "false"
    wrangler["vars"]["MIGRATION_MOBILE_REDIRECT_URI"] = "bibliotecadatipologia-migration://auth/callback"
    wrangler["vars"]["MIGRATION_PAYMENTS"] = "true" if args.enable_payments else "false"
    wrangler["vars"]["MIGRATION_SERAFINA"] = "true" if args.enable_serafina else "false"
    wrangler["vars"]["MIGRATION_SERAFINA_EXTERNAL"] = "true" if args.serafina_external else "false"
    if args.enable_serafina:
        wrangler["ai"] = {"binding": "AI"}
        wrangler["assets"]["run_worker_first"].append("/api/morgana")
    if discord:
        wrangler["vars"].update(MIGRATION_DISCORD_CLIENT_ID=discord["client_id"], MIGRATION_DISCORD_REDIRECT_URI=redirect_uri)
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
            if args.enable_auth:
                ACTIVE_STEP = "tabelas de autenticação no D1 dedicado"
                subprocess.run(["npx", "--yes", "wrangler", "d1", "execute", STAGE, "--remote", "--yes",
                                "--config", cfg.name, "--file", str(ROOT / "scripts/migration/auth-stage.sql")],
                               cwd=ROOT, env=env, check=True)
            if args.enable_serafina:
                ACTIVE_STEP = "histórico privado e limite de uso da Serafina no D1 dedicado"
                subprocess.run(["npx", "--yes", "wrangler", "d1", "execute", STAGE, "--remote", "--yes",
                                "--config", cfg.name, "--file", str(ROOT / "scripts/migration/serafina-stage.sql")],
                               cwd=ROOT, env=env, check=True)
            if args.enable_mobile:
                ACTIVE_STEP = "autorização móvel temporária no D1 dedicado"
                subprocess.run(["npx", "--yes", "wrangler", "d1", "execute", STAGE, "--remote", "--yes",
                                "--config", cfg.name, "--file", str(ROOT / "scripts/migration/mobile-stage.sql")],
                               cwd=ROOT, env=env, check=True)
            if args.enable_payments:
                ACTIVE_STEP = "limite de uso do Stripe de teste no D1 dedicado"
                subprocess.run(["npx", "--yes", "wrangler", "d1", "execute", STAGE, "--remote", "--yes",
                                "--config", cfg.name, "--file", str(ROOT / "scripts/migration/payments-stage.sql")],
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
                secret_values = {"MIGRATION_ASSET_SECRET": secret}
                if discord:
                    secret_values.update(MIGRATION_DISCORD_CLIENT_SECRET=discord["client_secret"],
                                         MIGRATION_FIREBASE_SIGNER=json.dumps(discord["signer"], separators=(",", ":")))
                secret_values.update(serafina_secrets)
                if stripe:
                    secret_values["STRIPE_TEST_SECRET_KEY"] = stripe["secret"]
                json.dump(secret_values, secret_file)
                secret_file.flush()
                result = subprocess.run(command + ["--secrets-file", secret_file.name], cwd=ROOT, env=env,
                                        text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
                if discord or serafina_secrets or stripe:
                    # Wrangler or an error trace could expose an object fragment. Suppress all
                    # captured deploy output when private signer credentials were supplied.
                    print("Wrangler deploy:", "concluído" if result.returncode == 0 else "falhou", flush=True)
                else:
                    print(result.stdout.replace(config["apiKey"], "[web API key]").replace(secret, "[secret]"), flush=True)
        else:
            result = subprocess.run(command, cwd=ROOT, env=env, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            print(result.stdout.replace(config["apiKey"], "[web API key]"), flush=True)
        result.check_returncode()
    reported = ORIGIN_RE.search(result.stdout)
    if reported:
        origin = reported.group(0)
    elif discord:
        origin = redirect_uri.removesuffix("/v1/auth/discord/callback")
    else:
        raise ValueError("Deploy retornou sem o endereço workers.dev esperado. Confira a saída.")
    # Persist the non-secret address even when the smoke test fails.
    PRIVATE.mkdir(mode=0o700, exist_ok=True)
    (PRIVATE / "migration-preview-origin.txt").write_text(origin + "\n")
    print("[3/4] Verificando dados e arquivos no endereço da prévia...", flush=True)
    verify(origin, "admin" if args.enable_admin else "community" if args.enable_community else "member-writes" if args.enable_member_writes else "read-only", args.enable_discord if args.enable_auth else None, args.serafina_external if args.enable_serafina else None, args.enable_payments, args.enable_mobile)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.CalledProcessError, StopIteration) as error:
        report_error(error)
        sys.exit(1)
