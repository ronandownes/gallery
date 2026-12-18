#!/usr/bin/env python3
from pathlib import Path
import sys, json, html, re

DEFAULT_GALLERY_ROOT = Path(r"E:/gallery")
IMAGE_DIR_NAME = "webp"
IMG_EXTS = {".webp", ".png", ".jpg", ".jpeg"}

def natural_sort_key(s):
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r"(\d+)", s)]

def list_images(folder):
    if not folder.is_dir():
        return []
    files = [p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in IMG_EXTS]
    files.sort(key=lambda p: natural_sort_key(p.name))
    return files

def local_book_pages(book_dir):
    """The two Text & Tests readers have a public cover and a private page source."""
    manifest = book_dir.parent / "text-tests-files.js"
    if not (book_dir / "cover.webp").is_file() or not manifest.is_file():
        return []
    raw = manifest.read_text(encoding="utf-8")
    files = json.loads(raw.partition("=")[2].strip().rstrip(";"))
    count = len(files.get(book_dir.name, {}).get("pages", []))
    return [f"{n:03}.jpg" for n in range(1, count + 1)]

def find_books(gallery, only=None):
    books = []
    skip_names = {"__pycache__", ".git", ".github", "archive", "misc"}
    for entry in sorted(gallery.iterdir(), key=lambda p: p.name.lower()):
        if not entry.is_dir():
            continue
        if entry.name.startswith('.') or entry.name.lower() in skip_names:
            continue
        if only is not None and entry.name not in only:
            continue
        if (entry / 'capture-status.json').is_file() or local_book_pages(entry) or list_images(entry / IMAGE_DIR_NAME):
            books.append(entry)
    return books

def find_toc_file(book_dir):
    preferred = book_dir / 'toc.txt'
    if preferred.exists():
        return preferred
    txts = sorted([p for p in book_dir.iterdir() if p.is_file() and p.suffix.lower() == '.txt'], key=lambda p: p.name.lower())
    return txts[0] if txts else None

def safe_int(value, default=1):
    try:
        return int(str(value).strip())
    except Exception:
        return default

def parse_toc(book_dir):
    toc_file = find_toc_file(book_dir)
    if not toc_file:
        return {"chapters": []}
    chapters = []
    current_chapter = None
    for raw_line in toc_file.read_text(encoding='utf-8').splitlines():
        line = raw_line.strip()
        if not line or line.startswith('#'):
            continue
        parts = [p.strip() for p in line.split('|')]
        kind = parts[0].upper()
        kv, positional = {}, []
        for p in parts[1:]:
            if '=' in p:
                k, v = p.split('=', 1)
                kv[k.strip().lower()] = v.strip()
            else:
                positional.append(p)
        if kind == 'CHAPTER':
            code = positional[0] if len(positional) > 0 else ''
            title = positional[1] if len(positional) > 1 else ''
            current_chapter = {
                'code': code,
                'title': title,
                'start': safe_int(kv.get('start'), 1),
                'end': safe_int(kv.get('end'), 0),
                'sections': []
            }
            chapters.append(current_chapter)
        elif kind == 'SECTION' and current_chapter is not None:
            code = positional[0] if len(positional) > 0 else ''
            title = positional[1] if len(positional) > 1 else ''
            current_chapter['sections'].append({
                'code': code,
                'title': title,
                'start': safe_int(kv.get('start'), 1),
                'end': safe_int(kv.get('end'), 0)
            })
    return {'chapters': chapters}

def read_page_offset(book_dir):
    toc_file = find_toc_file(book_dir)
    if not toc_file:
        return 0
    for raw_line in toc_file.read_text(encoding='utf-8').splitlines():
        line = raw_line.strip()
        if line.upper().startswith('OFFSET'):
            parts = [p.strip() for p in line.split('|')]
            if len(parts) >= 2:
                return safe_int(parts[1], 0)
    return 0

