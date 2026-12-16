#!/usr/bin/env python3
"""Build a private, directly readable Text & Tests archive from the image PDFs.

Requires PyMuPDF and Pillow with WebP support. Run once to extract the pages,
then rebuild with build.py and use --repack to refresh the offline readers.
Only the lookup table and two thumbnail covers belong in the site repository.
"""

import argparse
import hashlib
import io
import json
import mmap
import re
import shutil
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import ZIP_STORED, ZipFile, ZipInfo

import fitz
from PIL import Image

ROOT = Path(__file__).resolve().parent
MANIFEST = ROOT / "text-tests-files.js"
PREFIX = "window.textTestsFiles = "
# Each PDF begins with a reader control sheet, immediately before the cover.
BOOKS = {"tt4": (559, (1442, 1890)), "tt5": (392, (1445, 1890))}


def extract(book, source, offline):
    count, dimensions = BOOKS[book]
    pages = offline / book / "pages"
    pages.mkdir(parents=True, exist_ok=True)
    if not pages.resolve().is_relative_to(offline):
        raise ValueError(f"Unexpected image directory link in {offline}")
    path = source / f"{book}hl.pdf"
    offsets = []
    with fitz.open(path) as pdf, path.open("rb") as stream, mmap.mmap(
        stream.fileno(), 0, access=mmap.ACCESS_READ
    ) as data:
        if len(pdf) != count + 1:
            raise ValueError(f"Unexpected page count in {path}")
        cursor = 0
        for i in range(1, len(pdf)):
            page = pdf[i]
            images = page.get_images()
            # The supported editions paint one unrotated RGB JPEG edge to edge.
            if (page.rotation or len(images) != 1 or images[0][1] != 0
                    or images[0][2:4] != dimensions or images[0][8] != "DCTDecode"
                    or page.read_contents() != pdf[1].read_contents()):
                raise ValueError(f"Unexpected image layout in {path}, PDF page {i + 1}")
            jpeg = pdf.xref_stream_raw(images[0][0])
            # Locate the actual bytes, in page order, without re-encoding.
            start = data.find(jpeg, cursor)
            if start < 0:
                raise ValueError(f"Missing or reordered JPEG in {path}, PDF page {i + 1}")
            cursor = start + len(jpeg)
            offsets.append([start, len(jpeg)])
            target = pages / f"{i:03}.jpg"
            if target.is_symlink():
                raise ValueError(f"Refusing to overwrite link {target}")
            target.write_bytes(jpeg)
            if i == 1:
                with Image.open(io.BytesIO(jpeg)) as cover:
                    cover.thumbnail((480, 700), Image.Resampling.LANCZOS)
                    cover.save(ROOT / book / "cover.webp", quality=89, method=6)
        return {"size": len(data), "sha256": hashlib.sha256(data).hexdigest(),
                "pages": offsets}


def store(archive, offline, name):
    # Stable headers keep byte ranges and hashes consistent across machines.
    path = offline / name
    if path.is_symlink() or not path.resolve().is_relative_to(offline):
        raise ValueError(f"Unexpected link in offline files at {path}")
    entry = ZipInfo(name, date_time=(2020, 1, 1, 0, 0, 0))
    entry.create_system = 3
    entry.external_attr = 0o100644 << 16
    archive.writestr(entry, path.read_bytes(), compress_type=ZIP_STORED)
    return entry.header_offset + len(entry.FileHeader()), entry.file_size


def pack(path, offline, books):
    with ZipFile(path, "w") as archive:
        for book, record in books.items():
            end = None
            gaps = set()
            for i, (_, expected) in enumerate(record["pages"], 1):
                start, size = store(archive, offline, f"{book}/pages/{i:03}.jpg")
                if size != expected:
                    raise ValueError(f"Size mismatch in {book}, image {i}")
                if end is None:
                    record["zipStart"] = start
                else:
                    gaps.add(start - end)
                end = start + size
            if len(gaps) != 1:
                raise ValueError(f"Variable ZIP header length in {book}")
            record.update(zipEnd=end, zipStep=gaps.pop())
        # Viewer changes cannot alter the image ranges above.
        used = set(archive.namelist())
        for item in sorted(offline.rglob("*")):
            name = item.relative_to(offline).as_posix()
            if item.is_file() and name not in used:
                store(archive, offline, name)
    with path.open("rb") as stream:
        for record in books.values():
            stream.seek(record["zipStart"])
            content = stream.read(record["zipEnd"] - record["zipStart"])
            record["zipHash"] = hashlib.sha256(content).hexdigest()


def include_readers(offline):
    """Reuse the live Gallery's readers and only its two relevant cards."""
    for name in ("text-tests-files.js", "text-tests.js", "text-tests.css",
                 "favicon.svg", "whiteboard.js", "whiteboard.css", "recorder.js"):
        shutil.copyfile(ROOT / name, offline / name)
    for book in BOOKS:
        for name in ("viewer.html", "index.json", "toc.txt", "cover.webp"):
            shutil.copyfile(ROOT / book / name, offline / book / name)
    home = (ROOT / "index.html").read_text(encoding="utf-8")
    grid = home.index('<div class="grid">') + len('<div class="grid">')
    cards = re.findall(r'<div class="card">\s*<a href="tt[45]/viewer.html">.*?</a>\s*</div>',
                       home[grid:], re.S)
    if len(cards) != 2:
        raise ValueError("Both gallery cards are required")
    home = home[:grid] + "\n".join(cards) + "</div></main></body></html>\n"
    home = home.replace("Textbooks and Formulae &amp; Tables", "Text &amp; Tests · Higher Level")
    home = home.replace("Mathematics formulae, tables and textbook collections.",
                        "Choose a book, then search the contents or click the page number to jump to a printed page.")
    home = home.replace("<title>Gallery</title>", "<title>TT4 &amp; TT5 · Offline gallery</title>")
    home = home.replace(">Gallery</a>", ">Offline gallery</a>")
    (offline / "index.html").write_text(home, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT.parent / "sources")
    parser.add_argument("--offline", type=Path, default=ROOT.parent / "offline")
    parser.add_argument("--zip", type=Path, default=ROOT.parent / "TT4-TT5.zip")
    parser.add_argument("--repack", action="store_true", help="Reuse the extracted images and include the latest readers")
    args = parser.parse_args()
    offline, dest = args.offline.resolve(), args.zip.resolve()
    if (offline.is_relative_to(ROOT) or ROOT.is_relative_to(offline)
            or dest.is_relative_to(ROOT) or dest.is_relative_to(offline)
            or dest.suffix.lower() != ".zip"):
        parser.error("Keep the private folder and the ZIP separate and outside the site.")
    if args.repack:
        original = MANIFEST.read_text(encoding="utf-8").strip()
        books = json.loads(original.removeprefix(PREFIX).removesuffix(";"))
        include_readers(offline)
    else:
        books = {book: extract(book, args.source.resolve(), offline) for book in BOOKS}
    dest.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=dest.parent, delete=False) as handle:
        temp = Path(handle.name)
    try:
        pack(temp, offline, books)
        script = PREFIX + json.dumps(books, separators=(",", ":")) + ";"
        if args.repack:
            if script != original:
                raise ValueError("Image ranges or hashes changed. Archive was not replaced.")
        else:
            MANIFEST.write_text(script + "\n", encoding="utf-8")
        temp.replace(dest)
    finally:
        temp.unlink(missing_ok=True)
    print(f"Packed {sum(len(b['pages']) for b in books.values())} images in {dest}")


if __name__ == "__main__":
    main()
