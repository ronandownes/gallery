#!/usr/bin/env python3
"""Build a lossless image-book PDF, chapter PDFs, a manifest and a local review ZIP.
Requires Python 3.9+ and Pillow. No credentials in configuration or output."""
import argparse, hashlib, html, io, json, os, re, struct, subprocess, tempfile, zipfile
from pathlib import Path
from PIL import Image

def slug(s):
    return re.sub(r'[^a-z0-9]+','-',s.lower()).strip('-') or 'book'

def read_toc(path, n):
    if not path: return 0, []
    offset=0; chapters=[]
    for line in Path(path).read_text(encoding='utf-8-sig').splitlines():
        p=[s.strip() for s in line.split('|')]
        if p[0].upper()=='OFFSET': offset=int(p[1])
        if p[0].upper()=='CHAPTER':
            v=dict(x.split('=',1) for x in p[3:] if '=' in x)
            chapters.append(dict(code=p[1],title=p[2],start=int(v['start']),end=int(v['end'])))
    if offset<0 or any(c['start']<1 or c['end']<c['start'] or offset+c['end']>n for c in chapters):
        raise ValueError('TOC range falls outside captures; verify OFFSET and page ranges.')
    if any(a['end']>=b['start'] for a,b in zip(chapters,chapters[1:])):
        raise ValueError('Overlapping chapter ranges.')
    return offset,chapters

def pdf_image(path):
    with Image.open(path) as im:
        im=im.convert('RGB'); w,h=im.size
        b=io.BytesIO();im.save(b,format='PNG',compress_level=6)
    d=b.getvalue(); pos=8; chunks=[]
    while pos<len(d):
        n=struct.unpack('>I',d[pos:pos+4])[0];kind=d[pos+4:pos+8]
        if kind==b'IDAT':chunks.append(d[pos+8:pos+8+n])
        pos+=n+12
    return w,h,b''.join(chunks)