def build_viewer(book_dir, template_html, *, private_images=False):
    image_files = list_images(book_dir / IMAGE_DIR_NAME)
    status_path = book_dir / 'capture-status.json'
    capture = json.loads(status_path.read_text(encoding='utf-8')) if status_path.is_file() else {}
    external_base = capture.get('imageBase')
    external_pages = [f'{i:03}.webp' for i in range(1, capture.get('pageCount', 0) + 1)] if external_base else []
    direct_images = bool(external_pages) or (book_dir.name in ('tt4', 'tt5') and bool(image_files))
    local_pages = [] if private_images or direct_images else local_book_pages(book_dir)
    if not image_files and not local_pages and not external_pages:
        print(f"SKIP {book_dir.name}: no images in {IMAGE_DIR_NAME}/")
        return False
    pages = external_pages or local_pages or [p.name for p in image_files]
    toc = parse_toc(book_dir)
    page_offset = read_page_offset(book_dir)

    rendered = template_html
    if local_pages or private_images or direct_images:
        # Keep the canonical TOC in printed numbers. Only the reader maps to the image index.
        name = html.escape(book_dir.name)
        resources = f'''<link rel="stylesheet" href="../text-tests.css">
<script src="../text-tests-files.js"></script>
<script src="../text-tests.js" data-book="{name}"></script>'''
        if private_images or direct_images:
            resources = resources.replace('<script src="../text-tests-files.js"></script>\n', '')
        rendered = rendered.replace("<!-- book-resources -->", resources)
        rendered = rendered.replace("<title>__BOOK_NAME__ - Viewer</title>",
                                    f"<title>{name.upper()} · Text &amp; Tests {name[-1]} · Higher Level Maths</title>")
    if private_images or direct_images:
        # TT4 includes a blank leaf between the answers and back cover.
        rendered = rendered.replace('const printedCount = config.pages.length - config.pageOffset - (reader ? 1 : 0);',
                                    'const printedCount = config.toc.chapters.at(-1).end;')
    rendered = rendered.replace('__BOOK_NAME__', html.escape(book_dir.name))
    rendered = rendered.replace('__PAGES__', json.dumps(pages))
    rendered = rendered.replace('__IMG_BASE__', json.dumps(external_base or ("pages" if local_pages else IMAGE_DIR_NAME)))
    rendered = rendered.replace('__TOC__', json.dumps(toc))
    rendered = rendered.replace('__PAGE_OFFSET__', str(page_offset))

    # Optional capture status makes incomplete books explicit without shifting page numbers.
    if external_base:
        rendered = rendered.replace('const reader = window.createLocalReader?.', 'pageImage.crossOrigin = "anonymous";\nconst reader = window.createLocalReader?.')
    if direct_images and capture:
        missing = capture.get("missingPrintedPages", [])
        if missing:
            first, last = missing[0], missing[-1]
            note = (f'<div class="tt-links" style="font-size:12px;padding:8px 10px;line-height:1.45" role="note">'
                    f'Captured pages 1–{capture["capturedPrintedPages"]}. Pages {first}–{last} and the back cover are not yet captured. '
                    '<a href="local-viewer.html" style="color:inherit;text-decoration:underline">Open original local-file reader</a>.</div>')
            rendered = rendered.replace('<div class="toc-content" id="toc-content"></div>',
                                        note + '\n  <div class="toc-content" id="toc-content"></div>')

    (book_dir / 'viewer.html').write_text(rendered, encoding='utf-8')

    index_data = {
        'book': book_dir.name,
        'pages': pages,
        'pageCount': len(pages),
        'pageOffset': page_offset,
        'hasTOC': len(toc['chapters']) > 0,
        'tocChapters': len(toc['chapters']),
        'imageDir': external_base or IMAGE_DIR_NAME,
    }
    if local_pages:
        index_data.update(imageDir=None, localImages=True)
    if local_pages or private_images or direct_images:
        index_data.update(cover="cover.webp",
                          tocChapters=sum(bool(c['code']) for c in toc['chapters']),
                          printedPages=toc['chapters'][-1]['end'] if private_images or direct_images else len(pages) - page_offset - 1)
    (book_dir / 'index.json').write_text(json.dumps(index_data, indent=2), encoding='utf-8')
    toc_name = find_toc_file(book_dir).name if find_toc_file(book_dir) else 'none'
    print(f"OK   {book_dir.name}: {len(pages)} pages, {index_data['tocChapters']} chapters ({toc_name})")
    return True

