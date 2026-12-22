'use strict';
(async()=>{
const $=id=>document.getElementById(id);
const requested=new URLSearchParams(location.search).get('book');
if(requested==='activescience'){location.replace('../index.html');return;}
const id=['physicsbook','thephysicsbook'].includes(requested)?'the-physics-book':requested;
if(id!==requested)history.replaceState(null,'','?book='+id+location.hash);
if(!id||!/^[a-z0-9-]+$/.test(id))throw Error('Invalid book');
const get=async path=>{const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error('Book data unavailable');return r.json()};
const m=await get(id+'/index.json');const n=m.pages.length;
const title=({'tt1':'Text & Tests 1','ttty':'Text & Tests for Transition Year','effectivemaths-1':'Effective Maths 1','effectivemaths2':'Effective Maths 2','tt3':'Text & Tests 3','ttol2':'Text & Tests 2 – Ordinary Level','tthl2':'Text & Tests 2 – Higher Level'})[id]||m.title;
document.title=$('title').textContent=title;
const same=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
let nav=await get(id+'/navigation.json').catch(()=>null);
if(nav?.imageBase!==m.imageBase)nav=null;
if(!nav&&m.navigation)nav={...m.navigation,imageBase:m.imageBase};
const contents=(nav?.contents||m.contents||[]).filter(p=>same(p,1,n));
const offset=nav?.useCaptureNumbers?null:Number.isInteger(nav?.pageOffset)?nav.pageOffset:(Number.isInteger(m.pageOffset)&&(m.legacy||m.chapters?.length)?m.pageOffset:null);
// Some captures skip a range of printed pages. Use the same correspondence
// for the number field, labels, links and left/right page-number position.
const lastPage=same(nav?.lastNumberedCapture,1,n)?nav.lastNumberedCapture:n;
const spans=(nav?.pageOffsets||[]).filter(s=>same(s.from,1,n)&&Number.isInteger(s.offset)).sort((a,b)=>b.from-a.from);
const printed=p=>p-(spans.find(s=>p>=s.from)?.offset??offset??0);
const pageIndex=new Map();
for(let p=1;p<=lastPage;p++)if(printed(p)>0&&!nav?.frontMatter?.[p])pageIndex.set(printed(p),p);
const valid=c=>same(c.target,1,n)&&contents.includes(c.contentsPage)&&Array.isArray(c.rect)&&c.rect.length===4&&c.rect.every(v=>Number.isFinite(v)&&v>=0&&v<=1);
const mapped=(nav?.chapters||[]).filter(valid).sort((a,b)=>a.target-b.target);
const entries=(nav?.entries||mapped).filter(valid);
const menu=(nav?.menu||[]).filter(c=>same(c.target,1,n));
const chapters=menu.length?menu:mapped.length?mapped:(m.legacyToc||m.chapters||[]).map(c=>({...c,target:c.target??pageIndex.get(c.start)})).filter(c=>same(c.target,1,n));
let current=1,lastReading=0,returnContents=0,returnAssociation=0,answerReturn=null;
const answerChapters=mapped.length?mapped:chapters;
const answerStart=answerChapters.find(c=>/^answers(?:\s|$)/i.test(c.title))?.target||0;
const answerEnd=answerStart?Math.min(lastPage,(answerChapters.find(c=>c.target>answerStart)?.target||n+1)-1):0;
const unavailable=p=>same(nav?.missingAnswersFrom,1,answerStart-1)&&p>=nav.missingAnswersFrom&&p<answerStart;
const inAnswers=p=>Boolean(answerStart&&p>=answerStart&&p<=answerEnd);
const answerLinks=(nav?.answers||[]).filter?.(a=>same(a.from,1,n)&&same(a.target,answerStart,answerEnd))||[];
const pairSpotValid=s=>same(s?.page,1,n)&&Array.isArray(s.rect)&&s.rect.length===4&&s.rect.every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&s.rect[2]>0&&s.rect[3]>0&&s.rect[0]+s.rect[2]<=1&&s.rect[1]+s.rect[3]<=1;
const questionPairs=(nav?.questionPairs||[]).filter(pair=>typeof pair.id==='string'&&/^[a-z0-9-]+$/.test(pair.id)&&typeof pair.label==='string'&&pairSpotValid(pair.question)&&pairSpotValid(pair.answer));
// An exercise may repeat its heading on several question pages, but has
// just one answer heading. Remember which occurrence opened the answer.
const questionAt=(pair,p)=>pair.question.page===p?pair.question:
  pair.continuations?.find(item=>pairSpotValid(item)&&item.page===p);
function followQuestionPair(pair, side){
  if(side==='question'){
    answerReturn={page:current,contents:returnContents,section:chosenSection,pair:pair.id};
    go(pair.answer.page,true,returnContents,pair.id,'answer');
    return;
  }
  const back=answerReturn?.pair===pair.id?answerReturn:null;
  answerReturn=null;
  chosenSection=back?.section??null;
  const page=back?.page??pair.question.page;
  go(page,true,back?.contents??relevant(page),pair.id,'question');
}
const answerFor=p=>[...answerLinks].sort((a,b)=>b.from-a.from).find(a=>a.from<=p&&(!a.to||p<=a.to));
function answerJump(){
  if(!answerStart||unavailable(current))return;
  if(inAnswers(current)){
    if(!answerReturn)return;
    const back=answerReturn;
    answerReturn=null;
    chosenSection=back.section??null;
    go(back.page,true,back.contents,back.pair,back.pair?'question':null);
    return;
  }
  const link=answerFor(current);
  const matches=questionPairs.filter(pair=>questionAt(pair,current));
  if(matches.length===1&&matches[0].answer.page===link?.target){
    followQuestionPair(matches[0],'question');
    return;
  }
  answerReturn={page:current,contents:returnContents,section:chosenSection};
  go(link?.target||answerStart);
}
function addspot(rect,label,action,isToc=false){const e=document.createElement('button');e.type='button';e.className='spot'+(isToc?' toc':'');e.style.left=rect[0]*100+'%';e.style.top=rect[1]*100+'%';e.style.width=rect[2]*100+'%';e.style.height=rect[3]*100+'%';e.title=label;e.setAttribute('aria-label',label);e.onclick=action;$('spots').append(e);return e}
const returnEntries=nav?.returnByEntry?[...entries].sort((a,b)=>a.target-b.target||a.contentsPage-b.contentsPage):mapped;
function relevant(p){return [...returnEntries].reverse().find(c=>c.target<=p)?.contentsPage||contents[0]}
// In solutions books without a scanned contents sheet, offer the same
// Contents action on every device, including ones without select.showPicker.
const directory=$('directory');
function openDirectory(){
  const list=$('topics');
  list.replaceChildren();
  $('directory-note').textContent='';
  $('directory-title').textContent='Contents';
  let selected;
  for(const set of chapterPicker.querySelectorAll('optgroup')){
    const heading=document.createElement('h3');
    heading.className='directory-heading';
    heading.textContent=set.label;
    list.append(heading);
    for(const option of set.querySelectorAll('option')){
      const button=document.createElement('button');
      button.type='button';
      button.className='heading';
      button.textContent=option.textContent;
      if(option.value===chapterPicker.value){selected=button;button.setAttribute('aria-current','location');}
      button.onclick=()=>{
        directory.close();
        chapterPicker.value=option.value;
        chapterPicker.onchange();
      };
      list.append(button);
    }
  }
  directory.showModal();
  list.scrollTop=0;
  if(selected)selected.scrollIntoView({block:'nearest'});
}
$('close-directory').onclick=()=>directory.close();
function toContents(){
  if(!contents.length){if(chapters.length)openDirectory();return;}
  if(nestedReturn){leaveList();return;}
  if(contents.includes(current))return;
  lastReading=current;go(returnContents||relevant(current));
}
function returnOrContents(){if(nestedReturn)leaveList();else if(contents.includes(current)&&lastReading)go(lastReading);else toContents()}
function label(p){
  const front=nav?.frontMatter?.[p];
  if(front) return 'Page '+front.number;
  return offset!==null&&p<=lastPage&&printed(p)>0?'Page '+printed(p):'Capture '+p;
}
function addPageReturn(p){
  if((!contents.length&&!menu.length)||offset===null||p>lastPage)return;
  const front=nav?.frontMatter?.[p];
  if(printed(p)<=0&&!front)return;
  const right=front?front.side==='right':printed(p)%2===1;
  const rect=nav?.footerRects?.[right?'odd':'even'];
  // No whole-width footer: only the printed page number is a return link.
  const nested=contents.includes(p)&&contents.includes(nestedReturn);
  if(contents.includes(p)&&!nested)return;
  if(Array.isArray(rect)&&rect.length===4)addspot(rect,'Return to contents',nested?leaveList:toContents);
}
let nestedReturn=0;
function leaveList(){const p=nestedReturn;nestedReturn=0;go(p);}
function go(p,hash=true,fromContents=null,selectPair=null,selectSide=null){if(!same(p,1,n))return;if(activeStroke){activeStroke=null;saveInk()}current=p;loadInk(p);const isContents=contents.includes(p);const ci=contents.indexOf(p);
nestedReturn=isContents&&contents.includes(fromContents)&&fromContents!==p?fromContents:0;
if(chosenSection?.target!==p)chosenSection=null;
if(!isContents){const assoc=relevant(p);if(contents.includes(fromContents)){returnContents=fromContents;returnAssociation=assoc;}else if(!returnContents||returnAssociation!==assoc){returnContents=assoc||0;returnAssociation=assoc;}}
if(layout==='blank')setLayout('none');
$('page').src=new URL(m.pages[p-1].file,m.imageBase).href;$('page').alt=title+' — '+label(p);
$('number').textContent=isContents?'Contents '+(ci+1)+'/'+contents.length:label(p);$('number').disabled=!contents.length&&!chapters.length;$('number').title=isContents&&(lastReading||nestedReturn)?'Back to previous page':'Return to relevant contents page';
$('jump').value=pageIndex.get(printed(p))===p?printed(p):'';
$('jump').title=offset!==null?'Enter printed page number':'Enter capture number';$('jump').setAttribute('aria-label',$('jump').title);$('jump').max=printed(lastPage);
$('jump').setCustomValidity('');
$('prev').disabled=$('edge-prev').disabled=p===1;$('next').disabled=$('edge-next').disabled=p===n;$('contents').disabled=false;$('tocPrev').hidden=!isContents||ci===0;$('tocNext').hidden=!isContents||ci===contents.length-1;$('back').hidden=!isContents||!(lastReading||nestedReturn);
refreshBookNavigation(p);$('spots').replaceChildren();$('answers').hidden=!answerStart;$('answers').textContent=inAnswers(p)&&answerReturn?'Back to question':!inAnswers(p)&&!answerFor(p)?'Answers section':'Answers';$('answers').disabled=inAnswers(p)&&!answerReturn;$('answers').title=inAnswers(p)?'Return to the exact question page':answerFor(p)?'Answers · '+label(answerFor(p).target)+' (Shift+A)':'Open the answers section; use Back to question to return';
if(unavailable(p)){
  $('answers').textContent='Answers missing';
  $('answers').title='The captured answers end during Exercise 12.2 on printed page 547.';
  $('answers').disabled=true;
}
for(const c of entries.filter(c=>c.contentsPage===p))addspot(c.rect,'Jump to '+c.title+' — page '+c.start,()=>{lastReading=0;go(c.target,true,c.contentsPage)},true);
addPageReturn(p);
let selectedSpot=null;
for(const pair of questionPairs)for(const side of ['question','answer']){
  const item=side==='question'?questionAt(pair,p):pair.answer;
  if(item?.page!==p)continue;
  const action=side==='question'?'Go to answer: ':'Back to question: ';
  const spot=addspot(item.rect,action+pair.label,()=>followQuestionPair(pair,side));
  spot.classList.add('question-spot');
  if(selectPair===pair.id&&(!selectSide||selectSide===side)){
    spot.classList.add('qa-target');
    selectedSpot=spot;
  }
}
$('status').textContent=nav?.pageNotes?.[p]||(
  isContents?'Select a topic to open it. Click its printed page number to come back.':
  contents.length?'':chapters.length?'Use the book menu to find a chapter or exercise.':'Use the arrows or the page field to turn pages.');
$('status').hidden=!$('status').textContent;
if(hash){const fragment=new URLSearchParams({page:String(p)});if(nestedReturn)fragment.set('contents',String(nestedReturn));else if(!isContents&&contents.includes(returnContents))fragment.set('contents',String(returnContents));if(selectedSpot)fragment.set('pair',selectPair);history.replaceState(null,'','#'+fragment);$('page-pane').scrollTop=0;$('page-pane').scrollLeft=0;}
if(selectedSpot){
  const spot=selectedSpot, present=()=>requestAnimationFrame(()=>{
    if(spot.isConnected&&current===p){spot.focus({preventScroll:true});spot.scrollIntoView({block:'center',inline:'nearest'});}
  });
  const image=$('page');
  if(image.complete&&image.naturalWidth)present();
  else image.addEventListener('load',present,{once:true});
}
}
// Build the compact navigator from this edition's own verified page map.
function buildBookNavigation({chapters,entries,contents,answerStart,n,id,printed,lastPage}){
  const extra=/^(?:introduction|preface|foreword|user['’]s guide|acknowledg[e]?ments|student experiments|demonstration experiments|glossary|index|appendix|formulae?(?:\s+and\s+tables)?|answers)(?:\s|:|$)/i;
  const isChapter=c=>typeof c.title==='string'&&c.target!==answerStart&&!extra.test(c.title.trim());
  const ordered=[...chapters].sort((a,b)=>a.target-b.target);
  const primary=ordered.filter(isChapter);
  // Where the book explicitly labels chapters, keep supporting material
  // accessible through More and the PDF picker without numbering it.
  const explicitChapters=primary.some(c=>/^Chapter +[0-9]+/i.test(c.title));
  const folio=c=>c.start??(c.target<=lastPage&&printed(c.target)>0?printed(c.target):'');
  const chapterNum=(c,i)=>{
    const explicit=c.title.match(/^(?:Chapter\s+)?(\d+)(?:\s*[·:–—-]\s*|\.\s+|\s+(?!\d))/i);
    return explicit?Number(explicit[1]):i+1;
  };
  const main=primary.map((c,i)=>{
    const num=chapterNum(c,i),stop=ordered.find(x=>x.target>c.target)?.target??(n+1);
    const listed=(c.sections?.length?c.sections:entries.filter(e=>e.target>=c.target&&e.target<stop&&!ordered.some(head=>head.target===e.target&&head.title===e.title&&head.contentsPage===e.contentsPage)));
    const seen=new Set(),sections=listed.filter(s=>{
      const key=s.target+'|'+s.title;
      if(!Number.isInteger(s.target)||s.target<1||s.target>n||!s.title||seen.has(key))return false;
      seen.add(key);return true;
    }).sort((a,b)=>a.target-b.target).map(s=>({...s,folio:folio(s)}));
    const label=(/^(?:Chapter\s+)?\d+(?:\s*[·:–—-]\s*|\.\s+|\s+(?!\d))/i.test(c.title)?c.title:num+' · '+c.title);
    const supplement=explicitChapters&&!/^Chapter +[0-9]+/i.test(c.title);
    return {...c,num,stop,label:supplement?c.title:label,supplement,folio:folio(c),sections};
  });
  const scans=contents.map((target,i)=>{
    const nums=main.filter(c=>!c.supplement&&c.contentsPage===target).map(c=>c.num);
    const endsInAnswers=answerStart&&ordered.some(c=>c.target===answerStart&&c.contentsPage===target);
    const first=nums[0],last=nums.at(-1);
    const range=first!=null?(endsInAnswers?first+'–Answers':first===last?String(first):first+'–'+last):endsInAnswers?'Answers':'page '+(i+1);
    return {target,label:contents.length===1?'Contents':'Contents '+range};
  });
  return {main,scans};
}
const bookNavigation=buildBookNavigation({chapters:mapped.length?mapped:chapters,entries,contents,answerStart,n,id,printed,lastPage});
const chapterPicker=$('chapters');
chapterPicker.setAttribute('aria-label','Chapters');
const sectionPicker=document.createElement('select');
sectionPicker.id='sections';
sectionPicker.setAttribute('aria-label','Sections in this chapter');
const previousSection=$('previous-section'),nextSection=$('next-section');
previousSection.after(sectionPicker);
const more=$('more'),extras=$('extras');
function expanded(open){
  extras.hidden=!open;
  more.setAttribute('aria-expanded',String(open));
}
more.onclick=()=>expanded(extras.hidden);
document.addEventListener('keydown',e=>{
  if(directory.open||e.altKey||e.ctrlKey||e.metaKey||e.target.closest('input,textarea,select,[contenteditable=true]'))return;
  if(/^\d$/.test(e.key)&&!e.repeat){
    e.preventDefault();expanded(true);$('jump').focus();$('jump').value=e.key;$('jump').setCustomValidity('');
  }
});
$('jump').onkeydown=e=>{
  if(e.key==='Escape'){ $('jump').value=pageIndex.get(printed(current))===current?printed(current):'';expanded(false);more.focus() }
  if(e.key==='Enter'&&pageIndex.has(Number($('jump').value))){e.preventDefault();$('jump').onchange();expanded(false);more.focus()}
};
$('cover').onclick=()=>go(1);
$('scans').onclick=toContents;
$('scans').hidden=!contents.length;
let chosenSection=null;
function visitSection(section){
  if(!section)return;
  chosenSection=section;
  go(section.target,true,section.contentsPage??relevant(section.target));
}
const addOption=(parent,value,label)=>{
  const o=document.createElement('option');o.value=value;o.textContent=label;parent.append(o);return o;
};
const clearPicker=(picker,label)=>{picker.replaceChildren();addOption(picker,'',label).disabled=true;};
const group=(label)=>{
  const g=document.createElement('optgroup');g.label=label;chapterPicker.append(g);return g;
};
const showFolio=(title,number)=>number!==''&&number!=null?title+' — '+number:title;
clearPicker(chapterPicker,'Go to…');
const otherPages=document.createElement('select');
otherPages.setAttribute('aria-label','Printed contents and supplementary pages');
otherPages.style.maxWidth='min(100%,22rem)';
clearPicker(otherPages,'Other pages…');
for(const c of bookNavigation.scans)addOption(otherPages,String(c.target),'Printed '+c.label.toLowerCase());
if(bookNavigation.main.length){
  const heading=group('Chapters');
  for(const [i,c] of bookNavigation.main.entries()){
    if(c.supplement)addOption(otherPages,String(c.target),showFolio(c.title,c.folio));
    else addOption(heading,'chapter:'+i,showFolio(c.label,c.folio));
  }
}
if(answerStart)addOption(otherPages,String(answerStart),'Answers');
otherPages.hidden=otherPages.options.length<=1;
$('scans').after(otherPages);
otherPages.onchange=()=>{
  const p=Number(otherPages.value);
  otherPages.value='';
  if(!same(p,1,n))return;
  if(contents.includes(p)&&!contents.includes(current))lastReading=current;
  expanded(false);
  go(p,true,contents.includes(p)?null:relevant(p));
};
chapterPicker.hidden=true;
$('contents').hidden=false;
let visibleSectionChapter=null;
clearPicker(sectionPicker,'Sections…');
sectionPicker.disabled=true;
sectionPicker.onchange=()=>{
  const section=visibleSectionChapter?.sections[Number(sectionPicker.value)];
  if(sectionPicker.value!=='')visitSection(section);
};
chapterPicker.onchange=()=>{
  const [kind,choice]=chapterPicker.value.split(':');
  if(kind==='chapter'){
    const c=bookNavigation.main[Number(choice)];
    if(c)go(c.target,true,c.contentsPage??relevant(c.target));
  }

};

let activePdfJob=null;
const pdfPicker=document.createElement('button');
pdfPicker.type='button';pdfPicker.textContent='PDF';pdfPicker.title='Download a chapter or Answers as a PDF';
pdfPicker.setAttribute('aria-haspopup','dialog');
$('pdf').after(pdfPicker);
const chapterPDFs=bookNavigation.main.map(c=>({name:c.label,first:c.target,last:Math.min(c.stop-1,lastPage)}));
if(answerStart)chapterPDFs.push({name:'Answers',first:answerStart,last:Math.min(answerEnd,lastPage)});
const availablePDFs=chapterPDFs.filter(c=>c.last>=c.first&&c.first>0);
pdfPicker.hidden=!availablePDFs.length;
directory.addEventListener('close',()=>activePdfJob?.abort());
pdfPicker.onclick=()=>{
  const list=$('topics'),note=$('directory-note');
  list.replaceChildren();
  $('directory-title').textContent='PDF';
  note.textContent='Choose a chapter or Answers. The PDF uses the available scans.';
  note.setAttribute('role','status');
  for(const entry of availablePDFs){
    const button=document.createElement('button');
    button.type='button';button.className='heading';button.textContent=entry.name;
    const count=document.createElement('span');count.textContent=String(entry.last-entry.first+1)+' pages';button.append(count);
    button.onclick=async()=>{
      if(activePdfJob)return;
      const job=new AbortController();activePdfJob=job;
      for(const row of list.querySelectorAll('button'))row.disabled=true;
      note.textContent='Preparing '+entry.name+'…';
      try{
        const {saveChapterPDF}=await import('./chapter-pdf.js?v=1');
        const urls=m.pages.slice(entry.first-1,entry.last).map(p=>new URL(p.file,m.imageBase).href);
        const filename=(title+' - '+entry.name).replace(/[<>:"/\\|?*]+/g,'').trim()+'.pdf';
        await saveChapterPDF(urls,filename,(done,total)=>{note.textContent='Preparing PDF: '+done+' of '+total+' pages';},job.signal);
        if(!job.signal.aborted)note.textContent='Download started.';
      }catch(e){if(!job.signal.aborted)note.textContent=e.message||'PDF could not be created.';}
      finally{if(activePdfJob===job)activePdfJob=null;for(const row of list.querySelectorAll('button'))row.disabled=false;}
    };
    list.append(button);
  }
  directory.showModal();
  list.scrollTop=0;
};

function refreshBookNavigation(p){
  const index=bookNavigation.main.findIndex(c=>p>=c.target&&p<c.stop);
  const chapter=index<0?null:bookNavigation.main[index];
  if(chapter!==visibleSectionChapter){
    clearPicker(sectionPicker,'Sections…');
    if(chapter)for(const [i,s] of chapter.sections.entries())addOption(sectionPicker,String(i),showFolio(s.title,s.folio));
    visibleSectionChapter=chapter;
  }
  const sections=chapter?.sections||[];
  const matched=sections.includes(chosenSection)?sections.indexOf(chosenSection):sections.findLastIndex(s=>s.target<=p);
  sectionPicker.value=matched>=0?String(matched):'';
  sectionPicker.disabled=!sections.length;
  sectionPicker.hidden=previousSection.hidden=nextSection.hidden=!sections.length;
  previousSection.disabled=matched<1;
  nextSection.disabled=matched+1>=sections.length;
  previousSection.onclick=()=>visitSection(sections[matched-1]);
  nextSection.onclick=()=>visitSection(sections[matched+1]);
  previousSection.title='Previous section'+(sections[matched-1]?' · '+sections[matched-1].title:'');
  nextSection.title='Next section'+(sections[matched+1]?' · '+sections[matched+1].title:'');
  chapterPicker.value=index>=0?'chapter:'+index:'';
  $('contents').title=chapter?.label||'Chapters';
  $('contents').hidden=!chapterPicker.options.length||chapterPicker.options.length===1;
  $('scans').disabled=contents.includes(p);
  $('number').textContent=p===1&&!contents.includes(p)&&printed(p)<=0?'Cover':$('number').textContent;
}
$('prev').onclick=$('edge-prev').onclick=()=>go(current-1);$('next').onclick=$('edge-next').onclick=()=>go(current+1);for(const button of [$('edge-prev'),$('edge-next')])button.addEventListener('keydown',e=>{if(e.code==='Space')e.stopPropagation()});$('number').onclick=returnOrContents;$('contents').onclick=openDirectory;$('answers').onclick=answerJump;$('back').onclick=()=>nestedReturn?leaveList():go(lastReading);
$('tocPrev').onclick=()=>go(contents[contents.indexOf(current)-1]);$('tocNext').onclick=()=>go(contents[contents.indexOf(current)+1]);
$('jump').oninput=()=>$('jump').setCustomValidity('');
$('jump').onchange=()=>{
  const number=Number($('jump').value);
  const target=pageIndex.get(number);
  if(target)go(target,true,relevant(target));
  else{
    $('jump').setCustomValidity('This page is missing from this capture. Choose another page.');
    $('jump').reportValidity();
  }
};
// Fit and zoom alter only display dimensions, never the active capture.
let fit='height',magnification=1,gesture=null;
// Ink is stored as normalized vector strokes; page images are never edited.
let penOn=false,rulerOn=false,rulerPos=.35,layout='none',activeStroke=null,ink={page:[],work:[]},strokeClock=0;
const bounded=(v,a,b)=>Math.max(a,Math.min(b,v));
const canvases={page:$('page-ink'),work:$('work-ink'),board:$('board-ink')};
const boardKey='gallery-board-v1:'+id;let boardInk=[];try{const b=JSON.parse(localStorage.getItem(boardKey)||'[]');if(Array.isArray(b))boardInk=b.filter(s=>Array.isArray(s.points)&&s.points.length&&typeof s.color==='string')}catch{}
const strokes=kind=>kind==='board'?boardInk:ink[kind];
const inkKey=p=>'gallery-ink-v1:'+id+':'+m.imageBase+':'+m.pages[p-1].file;
function toolMessage(t){$('tool-message').textContent=t;}
function loadInk(p){
  activeStroke=null;ink={page:[],work:[]};strokeClock=0;
  try{const saved=JSON.parse(localStorage.getItem(inkKey(p))||'null');if(saved){for(const k of ['page','work'])if(Array.isArray(saved[k]))ink[k]=saved[k].filter(s=>Array.isArray(s.points)&&s.points.length&&typeof s.color==='string');strokeClock=Math.max(0,...ink.page.map(s=>s.order||0),...ink.work.map(s=>s.order||0));}}catch{}
  redrawInk();
}
function saveInk(){try{localStorage.setItem(inkKey(current),JSON.stringify(ink));localStorage.setItem(boardKey,JSON.stringify(boardInk));toolMessage('Saved on this device')}catch{toolMessage('Storage unavailable; ink is not saved')}}
function renderSurface(kind){
 const canvas=canvases[kind],rect=canvas.getBoundingClientRect();
 if(!rect.width||!rect.height)return;
 const scale=Math.min(window.devicePixelRatio||1,4096/Math.max(rect.width,rect.height),Math.sqrt(10000000/(rect.width*rect.height)));
 const w=Math.max(1,Math.round(rect.width*scale)),h=Math.max(1,Math.round(rect.height*scale));
 if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
 const ctx=canvas.getContext('2d');if(!ctx)return;
 ctx.clearRect(0,0,w,h);ctx.lineCap='round';ctx.lineJoin='round';
 for(const s of strokes(kind)){
  ctx.strokeStyle=s.color;ctx.fillStyle=s.color;ctx.lineWidth=Math.max(1,s.width*w);
  const a=s.points[0];ctx.beginPath();
  if(s.points.length===1){ctx.arc(a[0]*w,a[1]*h,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();continue;}
  ctx.moveTo(a[0]*w,a[1]*h);for(const q of s.points.slice(1))ctx.lineTo(q[0]*w,q[1]*h);ctx.stroke();
 }
}
function redrawInk(){renderSurface('page');renderSurface('work');renderSurface('board');}
function setPen(on){penOn=!!on;if(penOn){panLocked=false;spacePan=false;}document.body.classList.toggle('pen-on',penOn);updatePan();}
function point(e,c){const r=c.getBoundingClientRect();return [bounded((e.clientX-r.left)/r.width,0,1),bounded((e.clientY-r.top)/r.height,0,1)];}
for(const [kind,c] of Object.entries(canvases)){
 c.addEventListener('pointerdown',e=>{
  if(!penOn||isPanning()||!e.isPrimary||e.button!==0)return;e.preventDefault();gesture=null;
  const stroke={color:$('ink-color').value,width:.003,points:[point(e,c)],order:++strokeClock};
  strokes(kind).push(stroke);activeStroke={kind,stroke,pointer:e.pointerId,page:current};c.setPointerCapture(e.pointerId);renderSurface(kind);
 });
 c.addEventListener('pointermove',e=>{
  if(!activeStroke||activeStroke.pointer!==e.pointerId||activeStroke.kind!==kind||activeStroke.page!==current)return;
  e.preventDefault();const events=e.getCoalescedEvents?.()||[e];for(const q of events)activeStroke.stroke.points.push(point(q,c));renderSurface(kind);
 });
 const finish=e=>{if(activeStroke?.pointer===e.pointerId&&activeStroke.kind===kind){activeStroke=null;saveInk();}};
 c.addEventListener('pointerup',finish);c.addEventListener('pointercancel',finish);c.addEventListener('lostpointercapture',finish);
}
$('pen').onclick=()=>setPen(!penOn);
$('undo').onclick=()=>{if(layout==='blank'){if(boardInk.length){boardInk.pop();redrawInk();saveInk()}return;}const a=ink.page.at(-1),b=ink.work.at(-1);if(!a&&!b)return;ink[!b||(a&&a.order>b.order)?'page':'work'].pop();redrawInk();saveInk();};
$('clear').onclick=()=>{if(layout==='blank'){if(boardInk.length&&window.confirm('Clear blank board?')){boardInk=[];redrawInk();saveInk()}return;}if(!ink.page.length&&!ink.work.length)return;if(!window.confirm('Clear all pen markings and working for this page?'))return;ink={page:[],work:[]};redrawInk();saveInk();};
const split={right:.5,below:.5,left:.5,above:.5};
const horizontalLayout=v=>v==='right'||v==='left';
const reverseLayout=v=>v==='left'||v==='above';
const splitLayouts=['right','below','left','above'];
try{const saved=JSON.parse(sessionStorage.getItem('gallery-split')||'null');for(const k of splitLayouts)if(Number.isFinite(saved?.[k]))split[k]=bounded(saved[k],.2,.8)}catch{}
const layoutButtons=[...splitLayouts,'blank'];
function setLayout(v,enablePen=true){
 layout=layoutButtons.includes(v)?v:'none';
 $('spread').dataset.layout=layout;$('page-pane').hidden=layout==='blank';
 $('workspace').hidden=layout==='none';$('divider').hidden=!splitLayouts.includes(layout);
 $('work-ink').hidden=layout==='blank';$('board-ink').hidden=layout!=='blank';
 $('divider').setAttribute('aria-orientation',horizontalLayout(layout)?'vertical':'horizontal');
 for(const k of layoutButtons)$('layout-'+k).setAttribute('aria-pressed',String(k===layout));
 try{sessionStorage.setItem('gallery-work-layout',layout==='blank'?'none':layout)}catch{}
 if(enablePen&&layout!=='none')setPen(true);sizePage();
}
for(const k of layoutButtons)$('layout-'+k).onclick=()=>setLayout(layout===k?'none':k);
const divider=$('divider');let dividerPointer=null;
function setSplit(value){if(!splitLayouts.includes(layout))return;split[layout]=bounded(value,.2,.8);try{sessionStorage.setItem('gallery-split',JSON.stringify(split))}catch{}sizePage()}
divider.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();dividerPointer=e.pointerId;divider.setPointerCapture(e.pointerId)});
divider.addEventListener('pointermove',e=>{if(dividerPointer!==e.pointerId)return;const r=$('spread').getBoundingClientRect();const position=horizontalLayout(layout)?(e.clientX-r.left-6)/Math.max(1,r.width-12):(e.clientY-r.top-6)/Math.max(1,r.height-12);setSplit(reverseLayout(layout)?1-position:position)});
for(const event of ['pointerup','pointercancel','lostpointercapture'])divider.addEventListener(event,()=>dividerPointer=null);
divider.addEventListener('dblclick',()=>setSplit(.5));
divider.addEventListener('keydown',e=>{const delta=horizontalLayout(layout)?(e.key==='ArrowLeft'?-.05:e.key==='ArrowRight'?.05:0):(e.key==='ArrowUp'?-.05:e.key==='ArrowDown'?.05:0);if(delta||e.key==='Home'){e.preventDefault();e.stopPropagation();setSplit(delta?split[layout]+(reverseLayout(layout)?-delta:delta):.5)}});
let panLocked=false,spacePan=false,panDrag=null;
function isPanning(){return panLocked||spacePan}
function updatePan(){document.body.classList.toggle('pan-on',isPanning());$('pan').setAttribute('aria-pressed',String(isPanning()));$('pen').setAttribute('aria-pressed',String(penOn&&!isPanning()));gesture=null;if(!isPanning())panDrag=null}
$('pan').onclick=()=>{panLocked=!panLocked;if(panLocked)setPen(false);else updatePan()};
const pane=$('page-pane');
// A navigation hotspot must remain a genuine click target, even with Pan on.
pane.addEventListener('pointerdown',e=>{
  if(!isPanning()||e.button!==0||!e.isPrimary)return;
  const onLink=Boolean(e.target.closest?.('#spots .spot'));
  panDrag={id:e.pointerId,x:e.clientX,y:e.clientY,left:pane.scrollLeft,top:pane.scrollTop,pendingLink:onLink};
  if(!onLink){e.preventDefault();pane.setPointerCapture(e.pointerId);}
});
pane.addEventListener('pointermove',e=>{
  if(panDrag?.id!==e.pointerId)return;
  const dx=e.clientX-panDrag.x,dy=e.clientY-panDrag.y;
  // A small tap activates the link; an intentional drag takes over for panning.
  if(panDrag.pendingLink){if(Math.hypot(dx,dy)<8)return;panDrag.pendingLink=false;pane.setPointerCapture(e.pointerId);}
  e.preventDefault();pane.scrollLeft=panDrag.left-dx;pane.scrollTop=panDrag.top-dy;
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])pane.addEventListener(event,()=>panDrag=null);
document.addEventListener('keyup',e=>{if(e.code==='Space'&&spacePan){e.preventDefault();spacePan=false;updatePan()}});
window.addEventListener('blur',()=>{spacePan=false;panDrag=null;updatePan()});
function selectColor(color,activate=true){$('ink-color').value=color;for(const b of document.querySelectorAll('.swatch'))b.setAttribute('aria-pressed',String(b.dataset.color===color));try{sessionStorage.setItem('gallery-ink-color',color)}catch{}if(activate)setPen(true)}
for(const b of document.querySelectorAll('.swatch'))b.onclick=()=>selectColor(b.dataset.color);
$('ink-color').oninput=()=>selectColor($('ink-color').value);
try{const color=sessionStorage.getItem('gallery-ink-color');if(/^#[0-9a-f]{6}$/i.test(color||''))selectColor(color,false)}catch{}
try{const saved=sessionStorage.getItem('gallery-work-layout');if(splitLayouts.includes(saved))layout=saved}catch{}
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

// Keep the fit reference independent of the writing-pane geometry. Only
// explicit Fit Width / Fit Height commands refresh it.
let fitReference=null;
try{const saved=JSON.parse(sessionStorage.getItem('gallery-reader-size')||'null');if(saved&&['width','height'].includes(saved.fit)){fit=saved.fit;magnification=Math.min(4,Math.max(.5,Number(saved.zoom)||1));const r=saved.reference;if(r&&Number.isFinite(r.width)&&Number.isFinite(r.height)&&r.width>0&&r.height>0)fitReference=r;}}catch{}
function rememberSize(){try{sessionStorage.setItem('gallery-reader-size',JSON.stringify({fit,zoom:magnification,reference:fitReference}))}catch{}}
function sizePage(){
  const view=$('view'),image=$('page'),sheet=$('sheet'),pagePane=$('page-pane'),work=$('workspace');
  const availW=Math.max(1,view.clientWidth),availH=Math.max(1,view.clientHeight);
  let pw=availW,ph=availH,ww=availW,wh=availH;
  if(horizontalLayout(layout)){pw=Math.round(Math.max(1,availW-12)*split[layout]);ww=Math.max(1,availW-12-pw)}
  if(layout==='below'||layout==='above'){ph=Math.round(Math.max(1,availH-12)*split[layout]);wh=Math.max(1,availH-12-ph)}
  pagePane.style.width=pw+'px';pagePane.style.height=ph+'px';work.style.width=ww+'px';work.style.height=wh+'px';
  const edgeNav=$('page-edge-nav');edgeNav.hidden=layout==='blank';edgeNav.style.width=pw+'px';edgeNav.style.height=ph+'px';edgeNav.style.left=(layout==='left'?ww+12:0)+'px';edgeNav.style.top=(layout==='above'?wh+12:0)+'px';
  divider.setAttribute('aria-valuenow',String(Math.round((reverseLayout(layout)?1-split[layout]:(split[layout]||.5))*100)));
  if(layout!=='blank'&&image.naturalWidth&&image.naturalHeight){
    if(!fitReference){
      fitReference={width:Math.max(1,pagePane.clientWidth-16),height:Math.max(1,pagePane.clientHeight-16)};
      rememberSize();
    }
    const base=fit==='width'?fitReference.width:Math.min(fitReference.width,fitReference.height*image.naturalWidth/image.naturalHeight);
    sheet.style.width=Math.max(1,Math.floor(base*magnification))+'px';
  }
  redrawInk();positionRuler();
  $('fit-width').setAttribute('aria-pressed',String(fit==='width'));
  $('fit-height').setAttribute('aria-pressed',String(fit==='height'));
  $('zoom-reset').textContent=Math.round(magnification*100)+'%';
  $('zoom-out').disabled=magnification<=.5;
  $('zoom-in').disabled=magnification>=4;
}
function setSize(nextFit,nextZoom,refit=false){
  if(refit||nextFit!==fit)fitReference=null;
  fit=nextFit;magnification=Math.round(Math.min(4,Math.max(.5,nextZoom))*100)/100;
  gesture=null;
  sizePage();rememberSize();
}
$('fit-width').onclick=()=>setSize('width',1,true);
$('fit-height').onclick=()=>setSize('height',1,true);
$('zoom-out').onclick=()=>setSize(fit,magnification/1.2);
$('zoom-in').onclick=()=>setSize(fit,magnification*1.2);
$('zoom-reset').onclick=()=>setSize(fit,1);
// Pinch or Control/Command + wheel zooms the book around the gesture.
// Ordinary wheel/trackpad and one-finger scrolling remain native.
function zoomAround(nextZoom,clientX,clientY){
  const sheet=$('sheet'),before=sheet.getBoundingClientRect();
  if(!before.width||!before.height)return;
  const x=bounded((clientX-before.left)/before.width,0,1);
  const y=bounded((clientY-before.top)/before.height,0,1);
  setSize(fit,nextZoom);
  const after=sheet.getBoundingClientRect();
  pane.scrollLeft+=after.left+x*after.width-clientX;
  pane.scrollTop+=after.top+y*after.height-clientY;
}
pane.addEventListener('wheel',e=>{
  if(!(e.ctrlKey||e.metaKey)||layout==='blank')return;
  e.preventDefault();
  zoomAround(magnification*(e.deltaY<0?1.12:1/1.12),e.clientX,e.clientY);
},{passive:false});
let pinch=null;
const pinchDistance=touches=>Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY);
pane.addEventListener('touchstart',e=>{
  if(e.touches.length!==2){if(e.touches.length>2)pinch=null;return;}
  gesture=null;panDrag=null;
  // A second finger means zoom, not an unfinished pen stroke.
  if(activeStroke?.kind==='page'){
    ink.page=ink.page.filter(s=>s!==activeStroke.stroke);
    activeStroke=null;redrawInk();saveInk();
  }
  pinch={distance:pinchDistance(e.touches),zoom:magnification};
},{passive:true});
pane.addEventListener('touchmove',e=>{
  if(!pinch||e.touches.length!==2||pinch.distance<1)return;
  e.preventDefault();
  const a=e.touches[0],b=e.touches[1];
  zoomAround(pinch.zoom*pinchDistance(e.touches)/pinch.distance,(a.clientX+b.clientX)/2,(a.clientY+b.clientY)/2);
},{passive:false});
for(const event of ['touchend','touchcancel'])pane.addEventListener(event,e=>{if(e.touches.length<2||event==='touchcancel')pinch=null;},{passive:true});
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
  const available=Math.max(80,window.innerHeight-header.getBoundingClientRect().height-(status.hidden||active?0:status.getBoundingClientRect().height));
  document.body.style.setProperty('--reader-available',available+'px');
  gesture=null;sizePage();
}
async function toggleFull(){
  if(nativeFull()){
    try{if(document.exitFullscreen)await document.exitFullscreen();else if(document.webkitExitFullscreen)document.webkitExitFullscreen()}catch(e){console.warn('Could not exit full screen',e)}
  }else{
    const root=document.documentElement;
    try{
      if(root.requestFullscreen)await root.requestFullscreen({navigationUI:'hide'});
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
setLayout(layout,false);updateFullLayout();
window.addEventListener('orientationchange',()=>{gesture=null;updateFullLayout()});
if(window.visualViewport)window.visualViewport.addEventListener('resize',()=>{gesture=null;updateFullLayout()});
document.addEventListener('keydown',e=>{if(directory.open)return;if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)||e.ctrlKey||e.altKey||e.metaKey)return;if(e.key==='Escape')expanded(false);if(e.key==='A'&&!e.repeat&&answerStart){e.preventDefault();answerJump();return}if(e.code==='Space'){if(e.target.tagName==='BUTTON')return;e.preventDefault();if(!spacePan){spacePan=true;updatePan()}return}if(e.key.toLowerCase()==='p'&&!e.repeat){setPen(!penOn);return}if(e.key.toLowerCase()==='r'&&!e.repeat){setRuler(!rulerOn);return}if(e.key.toLowerCase()==='f'&&!e.repeat){e.preventDefault();toggleFull();return}if(e.key==='+'||e.key==='='){e.preventDefault();setSize(fit,magnification*1.2);return}if(e.key==='-'){e.preventDefault();setSize(fit,magnification/1.2);return}if(layout==='blank'||isPanning())return;if(e.key==='ArrowRight'){e.preventDefault();go(current+1)}if(e.key==='ArrowLeft'){e.preventDefault();go(current-1)}});
$('sheet').addEventListener('touchstart',e=>{
  gesture=null;
  if(penOn||isPanning()||e.touches.length!==1||e.target.closest?.('button,#ruler')||pane.scrollWidth>pane.clientWidth+2)return;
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
// Keep existing chapter files and classic tools, without linking whole-book PDFs.
for(const c of m.chapters||[])pdf(c.file,c.title);

const directContents=location.hash==='#contents';
const initialParams=new URLSearchParams(location.hash.slice(1));
const initial=directContents?contents[0]:Number(initialParams.get('page'));
go(same(initial,1,n)?initial:1,false,Number(initialParams.get('contents')),initialParams.get('pair'));
if(directContents&&!contents.length&&chapters.length)openDirectory();
updateFullLayout();
})().catch(err=>{document.getElementById('status').textContent=err.message;console.error(err)});

