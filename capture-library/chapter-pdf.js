/* Chapter export from the same authorized page images the reader displays. */
const enc=new TextEncoder();
const bytes=s=>enc.encode(s);
export function imagePdf(pages){
  if(!pages.length)throw Error('No pages to export');
  const chunks=[bytes('%PDF-1.4\n'),new Uint8Array([37,226,227,207,211,10])],offsets=[0];
  let length=chunks.reduce((a,b)=>a+b.length,0);
  const add=part=>{part=typeof part==='string'?bytes(part):part;chunks.push(part);length+=part.length};
  const obj=(id,...parts)=>{offsets[id]=length;add(id+' 0 obj\n');for(const part of parts)add(part);add('\nendobj\n')};
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
  obj(2,'<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+3*i)+' 0 R').join(' ')+'] >>');
  for(const [i,{jpeg,w,h}] of pages.entries()){
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||jpeg[0]!==255||jpeg[1]!==216)throw Error('Invalid page image');
    const page=3+i*3,land=w>h,[pw,ph]=land?[842,595]:[595,842];
    const factor=Math.min(pw/w,ph/h),iw=(w*factor).toFixed(2),ih=(h*factor).toFixed(2);
    const paint='q '+iw+' 0 0 '+ih+' '+((pw-iw)/2).toFixed(2)+' '+((ph-ih)/2).toFixed(2)+' cm /Im0 Do Q\n';
    obj(page,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw+' '+ph+'] /Resources << /XObject << /Im0 '+(page+1)+' 0 R >> >> /Contents '+(page+2)+' 0 R >>');
    obj(page+1,'<< /Type /XObject /Subtype /Image /Width '+w+' /Height '+h+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n',jpeg,'\nendstream');
    obj(page+2,'<< /Length '+bytes(paint).length+' >>\nstream\n',paint,'endstream');
  }
  const start=length;
  add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
  for(const offset of offsets.slice(1))add(String(offset).padStart(10,'0')+' 00000 n \n');
  add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
  return new Blob(chunks,{type:'application/pdf'});
}
async function pageJPEG(url,signal){
  const res=await fetch(url,{signal,credentials:'omit'});
  if(!res.ok)throw Error('Page image unavailable');
  const image=await createImageBitmap(await res.blob());
  const canvas=document.createElement('canvas');
  try {
    const scale=Math.min(1,1900/Math.max(image.width,image.height));
    const w=canvas.width=Math.max(1,Math.round(image.width*scale));
    const h=canvas.height=Math.max(1,Math.round(image.height*scale));
    const ctx=canvas.getContext('2d',{alpha:false});
    ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(image,0,0,w,h);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.91));
    if(!blob)throw Error('Could not encode page image');
    return {jpeg:new Uint8Array(await blob.arrayBuffer()),w,h};
  }finally{image.close();canvas.width=canvas.height=1;}
}
export async function saveChapterPDF(urls,name,progress,signal){
  const pages=[];
  for(const [i,url] of urls.entries()){
    signal.throwIfAborted();
    try{pages.push(await pageJPEG(url,signal));}
    catch(e){if(signal.aborted)throw e;throw Error('Could not load scan '+(i+1)+' of '+urls.length+'. No partial PDF was saved.');}
    progress(i+1,urls.length);
  }
  signal.throwIfAborted();
  const link=document.createElement('a'),objectURL=URL.createObjectURL(imagePdf(pages));
  link.href=objectURL;link.download=name;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(objectURL),60000);
}