def build_gallery_index(gallery, books):
    # Preserve the curated Gallery homepage rather than replacing its shared Maths design.
    existing = gallery / "index.html"
    if existing.is_file() and "GALLERY_CUSTOM_HOME" in existing.read_text(encoding="utf-8"):
        print("Gallery homepage preserved (GALLERY_CUSTOM_HOME).")
        return
    entries = []
    for book_dir in books:
        images = list_images(book_dir / IMAGE_DIR_NAME)
        if not images:
            continue
        idx_file = book_dir / 'index.json'
        if idx_file.exists():
            try:
                info = json.loads(idx_file.read_text(encoding='utf-8'))
            except Exception:
                info = {'book': book_dir.name, 'pageCount': len(images), 'hasTOC': False, 'tocChapters': 0}
        else:
            info = {'book': book_dir.name, 'pageCount': len(images), 'hasTOC': False, 'tocChapters': 0}
        thumb = f"{book_dir.name}/{IMAGE_DIR_NAME}/{images[0].name}"
        href = f"{book_dir.name}/viewer.html"
        entries.append({**info, 'thumb': thumb, 'href': href})

    cards = []
    for e in entries:
        toc_label = f" · {e.get('tocChapters', 0)} ch" if e.get('hasTOC') else ''
        cards.append(f'''<div class="card">\n  <a href="{html.escape(e['href'])}">\n    <img class="card-thumb" src="{html.escape(e['thumb'])}" alt="">\n    <div class="card-info">\n      <div class="card-title">{html.escape(e['book'])}</div>\n      <div class="card-meta">{e.get('pageCount', 0)} pages{toc_label}</div>\n    </div>\n  </a>\n</div>''')

    gallery_html = f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Gallery</title>
<style>
* {{ box-sizing: border-box; }}
body {{ margin:0; padding:24px; font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif; background:#1a1a1a; color:#e8e8e8; }}
h1 {{ margin:0 0 18px; font-size:22px; }}
.grid {{ display:grid; grid-template-columns:repeat(auto-fill, minmax(200px, 1fr)); gap:16px; }}
.card {{ background:#222; border:1px solid #333; border-radius:10px; overflow:hidden; transition:transform .15s, border-color .15s; }}
.card:hover {{ transform:translateY(-2px); border-color:#7f5cff; }}
.card a {{ color:inherit; text-decoration:none; display:block; }}
.card-thumb {{ width:100%; aspect-ratio:3 / 4; object-fit:cover; display:block; background:#111; }}
.card-info {{ padding:10px; }}
.card-title {{ font-size:14px; font-weight:700; margin-bottom:4px; color:#fff; }}
.card-meta {{ font-size:11px; color:#9f9f9f; }}
</style>
</head>
<body>
<h1>Gallery</h1>
<div class="grid">
{chr(10).join(cards)}
</div>
</body>
</html>'''
    (gallery / 'index.html').write_text(gallery_html, encoding='utf-8')
    print(f"Gallery index: {len(entries)} book(s) -> index.html")

def parse_args(argv):
    gallery = DEFAULT_GALLERY_ROOT
    filtered = []
    i = 0
    while i < len(argv):
        if argv[i] == '--gallery' and i + 1 < len(argv):
            gallery = Path(argv[i + 1])
            i += 2
        else:
            filtered.append(argv[i])
            i += 1
    only = set(filtered) if filtered else None
    return gallery.resolve(), only

def main():
    gallery, only = parse_args(sys.argv[1:])
    template_path = gallery / 'template.html'
    if not template_path.exists():
        print(f"ERROR: template.html not found in {gallery}")
        sys.exit(1)
    template_html = template_path.read_text(encoding='utf-8')
    books = find_books(gallery, only)
    if not books:
        print(f"No valid book folders found. Expected {IMAGE_DIR_NAME}/ with at least one image.")
        sys.exit(1)
    print(f"Gallery: {gallery}")
    print(f"Found {len(books)} valid book(s)\n")
    built = 0
    for book in books:
        if build_viewer(book, template_html):
            built += 1
    build_gallery_index(gallery, books)
    print(f"\nDone: {built}/{len(books)} viewer(s) built")

if __name__ == '__main__':
    main()
