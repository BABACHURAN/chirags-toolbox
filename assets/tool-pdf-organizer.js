"use strict";
/* Lazy tool module — PDF Page Organizer. Loaded on demand by openTool().
   Pages are referenced (source + index + rotation), never copied until
   export, so reordering a large PDF stays light. Thumbnails render lazily
   via IntersectionObserver at low resolution, one source at a time. */
RENDER["pdf-organizer"]=function(root){
  root.innerHTML='<div class="panel">'+pickPanelHTML(".pdf,application/pdf","Choose a PDF")
    +'<div data-opts class="hidden">'
    +'<p class="kbd-note" data-summary></p>'
    +'<div class="row"><button class="btn" data-rotl type="button">Rotate left</button><button class="btn" data-rotr type="button">Rotate right</button><button class="btn" data-dup type="button">Duplicate</button><button class="btn danger" data-del type="button">Delete</button></div>'
    +'<div class="row" style="margin-top:8px"><button class="btn" data-blank type="button">Insert blank page</button><button class="btn" data-undo type="button">Undo</button><button class="btn" data-redo type="button">Redo</button><button class="btn" data-selall type="button">Select all</button><button class="btn" data-selnone type="button">Clear selection</button></div>'
    +'<label class="f">Insert pages from another PDF (appended at the end)</label><input type="file" data-insert accept=".pdf,application/pdf" aria-label="Choose another PDF to insert pages from">'
    +'<p class="kbd-note">Tap thumbnails to select pages (operations apply to the selection). Drag thumbnails to reorder on desktop; use the ◀ ▶ buttons on touch screens.</p>'
    +'<div class="thumbs" data-thumbs></div>'
    +outNameRow("Organized_PDF","pdf")
    +'<div class="row" style="margin-top:14px"><button class="btn primary" data-go>Export organized PDF</button><button class="btn" data-tonup type="button">Open result in N-up</button></div>'
    +'</div><div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");const g=a=>root.querySelector("[data-"+a+"]");
  let sources=[],pages=[],selected=new Set(),hist=[],histPos=-1,uidSeq=0,pdocs={},io=null,lastBytes=null;
  onToolCleanup(()=>{if(io)io.disconnect();Object.keys(pdocs).forEach(k=>{try{pdocs[k].destroy()}catch(e){}});pdocs={};root.querySelectorAll("[data-thumbs] canvas").forEach(releaseCanvas)});
  function snapshot(){hist=hist.slice(0,histPos+1);hist.push(JSON.stringify(pages));if(hist.length>80)hist.shift();histPos=hist.length-1}
  function restore(j){pages=JSON.parse(j);selected.clear();lastBytes=null;render()}
  g("undo").addEventListener("click",()=>{if(histPos>0){histPos--;restore(hist[histPos])}});
  g("redo").addEventListener("click",()=>{if(histPos<hist.length-1){histPos++;restore(hist[histPos])}});
  async function getPdoc(srcIdx){
    if(pdocs[srcIdx])return pdocs[srcIdx];
    await libPdfJs();const d=await loadPdfDoc(sources[srcIdx].buf.slice());pdocs[srcIdx]=d;return d;
  }
  async function renderThumb(cv,entry){
    try{
      if(entry.blank){const ctx=cv.getContext("2d");cv.width=150;cv.height=210;ctx.fillStyle="#fff";ctx.fillRect(0,0,150,210);ctx.fillStyle="#999";ctx.font="13px sans-serif";ctx.textAlign="center";ctx.fillText("Blank page",75,105);return}
      const doc=await getPdoc(entry.src);const page=await doc.getPage(entry.idx+1);
      const vp1=page.getViewport({scale:1,rotation:(page.rotate+entry.rot)%360});
      const sc=150/vp1.width;const vp=page.getViewport({scale:sc,rotation:(page.rotate+entry.rot)%360});
      cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
      await page.render({canvas:cv,viewport:vp,annotationMode:0}).promise;
    }catch(e){}
  }
  function render(){
    g("summary").textContent=pages.length+" page(s) in the new order · "+selected.size+" selected · "+sources.length+" source file(s). Export builds a fresh PDF from the original pages — text stays selectable.";
    const box=g("thumbs");
    if(io)io.disconnect();
    box.innerHTML=pages.map((p,i)=>{
      const label=p.blank?"Blank":esc(sources[p.src].name)+" · p."+(p.idx+1);
      return '<div class="thumb'+(selected.has(p.uid)?" selected":"")+'" draggable="true" data-th="'+i+'" tabindex="0" role="button" aria-pressed="'+(selected.has(p.uid)?"true":"false")+'" aria-label="Page '+(i+1)+': '+label+(p.rot?", rotated "+p.rot+" degrees":"")+'">'
      +'<canvas width="150" height="200" aria-hidden="true"></canvas><span class="pageno">'+(i+1)+'</span>'
      +'<div class="tbar"><span class="n">'+label+(p.rot?' · ↻'+p.rot+'°':'')+'</span>'
      +'<button class="iconbtn" data-mv="-1" data-i="'+i+'" aria-label="Move page '+(i+1)+' earlier" '+(i===0?"disabled":"")+'>◀</button>'
      +'<button class="iconbtn" data-mv="1" data-i="'+i+'" aria-label="Move page '+(i+1)+' later" '+(i===pages.length-1?"disabled":"")+'>▶</button>'
      +'<button class="iconbtn" data-trot="'+i+'" aria-label="Rotate page '+(i+1)+' right">↻</button></div></div>';
    }).join("");
    io=new IntersectionObserver(entries=>{
      entries.forEach(en=>{if(en.isIntersecting){const idx=Number(en.target.dataset.th);const cv=en.target.querySelector("canvas");if(cv&&!cv.dataset.done){cv.dataset.done="1";renderThumb(cv,pages[idx])}io.unobserve(en.target)}});
    },{rootMargin:"200px"});
    box.querySelectorAll("[data-th]").forEach(el=>{
      io.observe(el);
      el.addEventListener("click",e=>{
        if(e.target.closest("button"))return;
        const p=pages[Number(el.dataset.th)];const on=!selected.has(p.uid);
        if(on)selected.add(p.uid);else selected.delete(p.uid);
        el.classList.toggle("selected",on);el.setAttribute("aria-pressed",on?"true":"false");
        g("summary").textContent=pages.length+" page(s) in the new order · "+selected.size+" selected · "+sources.length+" source file(s). Export builds a fresh PDF from the original pages — text stays selectable.";
      });
      el.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();el.click()}});
      el.addEventListener("dragstart",e=>{e.dataTransfer.setData("text/plain",el.dataset.th);e.dataTransfer.effectAllowed="move"});
      el.addEventListener("dragover",e=>{e.preventDefault();e.dataTransfer.dropEffect="move"});
      el.addEventListener("drop",e=>{e.preventDefault();const from=Number(e.dataTransfer.getData("text/plain"));const to=Number(el.dataset.th);if(isNaN(from)||from===to)return;const it=pages.splice(from,1)[0];pages.splice(to,0,it);lastBytes=null;snapshot();render()});
    });
    box.querySelectorAll("[data-mv]").forEach(b=>b.addEventListener("click",()=>{const i=Number(b.dataset.i),d=Number(b.dataset.mv);const j=i+d;if(j<0||j>=pages.length)return;[pages[i],pages[j]]=[pages[j],pages[i]];lastBytes=null;snapshot();render()}));
    box.querySelectorAll("[data-trot]").forEach(b=>b.addEventListener("click",()=>{const p=pages[Number(b.dataset.trot)];p.rot=(p.rot+90)%360;lastBytes=null;snapshot();render()}));
  }
  function needSel(){if(!selected.size){statusBox(s,"info","Select at least one page first — tap its thumbnail.");return false}return true}
  function selEntries(){return pages.filter(p=>selected.has(p.uid))}
  g("rotl").addEventListener("click",()=>{if(!needSel())return;selEntries().forEach(p=>p.rot=(p.rot+270)%360);lastBytes=null;snapshot();render()});
  g("rotr").addEventListener("click",()=>{if(!needSel())return;selEntries().forEach(p=>p.rot=(p.rot+90)%360);lastBytes=null;snapshot();render()});
  g("dup").addEventListener("click",()=>{if(!needSel())return;const out=[];pages.forEach(p=>{out.push(p);if(selected.has(p.uid))out.push({src:p.src,idx:p.idx,rot:p.rot,blank:p.blank,w:p.w,h:p.h,uid:++uidSeq})});pages=out;lastBytes=null;snapshot();render()});
  g("del").addEventListener("click",()=>{if(!needSel())return;pages=pages.filter(p=>!selected.has(p.uid));selected.clear();lastBytes=null;snapshot();render()});
  g("selall").addEventListener("click",()=>{pages.forEach(p=>selected.add(p.uid));render()});
  g("selnone").addEventListener("click",()=>{selected.clear();render()});
  g("blank").addEventListener("click",()=>{
    let w=595,h=842;const first=pages.find(p=>!p.blank);
    pages.push({src:-1,idx:-1,rot:0,blank:true,w:w,h:h,uid:++uidSeq});lastBytes=null;snapshot();render();
    statusBox(s,"ok","Blank A4 page added at the end. Drag or use ◀ ▶ to position it.");
  });
  async function addSource(f,isMain){
    const buf=await readBuf(f);await libPdfLib();
    const count=await pdfPageCount(buf);
    const srcIdx=sources.length;sources.push({name:f.name,buf:buf,count:count});
    for(let i=0;i<count;i++)pages.push({src:srcIdx,idx:i,rot:0,blank:false,uid:++uidSeq});
    return count;
  }
  /* AUD-001: loadGen guards against stale async loads — if the user
     picks a different PDF while an earlier pick is still being read,
     the earlier load must not reset or overwrite the newer state when
     it eventually finishes. */
  let loadGen=0;
  const setF=async f=>{
    const myGen=++loadGen;
    try{
      const buf=await readBuf(f);await libPdfLib();
      const count=await pdfPageCount(buf);
      if(myGen!==loadGen)return; /* a newer pick superseded this load */
      sources=[];pages=[];selected.clear();hist=[];histPos=-1;
      Object.keys(pdocs).forEach(k=>{try{pdocs[k].destroy()}catch(e){}});pdocs={};
      const srcIdx=sources.length;sources.push({name:f.name,buf:buf,count:count});
      for(let i=0;i<count;i++)pages.push({src:srcIdx,idx:i,rot:0,blank:false,uid:++uidSeq});
      g("opts").classList.remove("hidden");snapshot();render();statusBox(s,"ok","Loaded "+esc(f.name)+" — "+count+" pages.");
    }catch(e){if(myGen!==loadGen)return;statusBox(s,"err",/doesn't look like a PDF/.test(e.message||"")?esc(e.message):"Could not open this PDF — it may be password-protected. Unlock it first.")}
  };
  wirePick(root,setF);
  /* AUD-001: the insert input used to be reset (value="") BEFORE the
     file was read — on Android that can revoke access to the picked
     file mid-read (NotReadableError). Read first, reset only after the
     read settles; resetting afterwards still allows re-picking the
     same file. */
  g("insert").addEventListener("change",async()=>{const f=g("insert").files[0];if(!f){g("insert").value="";return}const myGen=++loadGen;try{const n=await addSource(f,false);if(myGen!==loadGen)return;lastBytes=null;snapshot();render();statusBox(s,"ok","Inserted "+n+" page(s) from "+esc(f.name)+" at the end — drag them where you want them.")}catch(e){if(myGen===loadGen)statusBox(s,"err","Could not read that PDF.")}finally{g("insert").value=""}});
  async function buildPdf(prog){
    const out=await PDFDocument.create();const loaded={};
    let done=0;
    for(const p of pages){
      if(prog&&prog.cancelled())throw new Error("__cancelled__");
      if(p.blank){out.addPage([p.w||595,p.h||842])}
      else{
        if(!loaded[p.src])loaded[p.src]=await PDFDocument.load(sources[p.src].buf,{ignoreEncryption:true});
        const copied=await out.copyPages(loaded[p.src],[p.idx]);const cp=copied[0];
        if(p.rot){const cur=cp.getRotation().angle;cp.setRotation(degrees((cur+p.rot)%360))}
        out.addPage(cp);
      }
      done++;if(prog)prog.update(done,"Building page "+done+" of "+pages.length+"…");await uiYield();
    }
    return await out.save({useObjectStreams:true});
  }
  const prog=createProgress(s);
  g("go").addEventListener("click",async()=>{
    if(!pages.length){statusBox(s,"err","No pages left — undo a deletion or load a PDF again.");return}
    const hv=beginHeavy("pdf-organizer");if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    prog.start({total:pages.length,unit:"pages",stage:"Building organized PDF…",cancellable:true});
    try{lastBytes=await buildPdf(prog);prog.done();download(new Blob([lastBytes],{type:"application/pdf"}),outName(root,"pdf"));statusBox(s,"ok","Exported "+pages.length+" pages in the new order.")}
    catch(e){prog.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Cancelled — no file was downloaded.");else statusBox(s,"err","Export failed: "+esc(e.message||e))}
    endHeavy(hv);
  });
  g("tonup").addEventListener("click",async()=>{
    if(!pages.length){statusBox(s,"err","Load a PDF first.");return}
    const hv=beginHeavy("pdf-organizer");if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    prog.start({total:pages.length,unit:"pages",stage:"Preparing pages for N-up…",cancellable:true});
    try{const bytes=lastBytes||await buildPdf(prog);prog.done();const f=new File([new Blob([bytes],{type:"application/pdf"})],"Organized_PDF.pdf",{type:"application/pdf"});endHeavy(hv);openTool("pdf-nup",f)}
    catch(e){prog.fail();endHeavy(hv);if(e&&e.message==="__cancelled__")statusBox(s,"info","Cancelled.");else statusBox(s,"err","Could not prepare the file: "+esc(e.message||e))}
  });
  const hf=takeHandoff("pdf-organizer");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;setF(hf)}
};
