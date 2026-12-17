"""Build the owner-only image readers outside the public GitHub Pages checkout.

Pass an extracted TT4-TT5 gallery and an external static output folder.
Reuse the public viewer, contents and teaching controls. Only use the output on
owner-authenticated hosting. No account or file-picker code is needed to read a page.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import shutil
from PIL import Image
from build import build_viewer, parse_toc

ROOT = Path(__file__).resolve().parent
GALLERY = "https://ronandownes.github.io/gallery/"
BOOKS = {"tt4":559, "tt5":392}


def encode(pair):
    source, target = pair
    with Image.open(source) as image:
        image.save(target, quality=78, method=4)
        with Image.open(target) as converted:
            converted.load()
            if converted.size != image.size:
                raise ValueError(f"Page size changed at {source}")


def build(source, dest):
    if (dest.is_relative_to(ROOT) or ROOT.is_relative_to(dest)
            or dest.is_relative_to(source) or source.is_relative_to(dest)):
        raise ValueError("Keep the public repository, extracted books and private site separate.")
    dest.mkdir(parents=True,exist_ok=True)
    for name in ("text-tests.js","text-tests.css","whiteboard.css","whiteboard.js","recorder.js","favicon.svg"):
        shutil.copyfile(ROOT/name, dest/name)
    template = (ROOT/"template.html").read_text(encoding="utf-8")
    topics = []
    for book, count in BOOKS.items():
        out = dest/book
        pages = out/"webp"
        pages.mkdir(parents=True,exist_ok=True)
        for file in ("toc.txt","cover.webp"):
            shutil.copyfile(ROOT/book/file, out/file)
        inputs = [(source/book/"pages"/f"{i:03}.jpg", pages/f"{i:03}.webp") for i in range(1,count+1)]
        with ThreadPoolExecutor(max_workers=5) as pool:
            list(pool.map(encode,inputs))
        if set(pages.iterdir()) != {target for _, target in inputs}:
            raise ValueError(f"Unexpected image files in {pages}")
        build_viewer(out, template, private_images=True)
        for chapter in parse_toc(out)["chapters"]:
            for entry in [chapter, *chapter["sections"]]:
                label = " ".join(filter(None,[entry["code"],entry["title"]]))
                if not chapter["code"] and entry is not chapter:
                    label = "Answers · " + label
                topics.append([book,label,entry["start"]])

    # The same five covers lead both galleries. The remaining books stay on GitHub.
    html = (ROOT/"index.html").read_text(encoding="utf-8").split('<section aria-labelledby="more-books">')[0]
    html = html.replace('href="index.html" class="active" aria-current="page">Gallery', f'href="{GALLERY}#my-books">All books')
    for book in ("am4","am42","ft"):
        cover = f"{book}/webp/001.webp"
        shutil.copyfile(ROOT/cover, dest/f"{book}.webp")
        html = html.replace('src="'+cover+'"',f'src="{book}.webp"')
        html = html.replace(f'href="{book}/viewer.html"',f'href="{GALLERY}{book}/viewer.html"')
    html = html.replace('<title>Maths Gallery</title>', '<title>Maths Gallery · Higher Level</title>')
    html = html.replace('<head>', '<head>\n<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">')
    html += (ROOT/"book-search.html").read_text(encoding="utf-8").replace("__TOPICS__",json.dumps(topics).replace("<",r"\u003c"))
    (dest/"index.html").write_text(html,encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("extracted",type=Path)
    parser.add_argument("output",type=Path)
    args = parser.parse_args()
    build(args.extracted.resolve(),args.output.resolve())
