'use strict';
(async()=>{
const $=id=>document.getElementById(id);
const id=new URLSearchParams(location.search).get('book');
if(!id||!/^[a-z0-9-]+$/.test(id))throw Error('Invalid book');
const get=async path=>{const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error('Book data unavailable');return r.json()};
const m=await get(id+'/index.json');const n=m.pages.length;
const title=({'ttty':'Text & Tests for Transition Year','effectivemaths-1':'Effective Maths 1','effectivemaths2':'Effective Maths 2','tt3':'Text & Tests 3'})[id]||m.title;
document.title=$('title').textContent=title;
const same=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
let nav=await get(id+'/navigation.json').catch(()=>null);
if(nav?.imageBase!==m.imageBase)nav=null;
if(!nav&&m.navigation)nav={...m.navigation,imageBase:m.imageBase};
const contents=(nav?.contents||[]).filter(p=>same(p,1,n));
const offset=Number.isInteger(nav?.pageOffset)?nav.pageOffset:(m.chapters?.length?m.pageOffset:null);
const valid=c=>same(c.target,1,n)&&contents.includes(c.contentsPage)&&Array.isArray(c.rect)&&c.rect.length===4&&c.rect.every(v=>Number.isFinite(v)&&v>=0&&v<=1);
const mapped=(nav?.chapters||[]).filter(valid).sort((a,b)=>a.target-b.target);
const entries=(nav?.entries||mapped).filter(valid);
const chapters=mapped.length?mapped:(m.chapters||[]).map(c=>({...c,target:c.start+m.pageOffset})).filter(c=>same(c.target,1,n));
let current=1,lastReading=0;
function addspot(rect,label,action,isToc=false){const e=document.createElement('button');e.type='button';e.className='spot'+(isToc?' toc':'');e.style.left=rect[0]*100+'%';e.style.top=rect[1]*100+'%';e.style.width=rect[2]*100+'%';e.style.height=rect[3]*100+'%';e.title=label;e.setAttribute('aria-label',label);e.onclick=action;$('spots').append(e)}
function relevant(p){return [...mapped].reverse().find(c=>c.target<=p)?.contentsPage||contents[0]}
function toContents(){if(!contents.length)return;if(!contents.includes(current))lastReading=current;go(relevant(current))}
function returnOrContents(){if(contents.includes(current)&&lastReading)go(lastReading);else toContents()}
function label(p){
  const front=nav?.frontMatter?.[p];
  if(front) return 'Page '+front.number;
  return offset!==null&&p>offset?'Page '+(p-offset):'Capture '+p;
}
function addPageReturn(p){
  if(!contents.length||offset===null||contents.includes(p))return;
  const front=nav?.frontMatter?.[p];
  if(p<=offset&&!front)return;
  if(nav?.footerCorners){
    const right=front ? front.side==='right' : (p-offset)%2===1;
    addspot([right ? .88 : 0,.90,.12,.10],'Return to contents',toContents);
  }else if(nav?.footerZone){
    addspot([0,.92,1,.08],'Return to contents',toContents);
  }
}
function go(p,hash=true){if(!same(p,1,n))return;current=p;const isContents=contents.includes(p);const ci=contents.indexOf(p);
$('page').src=new URL(m.pages[p-1].file,m.imageBase).href;$('page').alt=title+' — '+label(p);
$('number').textContent=isContents?'Contents '+(ci+1)+'/'+contents.length:label(p);$('number').disabled=!contents.length;$('number').title=isContents&&lastReading?'Back to reading page':'Return to relevant contents page';
$('jump').value=offset===null?p:(p>offset?p-offset:'');$('jump').title=offset!==null?'Enter printed page number':'Enter capture number';$('jump').max=n-(offset||0);
$('prev').disabled=p===1;$('next').disabled=p===n;$('contents').disabled=!contents.length;$('tocPrev').hidden=!isContents||ci===0;$('tocNext').hidden=!isContents||ci===contents.length-1;$('back').hidden=!isContents||!lastReading;
$('chapters').value='';$('spots').replaceChildren();
for(const c of entries.filter(c=>c.contentsPage===p))addspot(c.rect,'Jump to '+c.title+' — page '+c.start,()=>{lastReading=0;go(c.target)},true);
addPageReturn(p);
$('status').textContent=isContents?'Click any contents entry to open its page. Click the printed page number to return here.':contents.length?'':chapters.length?'Use the chapter menu. Original contents mapping is not yet available.':'Original contents mapping pending; use the arrows or page field.';
$('status').hidden=!$('status').textContent;
if(hash){history.replaceState(null,'','#page='+p);$('view').scrollTop=0;$('view').scrollLeft=0;}
}
for(const c of chapters){const opt=document.createElement('option');opt.value=c.target;opt.textContent=c.title;$('chapters').append(opt)}
$('chapters').hidden=!chapters.length;$('chapters').onchange=()=>{const p=Number($('chapters').value);if(p)go(p)};
$('prev').onclick=()=>go(current-1);$('next').onclick=()=>go(current+1);$('number').onclick=returnOrContents;$('contents').onclick=toContents;$('back').onclick=()=>go(lastReading);
$('tocPrev').onclick=()=>go(contents[contents.indexOf(current)-1]);$('tocNext').onclick=()=>go(contents[contents.indexOf(current)+1]);
$('jump').onchange=()=>{
  const number=Number($('jump').value);
  if(same(number,1,n-(offset||0)))go(number+(offset||0));
};
// Fit and zoom alter only display dimensions, never the active capture.
let fit='height',magnification=1,gesture=null;
try{const saved=JSON.parse(sessionStorage.getItem('gallery-reader-size')||'null');if(saved&&['width','height'].includes(saved.fit)){fit=saved.fit;magnification=Math.min(4,Math.max(.5,Number(saved.zoom)||1));}}catch{}
function sizePage(){
  const view=$('view'),image=$('page'),sheet=$('sheet');
  if(!image.naturalWidth||!image.naturalHeight)return;
  const availW=Math.max(1,view.clientWidth-16),availH=Math.max(1,view.clientHeight-16);
  const base=fit==='width'?availW:Math.min(availW,availH*image.naturalWidth/image.naturalHeight);
  sheet.style.width=Math.max(1,Math.floor(base*magnification))+'px';
  $('fit-width').setAttribute('aria-pressed',String(fit==='width'));
  $('fit-height').setAttribute('aria-pressed',String(fit==='height'));
  $('zoom-reset').textContent=Math.round(magnification*100)+'%';
  $('zoom-out').disabled=magnification<=.5;
  $('zoom-in').disabled=magnification>=4;
}
function setSize(nextFit,nextZoom){
  fit=nextFit;magnification=Math.round(Math.min(4,Math.max(.5,nextZoom))*100)/100;
  gesture=null;
  try{sessionStorage.setItem('gallery-reader-size',JSON.stringify({fit,zoom:magnification}))}catch{}
  sizePage();
}
$('fit-width').onclick=()=>setSize('width',1);
$('fit-height').onclick=()=>setSize('height',1);
$('zoom-out').onclick=()=>setSize(fit,magnification/1.2);
$('zoom-in').onclick=()=>setSize(fit,magnification*1.2);
$('zoom-reset').onclick=()=>setSize(fit,1);
$('page').addEventListener('load',sizePage);
// Full screen is a view-only change: the current page and hotspots stay intact.
const fullButton=$('fullscreen');
let fullFallback=false;
const nativeFull=()=>Boolean(document.fullscreenElement||document.webkitFullscreenElement);
function updateFullLayout(){
  const active=nativeFull()||fullFallback;
  document.body.classList.toggle('reader-fullscreen',active);
  fullButton.textContent=active?'⛶ Exit full screen':'⛶ Full screen';
  fullButton.setAttribute('aria-pressed',String(active));
  fullButton.title=active?'Exit full screen (F or Esc)':'Enter full screen (F)';
  const header=document.querySelector('header');
  const status=$('status');
  const available=Math.max(80,window.innerHeight-header.getBoundingClientRect().height-(status.hidden?0:status.getBoundingClientRect().height));
  document.body.style.setProperty('--reader-available',available+'px');
  gesture=null;sizePage();
}
async function toggleFull(){
  if(nativeFull()){
    try{if(document.exitFullscreen)await document.exitFullscreen();else if(document.webkitExitFullscreen)document.webkitExitFullscreen()}catch(e){console.warn('Could not exit full screen',e)}
  }else if(fullFallback){fullFallback=false}
  else{
    const root=document.documentElement;
    try{
      if(root.requestFullscreen)await root.requestFullscreen();
      else if(root.webkitRequestFullscreen)await root.webkitRequestFullscreen();
      else fullFallback=true;
    }catch(e){fullFallback=true}
  }
  updateFullLayout();
}
fullButton.onclick=toggleFull;
document.addEventListener('fullscreenchange',updateFullLayout);
document.addEventListener('webkitfullscreenchange',updateFullLayout);
window.addEventListener('resize',updateFullLayout);
if(typeof ResizeObserver!=='undefined'){
  const observer=new ResizeObserver(updateFullLayout);
  observer.observe(document.querySelector('header'));observer.observe($('status'));
}
updateFullLayout();
window.addEventListener('orientationchange',()=>{gesture=null;updateFullLayout()});
if(window.visualViewport)window.visualViewport.addEventListener('resize',()=>{gesture=null;updateFullLayout()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&fullFallback){fullFallback=false;updateFullLayout();return}if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||e.ctrlKey||e.altKey||e.metaKey)return;if(e.key.toLowerCase()==='f'&&!e.repeat){e.preventDefault();toggleFull();return}if(e.key==='+'||e.key==='='){e.preventDefault();setSize(fit,magnification*1.2);return}if(e.key==='-'){e.preventDefault();setSize(fit,magnification/1.2);return}if(e.key==='ArrowRight'){e.preventDefault();go(current+1)}if(e.key==='ArrowLeft'){e.preventDefault();go(current-1)}});
$('sheet').addEventListener('touchstart',e=>{
  gesture=null;
  if(e.touches.length!==1||e.target.closest?.('button')||$('view').scrollWidth>$('view').clientWidth+2)return;
  const t=e.touches[0];gesture={x:t.clientX,y:t.clientY,w:window.innerWidth,h:window.innerHeight,page:current};
},{passive:true});
$('sheet').addEventListener('touchcancel',()=>{gesture=null},{passive:true});
$('sheet').addEventListener('touchend',e=>{
  const g=gesture;gesture=null;
  if(!g||e.touches.length||e.changedTouches.length!==1||g.page!==current||g.w!==window.innerWidth||g.h!==window.innerHeight)return;
  const t=e.changedTouches[0],dx=t.clientX-g.x,dy=t.clientY-g.y;
  if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.7)go(current+(dx<0?1:-1));
},{passive:true});
$('page').onerror=()=>{$('status').hidden=false;$('status').textContent='Page could not load. Use the arrows to try another page.'};
function pdf(name,label){if(!name||!/^[a-zA-Z0-9._-]+$/.test(name)||!m.downloadBase)return;const a=document.createElement('a');a.href=new URL(name,m.downloadBase);a.textContent=label;const li=document.createElement('li');li.append(a);$('pdflist').append(li);$('downloads').hidden=false;return a.href}
const full=pdf(m.fullPdf,'Full book PDF');if(full){$('pdf').href=full;$('pdf').hidden=false}for(const c of m.chapters||[])pdf(c.file,c.title);
let initial=Number(new URLSearchParams(location.hash.slice(1)).get('page'));go(same(initial,1,n)?initial:1,false);
})().catch(err=>{document.getElementById('status').textContent=err.message;console.error(err)});
