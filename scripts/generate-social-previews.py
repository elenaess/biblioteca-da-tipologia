"""Build crawler-readable share pages from the anonymous, published catalogue."""
import hashlib
import html
import io
import json
import os
import re
from pathlib import Path
from urllib.parse import urlencode, urljoin, urlsplit
from urllib.request import Request, urlopen

from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
CONFIG = (ROOT / "packages/domain/src/project-config.ts").read_text()
def config(key):
    return re.search(r'\b' + key + r':\s*"([^"]+)"', CONFIG).group(1)

BASE = (os.getenv("VITE_PUBLIC_SITE_URL") or config("webUrl")).rstrip("/") + "/"
SUPA = (os.getenv("VITE_SUPABASE_URL") or config("supabaseUrl")).rstrip("/")
KEY = os.getenv("VITE_SUPABASE_PUBLISHABLE_KEY") or config("supabasePublishableKey")
NAME = "Biblioteca da Tipologia"
DESC = "Explore livros, textos-base e artigos sobre Eneagrama, Socionics, Psicossofia e outras teorias da personalidade."
ID = re.compile(r"^[0-9a-fA-F-]{36}$")
IMAGE_PATH = re.compile(r"^/storage/v1/object/(?:public|sign)/editorial-images/([a-fA-F0-9-]{36}\.(?:png|jpg|jpeg|webp))$")
FONT_DIR = Path("/usr/share/fonts/truetype/dejavu")
Image.MAX_IMAGE_PIXELS = 24_000_000

def request(url, data=None, auth=False, max_bytes=8_000_000):
    headers = {"User-Agent": "Biblioteca-Share-Builder/1.0"}
    if auth:
        headers["apikey"] = KEY
        if not KEY.startswith("sb_publishable_"):
            headers["Authorization"] = "Bearer " + KEY
    if data is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(data).encode()
    with urlopen(Request(url, data=data, headers=headers), timeout=25) as response:
        result = response.read(max_bytes + 1)
    if len(result) > max_bytes:
        raise ValueError("Response exceeds size limit")
    return result

def catalogue():
    books = []
    offset = 0
    while True:
        query = urlencode({"select": "id,title,authors,language,description,cover_url,status,topics", "status": "eq.published", "order": "id", "limit": 500, "offset": offset})
        page = json.loads(request(SUPA + "/rest/v1/books?" + query, auth=True))
        if not isinstance(page, list):
            raise ValueError("Unexpected catalogue response")
        books.extend(page)
        if len(page) < 500:
            return books
        offset += len(page)

def cover(book):
    value = book.get("cover_url") or ""
    parts = urlsplit(value)
    match = IMAGE_PATH.fullmatch(parts.path)
    # Only download editorial covers already readable anonymously. No service-role key.
    if parts.scheme != "https" or parts.netloc != urlsplit(SUPA).netloc or not match:
        return None
    path = match.group(1)
    signed = json.loads(request(SUPA + "/storage/v1/object/sign/editorial-images/" + path, {"expiresIn": 300}, auth=True))
    signed_url = signed.get("signedURL") or signed.get("signedUrl")
    if not signed_url:
        raise ValueError("No signed cover URL")
    if signed_url.startswith("/object/"):
        signed_url = SUPA + "/storage/v1" + signed_url
    else:
        signed_url = urljoin(SUPA + "/", signed_url)
    if urlsplit(signed_url).netloc != urlsplit(SUPA).netloc:
        raise ValueError("Unexpected cover host")
    with Image.open(io.BytesIO(request(signed_url))) as im:
        return ImageOps.exif_transpose(im).convert("RGB")

def font(size, serif=False, bold=False):
    name = ("DejaVuSerif" if serif else "DejaVuSans") + ("-Bold" if bold else "") + ".ttf"
    try:
        return ImageFont.truetype(str(FONT_DIR / name), size)
    except OSError:
        return ImageFont.truetype(name, size)

