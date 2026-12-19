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
const contents=(nav?.contents||m.contents||[]).filter(p=>same(p,1,n));
const offset=Number.isInteger(nav?.pageOffset)?nav.pageOffset:(Number.isInteger(m.pageOffset)&&(m.legacy||m.chapters?.length)?m.pageOffset:null);
const valid=c=>same(c.target,1,n)&&contents.includes(c.contentsPage)&&Array.isArray(c.rect)&&c.rect.length===4&&c.rect.every(v=>Number.isFinite(v)&&v>=0&&v<=1);
const mapped=(nav?.chapters||[]).filter(valid).sort((a,b)=>a.target-b.target);
const entries=(nav?.entries||mapped).filter(valid);
const chapters=mapped.length?mapped:(m.legacyToc||m.chapters||[]).map(c=>({...c,target:c.target??c.start+m.pageOffset})).filter(c=>same(c.target,1,n));
let current=1,lastReading=0;
function addspot(rect,label,action,isToc=false){const e=document.createElement('button');e.type='button';e.className='spot'+(isToc?' toc':'');e.style.left=rect[0]*100+'%';e.style.top=rect[1]*100+'%';e.style.width=rect[2]*100+'%';e.style.height=rect[3]*100+'%';e.title=label;e.setAttribute('aria-label',label);e.onclick=action;$('spots').append(e)}
function relevant(p){return [...mapped].reverse().find(c=>c.target<=p)?.contentsPage||contents[0]}
function toContents(){if(!contents.length){if(chapters.length){$('chapters').focus();try{$('chapters').showPicker?.()}catch{}}return;}if(!contents.includes(current))lastReading=current;go(relevant(current))}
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
  }else if(nav?.footerZone||m.footerZone){
    addspot([0,.92,1,.08],'Return to contents',toContents);
  }
}
function go(p,hash=true){if(!same(p,1,n))return;if(activeStroke){activeStroke=null;saveInk()}current=p;loadInk(p);const isContents=contents.includes(p);const ci=contents.indexOf(p);
$('page').src=new URL(m.pages[p-1].file,m.imageBase).href;$('page').alt=title+' — '+label(p);
$('number').textContent=isContents?'Contents '+(ci+1)+'/'+contents.length:label(p);$('number').disabled=!contents.length&&!chapters.length;$('number').title=isContents&&lastReading?'Back to reading page':'Return to relevant contents page';
$('jump').value=offset===null?p:(p>offset?p-offset:'');$('jump').title=offset!==null?'Enter printed page number':'Enter capture number';$('jump').max=n-(offset||0);
$('prev').disabled=p===1;$('next').disabled=p===n;$('contents').disabled=!contents.length&&!chapters.length;$('tocPrev').hidden=!isContents||ci===0;$('tocNext').hidden=!isContents||ci===contents.length-1;$('back').hidden=!isContents||!lastReading;
$('chapters').value='';$('spots').replaceChildren();
for(const c of entries.filter(c=>c.contentsPage===p))addspot(c.rect,'Jump to '+c.title+' — page '+c.start,()=>{lastReading=0;go(c.target)},true);
addPageReturn(p);
$('status').textContent=isContents?(entries.some(c=>c.contentsPage===p)?'Click any contents entry to open its page. Click the printed page number to return here.':'Use the chapter and section menu to jump to a topic.'):contents.length?'':chapters.length?'Use the chapter menu. Original contents mapping is not yet available.':'Original contents mapping pending; use the arrows or page field.';
$('status').hidden=!$('status').textContent;
if(hash){history.replaceState(null,'','#page='+p);$('view').scrollTop=0;$('view').scrollLeft=0;}
}
for(const c of chapters){const opt=document.createElement('option');opt.value=c.target;opt.textContent=c.title;$('chapters').append(opt);for(const section of c.sections||[]){if(!same(section.target,1,n))continue;const sub=document.createElement('option');sub.value=section.target;sub.textContent='  '+section.title;$('chapters').append(sub)}}
$('chapters').hidden=!chapters.length;$('chapters').onchange=()=>{const p=Number($('chapters').value);if(p)go(p)};
$('prev').onclick=()=>go(current-1);$('next').onclick=()=>go(current+1);$('number').onclick=returnOrContents;$('contents').onclick=toContents;$('back').onclick=()=>go(lastReading);
$('tocPrev').onclick=()=>go(contents[contents.indexOf(current)-1]);$('tocNext').onclick=()=>go(contents[contents.indexOf(current)+1]);
$('jump').onchange=()=>{
  const number=Number($('jump').value);
  if(same(number,1,n-(offset||0)))go(number+(offset||0));
};
// Fit and zoom alter only display dimensions, never the active capture.
let fit='height',magnification=1,gesture=null;
// Ink is stored as normalized vector strokes; page images are never edited.
let penOn=false,rulerOn=false,rulerPos=.35,layout='none',activeStroke=null,ink={page:[],work:[]},strokeClock=0;
const bounded=(v,a,b)=>Math.max(a,Math.min(b,v));
const canvases={page:$('page-ink'),work:$('work-ink')};
const inkKey=p=>'gallery-ink-v1:'+id+':'+m.imageBase+':'+m.pages[p-1].file;
function toolMessage(t){$('tool-message').textContent=t;}
function loadInk(p){
  activeStroke=null;ink={page:[],work:[]};strokeClock=0;
  try{const saved=JSON.parse(localStorage.getItem(inkKey(p))||'null');if(saved){for(const k of ['page','work'])if(Array.isArray(saved[k]))ink[k]=saved[k].filter(s=>Array.isArray(s.points)&&s.points.length&&typeof s.color==='string');strokeClock=Math.max(0,...ink.page.map(s=>s.order||0),...ink.work.map(s=>s.order||0));}}catch{}
  redrawInk();
}
function saveInk(){try{localStorage.setItem(inkKey(current),JSON.stringify(ink));toolMessage('Saved on this device')}catch{toolMessage('Storage unavailable; ink is not saved')}}
function renderSurface(kind){
 const canvas=canvases[kind],rect=canvas.getBoundingClientRect();
 if(!rect.width||!rect.height)return;
 const scale=Math.min(window.devicePixelRatio||1,4096/Math.max(rect.width,rect.height),Math.sqrt(10000000/(rect.width*rect.height)));
 const w=Math.max(1,Math.round(rect.width*scale)),h=Math.max(1,Math.round(rect.height*scale));
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 const ctx=canvas.getContext('2d');if(!ctx)return;
 ctx.clearRect(0,0,w,h);ctx.lineCap='round';ctx.lineJoin='round';
 for(const s of ink[kind]){
  ctx.strokeStyle=s.color;ctx.fillStyle=s.color;ctx.lineWidth=Math.max(1,s.width*w);
  const a=s.points[0];ctx.beginPath();
  if(s.points.length===1){ctx.arc(a[0]*w,a[1]*h,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();continue;}
  ctx.moveTo(a[0]*w,a[1]*h);for(const q of s.points.slice(1))ctx.lineTo(q[0]*w,q[1]*h);ctx.stroke();
 }
}
function redrawInk(){renderSurface('page');renderSurface('work');}
function setPen(on){penOn=!!on;document.body.classList.toggle('pen-on',penOn);$('pen').setAttribute('aria-pressed',String(penOn));gesture=null;}
function point(e,c){const r=c.getBoundingClientRect();return [bounded((e.clientX-r.left)/r.width,0,1),bounded((e.clientY-r.top)/r.height,0,1)];}
for(const [kind,c] of Object.entries(canvases)){
 c.addEventListener('pointerdown',e=>{
  if(!penOn||!e.isPrimary||e.button!==0)return;e.preventDefault();gesture=null;
  const stroke={color:$('ink-color').value,width:.003,points:[point(e,c)],order:++strokeClock};
  ink[kind].push(stroke);activeStroke={kind,stroke,pointer:e.pointerId,page:current};c.setPointerCapture(e.pointerId);renderSurface(kind);
 });
 c.addEventListener('pointermove',e=>{
  if(!activeStroke||activeStroke.pointer!==e.pointerId||activeStroke.kind!==kind||activeStroke.page!==current)return;
  e.preventDefault();const events=e.getCoalescedEvents?.()||[e];for(const q of events)activeStroke.stroke.points.push(point(q,c));renderSurface(kind);
 });
 const finish=e=>{if(activeStroke?.pointer===e.pointerId&&activeStroke.kind===kind){activeStroke=null;saveInk();}};
 c.addEventListener('pointerup',finish);c.addEventListener('pointercancel',finish);c.addEventListener('lostpointercapture',finish);
}
$('pen').onclick=()=>setPen(!penOn);
$('undo').onclick=()=>{const a=ink.page.at(-1),b=ink.work.at(-1);if(!a&&!b)return;ink[!b||(a&&a.order>b.order)?'page':'work'].pop();redrawInk();saveInk();};
$('clear').onclick=()=>{if(!ink.page.length&&!ink.work.length)return;if(!window.confirm('Clear all pen markings and working for this page?'))return;ink={page:[],work:[]};redrawInk();saveInk();};
function setLayout(v){
 layout=['none','right','below'].includes(v)?v:'none';
 $('spread').dataset.layout=layout;$('workspace').hidden=layout==='none';$('work-layout').value=layout;
 try{sessionStorage.setItem('gallery-work-layout',layout)}catch{}
 if(layout!=='none')setPen(true);sizePage();
}
$('work-layout').onchange=()=>setLayout($('work-layout').value);
try{const saved=sessionStorage.getItem('gallery-work-layout');if(['right','below'].includes(saved)){layout=saved;$('spread').dataset.layout=layout;$('workspace').hidden=false;$('work-layout').value=layout}}catch{}
function positionRuler(){
 const r=$('ruler'),h=$('sheet').clientHeight;r.style.top=Math.round(bounded(rulerPos*h,0,Math.max(0,h-r.offsetHeight)))+'px';r.setAttribute('aria-valuenow',String(Math.round(rulerPos*100)));
}
function setRuler(on){rulerOn=!!on;$('ruler').hidden=!rulerOn;$('ruler-toggle').setAttribute('aria-pressed',String(rulerOn));positionRuler();}
$('ruler-toggle').onclick=()=>setRuler(!rulerOn);
let rulerDrag=null;
$('ruler').addEventListener('pointerdown',e=>{if(!e.isPrimary)return;e.preventDefault();gesture=null;rulerDrag={id:e.pointerId,y:e.clientY,start:rulerPos};$('ruler').setPointerCapture(e.pointerId);});
$('ruler').addEventListener('pointermove',e=>{if(rulerDrag?.id!==e.pointerId)return;rulerPos=bounded(rulerDrag.start+(e.clientY-rulerDrag.y)/Math.max(1,$('sheet').clientHeight),0,1);positionRuler();});
for(const evt of ['pointerup','pointercancel','lostpointercapture'])$('ruler').addEventListener(evt,()=>{rulerDrag=null;});
$('ruler').addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();rulerPos=bounded(rulerPos+(e.key==='ArrowUp'?-.025:.025),0,1);positionRuler();}});