class PDF:
    def __init__(self,path,title):
        self.path=path; self.tmp=path.with_suffix('.pdf.tmp');self.f=self.tmp.open('wb')
        self.f.write(b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');self.offsets=[0,None,None];self.pages=[];self.title=title;self.closed=False
    def reserve(self):
        self.offsets.append(None);return len(self.offsets)-1
    def obj(self,i,data):
        self.offsets[i]=self.f.tell();self.f.write(f'{i} 0 obj\n'.encode()+data+b'\nendobj\n')
    def stream(self,i,header,data):
        self.obj(i,header+f' /Length {len(data)} >>\nstream\n'.encode()+data+b'\nendstream')
    def add(self,w,h,png):
        image=self.reserve();content=self.reserve();page=self.reserve()
        pw=595.28;ph=pw*h/w
        self.stream(image,f'<< /Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 3 /BitsPerComponent 8 /Columns {w} >>'.encode(),png)
        self.stream(content,b'<<',f'q {pw:.4f} 0 0 {ph:.4f} 0 0 cm /Im0 Do Q'.encode())
        self.obj(page,f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {pw:.4f} {ph:.4f}] /Resources << /XObject << /Im0 {image} 0 R >> >> /Contents {content} 0 R >>'.encode());self.pages.append(page)
    @staticmethod
    def txt(s):return '<'+(b'\xfe\xff'+s.encode('utf-16be')).hex()+'>'
    def finish(self,bookmarks=()):
        outline=''
        if bookmarks:
            root=self.reserve(); ids=[self.reserve() for _ in bookmarks]
            for i,((title,p),obj) in enumerate(zip(bookmarks,ids)):
                prev=f'/Prev {ids[i-1]} 0 R' if i else '';nxt=f'/Next {ids[i+1]} 0 R' if i+1<len(ids) else ''
                self.obj(obj,f'<< /Title {self.txt(title)} /Parent {root} 0 R {prev} {nxt} /Dest [{self.pages[p-1]} 0 R /Fit] >>'.encode())
            self.obj(root,f'<< /Type /Outlines /First {ids[0]} 0 R /Last {ids[-1]} 0 R /Count {len(ids)} >>'.encode());outline=f'/Outlines {root} 0 R /PageMode /UseOutlines'
        self.obj(1,f'<< /Type /Catalog /Pages 2 0 R {outline} >>'.encode())
        self.obj(2,f'<< /Type /Pages /Count {len(self.pages)} /Kids [{" ".join(str(p)+" 0 R" for p in self.pages)}] >>'.encode())
        info=self.reserve();self.obj(info,f'<< /Title {self.txt(self.title)} /Producer (BookCapture) >>'.encode())
        at=self.f.tell();self.f.write(f'xref\n0 {len(self.offsets)}\n0000000000 65535 f \n'.encode())
        for o in self.offsets[1:]:self.f.write(f'{o:010d} 00000 n \n'.encode())
        self.f.write(f'trailer\n<< /Size {len(self.offsets)} /Root 1 0 R /Info {info} 0 R >>\nstartxref\n{at}\n%%EOF\n'.encode())
        self.f.close();self.closed=True;os.replace(self.tmp,self.path)
    def abort(self):
        if not self.closed:self.f.close();self.tmp.unlink(missing_ok=True)

def build(source,out,title,book_id,toc=None,notice='',review=True):
    source=Path(source);out=Path(out);out.mkdir(parents=True,exist_ok=True)
    files=sorted((p for p in source.glob('*.webp') if re.fullmatch(r'\d+',p.stem)),key=lambda p:int(p.stem))
    if not files:raise ValueError('No numbered WebP captures')
    nums=[int(p.stem) for p in files]
    if nums!=list(range(1,len(files)+1)):raise ValueError('Missing or duplicated capture file numbers; check folder')
    offset,chapters=read_toc(toc,len(files));base=slug(book_id)
    full=PDF(out/f'{base}-full.pdf',title)
    for c in chapters:
        c['file']=f'{base}-'+(f"chapter-{int(c['code']):02d}" if c['code'].isdigit() else 'answers')+'-'+slug(c['title'])+'.pdf'
    current=None
    try:
        for i,path in enumerate(files,1):
            w,h,data=pdf_image(path);full.add(w,h,data)
            c=next((x for x in chapters if x['start']+offset<=i<=x['end']+offset),None)
            if c and current is None:current=PDF(out/c['file'],title+' - '+c['title'])
            if current:current.add(w,h,data)
            if c and i==c['end']+offset:
                current.finish();current=None
            if i%50==0:print(f'{book_id}: {i}/{len(files)} images converted',flush=True)
        full.finish([(c['title'],c['start']+offset) for c in chapters])
    finally:
        full.abort()
        if current:current.abort()
    manifest={'title':title,'id':book_id,'captureCount':len(files),'pageOffset':offset,'chapters':chapters,'notice':notice,'fullPdf':full.path.name,
              'pages':[{'file':p.name,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()} for p in files]}
    (out/'index.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf-8')
    links=''.join(f'<li><a href="{html.escape(c["file"])}">{html.escape(c["title"])} (pp. {c["start"]}–{c["end"]})</a></li>' for c in chapters)
    (out/'index.html').write_text(f'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>{html.escape(title)}</title><style>body{{font:16px system-ui;max-width:760px;margin:40px auto;padding:0 20px;line-height:1.6}}a{{color:#165baf}}</style><h1>{html.escape(title)}</h1><p>{html.escape(notice)}</p><p><a href="{full.path.name}">Download full book PDF</a></p><h2>Chapter PDFs</h2><ul>{links}</ul>'+('' if chapters else '<p>Chapter downloads pending a verified table of contents.</p>'),encoding='utf-8')
    if review:
        archive=out.parent/(base+'-review.zip')
        tmp=archive.with_suffix('.zip.tmp')
        with zipfile.ZipFile(tmp,'w',compression=zipfile.ZIP_STORED) as z:
            for p in files:z.write(p,'webp/'+p.name)
            z.write(out/'index.json','index.json')
            if toc:z.write(toc,'toc.txt')
        os.replace(tmp,archive);print('Review ZIP:',archive)
    return manifest

def run(*a, cwd=None):subprocess.run(a,cwd=cwd,check=True)
def publish(source,out,manifest,repo):
    # Explicit opt-in; requires authenticated GitHub CLI and Git.
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+',repo):raise ValueError('Invalid GitHub repo')
    run('gh','auth','status')
    branch='capture-'+slug(manifest['id'])+'-'+hashlib.sha256((out/'index.json').read_bytes()).hexdigest()[:10]
    tag=branch+'-pdfs'
    with tempfile.TemporaryDirectory() as d:
        d=Path(d);run('git','init','-b',branch,cwd=d)
        run('git','remote','add','origin','https://github.com/'+repo+'.git',cwd=d)
        dest=d/'webp';dest.mkdir()
        import shutil
        for p in manifest['pages']:shutil.copy2(source/p['file'],dest/p['file'])
        shutil.copy2(out/'index.json',d/'index.json')
        run('git','add','webp','index.json',cwd=d)
        run('git','commit','-m','Capture '+manifest['title'],cwd=d)
        run('git','push','origin',branch,cwd=d)
    pdfs=[str(out/manifest['fullPdf'])]+[str(out/c['file']) for c in manifest['chapters']]
    run('gh','release','create',tag,'--repo',repo,'--target',branch,'--title',manifest['title']+' PDFs','--notes',manifest['notice'] or 'Captured image PDFs',*pdfs)
    # Keep heavy images and PDFs off the existing Pages deployment branch.
    # Only small HTML/index files are committed to main, with a normal fast-forward push.
    raw=f'https://raw.githubusercontent.com/{repo}/{branch}/webp/'
    download=f'https://github.com/{repo}/releases/download/{tag}/'
    with tempfile.TemporaryDirectory() as work:
        d=Path(work)/'gallery'
        run('git','clone','--filter=blob:none','--no-checkout','--depth=1','--branch','main','https://github.com/'+repo+'.git',str(d))
        run('git','sparse-checkout','init','--no-cone',cwd=d)
        run('git','sparse-checkout','set','--no-cone','/index.html','/capture-library/',cwd=d)
        run('git','checkout','main',cwd=d)
        library=d/'capture-library';library.mkdir(exist_ok=True)
        book=library/slug(manifest['id']);book.mkdir(exist_ok=True)
        (book/'index.json').write_text(json.dumps({**manifest,'imageBase':raw,'downloadBase':download},ensure_ascii=False,indent=2),encoding='utf-8')
        local=(out/'index.html').read_text(encoding='utf-8')
        names=[manifest['fullPdf']]+[c['file'] for c in manifest['chapters']]
        for name in names:local=local.replace('href="'+name+'"','href="'+download+name+'"')
        data=json.dumps([raw+p['file'] for p in manifest['pages']]).replace('<','\u003c')
        chapter_buttons=''.join(f'<button onclick="go({manifest["pageOffset"]+c["start"]-1})">{html.escape(c["title"])}</button> ' for c in manifest['chapters'])
        local+=f"""<h2>Read online</h2><p>{chapter_buttons}</p><p><button onclick="go(i-1)">Previous</button> <input id="p" type="number" min="1" max="{len(manifest['pages'])}" value="1" style="width:5em" aria-label="Capture number" onchange="go(Number(this.value)-1)"> <button onclick="go(i+1)">Next</button></p><img id="page" alt="Captured page" style="width:100%;height:auto"><script>const urls={data};let i=0;function go(n){{i=Math.max(0,Math.min(urls.length-1,n));document.getElementById('p').value=i+1;document.getElementById('page').src=urls[i]}}document.addEventListener('keydown',e=>{{if(e.target.tagName==='INPUT')return;if(e.key==='ArrowRight')go(i+1);if(e.key==='ArrowLeft')go(i-1)}});go(0)</script>"""
        (book/'index.html').write_text(local,encoding='utf-8')
        entries=[]
        for f in sorted(library.glob('*/index.json')):
            m=json.loads(f.read_text(encoding='utf-8'));entries.append(f'<li><a href="{f.parent.name}/index.html">{html.escape(m["title"])}</a></li>')
        (library/'index.html').write_text('<!doctype html><meta charset="utf-8"><title>Captured books</title><h1>Captured books</h1><p><a href="../index.html">Maths Gallery</a></p><ul>'+''.join(entries)+'</ul>',encoding='utf-8')
        homepage=d/'index.html'
        if homepage.exists():
            h=homepage.read_text(encoding='utf-8')
            if 'href="capture-library/index.html"' not in h:
                marker='<p><a href="capture-library/index.html">Captured books and PDF downloads</a></p>'
                if '</main>' not in h:raise ValueError('Gallery homepage layout changed; add capture-library link manually')
                homepage.write_text(h.replace('</main>',marker+'\n</main>',1),encoding='utf-8')
        run('git','add','index.html','capture-library',cwd=d)
        run('git','commit','-m','Link captured book '+manifest['title'],cwd=d)
        run('git','push','origin','main',cwd=d)
    print('Images:',f'https://github.com/{repo}/tree/{branch}')
    print('PDFs:',f'https://github.com/{repo}/releases/tag/{tag}')
    print('Gallery reader:',f'https://{repo.split("/")[0]}.github.io/{repo.split("/")[1]}/capture-library/{slug(manifest["id"])}/index.html')

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--source',required=True,type=Path);p.add_argument('--out',required=True,type=Path)
    p.add_argument('--title',required=True);p.add_argument('--id',required=True);p.add_argument('--toc',type=Path)
    p.add_argument('--notice',default='');p.add_argument('--no-zip',action='store_true');p.add_argument('--publish-repo')
    a=p.parse_args()
    m=build(a.source,a.out,a.title,a.id,a.toc,a.notice,not a.no_zip)
    if a.publish_repo:publish(a.source,a.out,m,a.publish_repo)
if __name__=='__main__':main()