def wrapped(draw, value, f, width):
    lines, line = [], ""
    for word in value.split():
        trial = (line + " " + word).strip()
        if line and draw.textlength(trial, font=f) > width:
            lines.append(line)
            line = word
        else:
            line = trial
        while draw.textlength(line, font=f) > width and len(line) > 1:
            cut = len(line) - 1
            while cut > 1 and draw.textlength(line[:cut], font=f) > width:
                cut -= 1
            lines.append(line[:cut])
            line = line[cut:]
    if line:
        lines.append(line)
    return lines

def fit_text(draw, text, x, y, width, max_lines, initial, fill, serif=False):
    for size in range(initial, 23, -2):
        f = font(size, serif=serif, bold=not serif)
        lines = wrapped(draw, text, f, width)
        if len(lines) <= max_lines:
            break
    if len(lines) > max_lines:
        lines = lines[:max_lines]
        while draw.textlength(lines[-1] + "…", font=f) > width and lines[-1]:
            lines[-1] = lines[-1][:-1]
        lines[-1] += "…"
    for line in lines:
        draw.text((x,y), line, font=f, fill=fill)
        y += size + 11
    return y

def logo(canvas, x, y, size):
    try:
        with Image.open(DIST / "brand-symbol.png") as source:
            mark = ImageOps.contain(source.convert("RGBA"), (size, size))
            canvas.paste(mark, (x+(size-mark.width)//2,y+(size-mark.height)//2), mark)
    except (OSError, ValueError):
        pass

def render(book=None, art=None):
    canvas = Image.new("RGB", (1200,630), "#eae1d3")
    draw = ImageDraw.Draw(canvas)
    draw.rectangle((0,0,1199,629), outline="#c9b7a2", width=3)
    draw.rectangle((0,0,1199,12), fill="#624b3b")
    ink, muted = "#352c25", "#725d4b"
    if book is None:
        logo(canvas, 515, 58, 170)
        draw.line((440,249,760,249), fill="#b8a18a", width=2)
        draw.text((600,302), "Biblioteca da Tipologia", font=font(65,serif=True), anchor="mm", fill=ink)
        draw.text((600,394), "Livros · Textos-base · Artigos", font=font(31), anchor="mm", fill=muted)
        draw.text((600,484), "Um acervo dedicado ao estudo da personalidade.", font=font(25), anchor="mm", fill=muted)
    else:
        logo(canvas, 66, 48, 64)
        draw.text((145,68), NAME, font=font(25,serif=True), fill=ink)
        draw.line((67,130,1133,130), fill="#b8a18a", width=2)
        draw.text((70,173), "DO ACERVO", font=font(21,bold=True), fill=muted)
        end = fit_text(draw, book["title"], 70, 222, 610, 4, 56, ink, serif=True)
        authors = ", ".join(book.get("authors") or [])
        if authors:
            fit_text(draw, authors, 70, min(end+18, 490), 610, 2, 27, muted)
        draw.text((70,563), "Biblioteca digital  ·  Explore a obra", font=font(22), fill=muted)
        if art:
            # Full cover, no cropping, on a contrasting matte.
            art = ImageOps.contain(art,(358,440),Image.Resampling.LANCZOS)
            x,y = 935-art.width//2, 365-art.height//2
            draw.rounded_rectangle((x-5,y-5,x+art.width+6,y+art.height+8), radius=5, fill="#b9a58e")
            canvas.paste(art,(x,y))
        else:
            draw.rounded_rectangle((766,160,1100,573),radius=7,fill="#624b3b")
            logo(canvas, 865, 208, 135)
            draw.text((933,405), "ACERVO", font=font(31,serif=True), anchor="mm", fill="#f1e6d8")
            draw.text((933,450), "Biblioteca da Tipologia", font=font(17), anchor="mm", fill="#f1e6d8")
    return canvas

def save_image(canvas, stem):
    stream = io.BytesIO()
    canvas.save(stream, format="JPEG", quality=88, optimize=True)
    data = stream.getvalue()
    filename = "social/" + stem + "-" + hashlib.sha256(data).hexdigest()[:12] + ".jpg"
    (DIST / filename).write_bytes(data)
    return urljoin(BASE, filename)

def escape(s):
    return html.escape(str(s), quote=True)

def metadata(title, desc, url, image, kind):
    values = {"og:type": kind, "og:site_name": NAME, "og:locale": "pt_BR", "og:title": title, "og:description": desc, "og:url": url, "og:image": image, "og:image:secure_url": image, "og:image:type": "image/jpeg", "og:image:width": "1200", "og:image:height": "630", "og:image:alt": title}
    twitter = {"twitter:card": "summary_large_image", "twitter:title": title, "twitter:description": desc, "twitter:image": image, "twitter:image:alt": title}
    return "\n".join([f'<meta property="{k}" content="{escape(v)}">' for k,v in values.items()] + [f'<meta name="{k}" content="{escape(v)}">' for k,v in twitter.items()] + [f'<link rel="canonical" href="{escape(url)}">'])

def book_page(book, image):
    ident = book["id"]
    title = book["title"]
    authors = ", ".join(book.get("authors") or [])
    desc = " · ".join(filter(None,[authors, re.sub(r"\s+", " ", book.get("description") or "").strip()])) or "Leia esta obra no acervo da Biblioteca da Tipologia."
    if len(desc) > 220:
        desc = desc[:217].rsplit(" ",1)[0] + "…"
    url = urljoin(BASE, "livro/" + ident + "/")
    target = urljoin(BASE, "#/livro/" + ident)
    tags = metadata(title, desc, url, image, "book")
    path = DIST / "livro" / ident
    path.mkdir(parents=True, exist_ok=True)
    # Do not use HTTP or meta-refresh redirects: crawlers need this document's OG tags.
    (path / "index.html").write_text(f'''<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#624b3b"><title>{escape(title)} | {NAME}</title><meta name="description" content="{escape(desc)}">
{tags}
</head><body style="background:#eae1d3;color:#352c25;font:18px system-ui;text-align:center;padding:40px"><h1>{escape(title)}</h1><p>{escape(desc)}</p><p><a href="{escape(target)}">Abrir livro na Biblioteca da Tipologia</a></p><script>location.replace({json.dumps(target)});</script></body></html>''', encoding="utf-8")

def main():
    books = catalogue()  # A failed catalogue query must not publish an empty snapshot.
    (DIST / "social").mkdir(exist_ok=True)
    homepage = save_image(render(), "biblioteca")
    index = DIST / "index.html"
    source = index.read_text(encoding="utf-8")
    if "</head>" not in source:
        raise ValueError("Missing head in built index")
    index.write_text(source.replace("</head>", metadata(NAME,DESC,BASE,homepage,"website") + "\n</head>",1), encoding="utf-8")
    count = 0
    for book in books:
        if book.get("status") != "published" or not ID.fullmatch(book.get("id","")) or not book.get("title"):
            continue
        art = None
        try:
            art = cover(book)
        except Exception as exc:
            print("Cover unavailable for", book["id"], type(exc).__name__)
        image = save_image(render(book,art),book["id"])
        book_page(book,image)
        count += 1
    # Newly added books still open normally while waiting for the next static deploy.
    (DIST / "404.html").write_text('''<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Biblioteca da Tipologia</title></head><body><a href="''' + escape(BASE) + '''">Voltar à Biblioteca</a><script>const m=location.pathname.match(/\/livro\/([a-fA-F0-9-]{36})\/?$/);if(m)location.replace(''' + json.dumps(BASE) + '''+"#/livro/"+m[1]);</script></body></html>''',encoding="utf-8")
    print(f"Generated {count} public book share pages.")

if __name__ == "__main__":
    main()