try{const saved=JSON.parse(sessionStorage.getItem('gallery-reader-size')||'null');if(saved&&['width','height'].includes(saved.fit)){fit=saved.fit;magnification=Math.min(4,Math.max(.5,Number(saved.zoom)||1));}}catch{}
function sizePage(){
  const view=$('view'),image=$('page'),sheet=$('sheet');
  if(!image.naturalWidth||!image.naturalHeight)return;
  const availW=Math.max(1,view.clientWidth-16),availH=Math.max(1,view.clientHeight-16);
  const usableW=layout==='right'?Math.max(1,(availW-12)/2):availW;
  const base=fit==='width'?usableW:Math.min(usableW,availH*image.naturalWidth/image.naturalHeight);
  const width=Math.max(1,Math.floor(base*magnification));sheet.style.width=width+'px';
  $('workspace').style.width=width+'px';$('workspace').style.height=Math.round(width*image.naturalHeight/image.naturalWidth)+'px';
  redrawInk();positionRuler();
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

const nativeFull=()=>Boolean(document.fullscreenElement||document.webkitFullscreenElement);
function updateFullLayout(){
  const active=nativeFull();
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
  }else{
    const root=document.documentElement;
    try{
      if(root.requestFullscreen)await root.requestFullscreen();
      else if(root.webkitRequestFullscreen)await root.webkitRequestFullscreen();
      else toolMessage('Real full screen is unavailable in this browser.');
    }catch(e){toolMessage('Browser denied full screen. Try the button again.');}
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
document.addEventListener('keydown',e=>{if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||e.ctrlKey||e.altKey||e.metaKey)return;if(e.key.toLowerCase()==='p'&&!e.repeat){setPen(!penOn);return}if(e.key.toLowerCase()==='r'&&!e.repeat){setRuler(!rulerOn);return}if(e.key.toLowerCase()==='f'&&!e.repeat){e.preventDefault();toggleFull();return}if(e.key==='+'||e.key==='='){e.preventDefault();setSize(fit,magnification*1.2);return}if(e.key==='-'){e.preventDefault();setSize(fit,magnification/1.2);return}if(e.key==='ArrowRight'){e.preventDefault();go(current+1)}if(e.key==='ArrowLeft'){e.preventDefault();go(current-1)}});
$('sheet').addEventListener('touchstart',e=>{
  gesture=null;
  if(penOn||e.touches.length!==1||e.target.closest?.('button,#ruler')||$('view').scrollWidth>$('view').clientWidth+2)return;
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
if(m.classicUrl){const a=document.createElement('a');a.textContent='Previous viewer / specialist tools';a.href=m.classicUrl;const li=document.createElement('li');li.append(a);$('pdflist').append(li);$('downloads').hidden=false;}
if(m.downloadsPage){const a=$('pdf');a.href=m.downloadsPage;a.textContent='PDF downloads';a.hidden=false;}
const full=pdf(m.fullPdf,'Full book PDF');if(full){$('pdf').href=full;$('pdf').hidden=false}for(const c of m.chapters||[])pdf(c.file,c.title);
let initial=Number(new URLSearchParams(location.hash.slice(1)).get('page'));go(same(initial,1,n)?initial:1,false);
})().catch(err=>{document.getElementById('status').textContent=err.message;console.error(err)});
