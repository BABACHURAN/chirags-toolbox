"use strict";
/* Lazy tool module — PDF utilities (v1.2.6: extracted verbatim from
   index.html; no behaviour change). Merge PDF, Split / Extract Pages,
   Compress PDF, PDF to Image, Add Page Numbers, Protect PDF and
   Unlock PDF. The shared PDF helpers (pdfPageCount, multiPdfPanel,
   multiPickHTML, wireMultiPick) stay in index.html's core because
   the other lazy PDF modules (organizer, sign, watermark, n-up)
   use them too. Loaded on demand by openTool() via TOOL_MODULES.
   No framework, no build step. */
/* ============ Merge PDF ============ */
RENDER["merge"]=function(root){
  root.innerHTML='<div class="panel">'+multiPickHTML("Tap to add PDFs")
    +outNameRow("Merged_PDF","pdf")
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Merge PDFs</button></div><div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");const mp=multiPdfPanel(root);
  /* AUD-010: read each file's bytes exactly ONCE. The old handler read
     the file, and if the page count failed it read the SAME file a
     second time in the catch path — a wasted full re-read (and a second
     chance to hit an Android NotReadableError). The buffer from the
     first read is reused either way; the File itself is only kept for
     its name/size label, never re-read. */
  wireMultiPick(root,async f=>{let buf=null,pages=null,error=null;
    try{buf=await readBuf(f);pages=await pdfPageCount(buf)}
    catch(e){/* AUD-010's single re-read for a transient failure; a second
      failure is RECORDED, never papered over — v1.3.5 removed the old
      `buf=new Uint8Array(0)` fallback, which made the merge silently
      drop the file (audit #1 Issue 6: no silent omissions). */
      try{buf=await readBuf(f);pages=await pdfPageCount(buf)}catch(e2){error="Could not be read — pick it again, or choose it through the Files app."}}
    mp.files.push({file:f,buf:buf,pages:pages,error:error});mp.render()});
  const mergeProg=createProgress(s);
  root.querySelector("[data-go]").addEventListener("click",async()=>{
    const usable=mp.files.filter(f=>f.buf&&!f.error);
    if(usable.length<2){statusBox(s,"err","Add at least two readable PDFs to merge."+(mp.files.length-usable.length?" "+(mp.files.length-usable.length)+" file(s) could not be read and will be skipped.":""));return}
    const totalBytes=usable.reduce((a,f)=>a+f.file.size,0),totalPages=usable.reduce((a,f)=>a+(f.pages||0),0);
    const pre=await preflightSheet(workloadLimits("pdf-copy",{pages:totalPages,inputBytes:totalBytes}),"Merging "+usable.length+" PDFs");
    if(pre==="cancel"){statusBox(s,"info","Merge cancelled before it started — no file was downloaded.");return}
    const hv=beginHeavy("pdf-merge");
    if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    mergeProg.start({total:usable.length,unit:"files",stage:"Merging PDFs…",cancellable:true});
    const skipped=mp.files.filter(f=>!f.buf||f.error).map(f=>f.file.name);
    try{
      await libPdfLib();
      const out=await PDFDocument.create();
      let fi=0;
      for(const f of usable){
        if(mergeProg.cancelled())throw new Error("__cancelled__");
        const src=await PDFDocument.load(f.buf,{ignoreEncryption:true});const pages=await out.copyPages(src,src.getPageIndices());pages.forEach(p=>out.addPage(p));
        fi++;mergeProg.update(fi,"Merging PDFs — added "+esc(f.file.name));
        await uiYield();
      }
      if(mergeProg.cancelled())throw new Error("__cancelled__");
      mergeProg.indeterminate("Saving the merged PDF…");
      const bytes=await out.save({useObjectStreams:true});
      mergeProg.done();
      download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Merged "+usable.length+" PDFs into "+out.getPageCount()+" pages ("+fmtBytes(bytes.length)+")."+(skipped.length?" Skipped (could not be read): "+skipped.map(esc).join(", ")+".":""));
    }catch(e){mergeProg.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Merge cancelled — no file was downloaded.");else statusBox(s,"err","Merge failed: "+esc(e.message||e))}
    finally{endHeavy(hv)}
  });
  const hf=takeHandoff("merge");if(hf){(async()=>{const buf=await readBuf(hf);mp.files.push({file:hf,buf,pages:await pdfPageCount(buf).catch(()=>null)});mp.render()})()}
};

/* ============ Split PDF ============ */
function parseRanges(str,total){
  const pages=new Set();
  str.split(",").forEach(part=>{part=part.trim();if(!part)return;
    const m=part.match(/^(\d+)\s*-\s*(\d+)$/);if(m){let a=+m[1],b=+m[2];if(a>b)[a,b]=[b,a];for(let i=a;i<=b;i++)if(i>=1&&i<=total)pages.add(i)}
    else{const n=parseInt(part,10);if(n>=1&&n<=total)pages.add(n)}});
  return [...pages].sort((a,b)=>a-b);
}
RENDER["split"]=function(root){
  root.innerHTML='<div class="panel">'+pickPanelHTML(".pdf,application/pdf","Choose a PDF")
    +'<div data-opts class="hidden"><div class="statgrid"><div class="stat"><b data-pages>—</b><span>pages</span></div><div class="stat"><b data-size>—</b><span>file size</span></div></div>'
    +'<label class="f">Mode</label><select data-mode><option value="extract">Extract selected pages into one PDF</option><option value="ranges">One PDF per range (ZIP)</option><option value="each">One PDF per page (ZIP)</option></select>'
    +'<div data-rangewrap><label class="f">Pages / ranges</label><input type="text" data-range placeholder="e.g. 1-3, 5, 8-10"><p class="kbd-note">For “one PDF per range”, each comma-separated part becomes its own file.</p></div>'
    +outNameRow("Split_PDF","pdf")
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Split PDF</button></div></div>'
    +'<div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");let file=null,buf=null,total=0;
  const setF=async f=>{file=f;try{buf=await readBuf(f);total=await pdfPageCount(buf);root.querySelector("[data-pages]").textContent=total;root.querySelector("[data-size]").textContent=fmtBytes(f.size);root.querySelector("[data-opts]").classList.remove("hidden");statusBox(s,"ok","Loaded "+esc(f.name)+".")}catch(e){statusBox(s,"err",/doesn't look like a PDF/.test(e.message||"")?esc(e.message):"Could not open this PDF — it may be password-protected. Unlock it first.")}};
  wirePick(root,setF);
  root.querySelector("[data-mode]").addEventListener("change",e=>{root.querySelector("[data-rangewrap]").classList.toggle("hidden",e.target.value==="each")});
  const splitProg=createProgress(s);
  root.querySelector("[data-go]").addEventListener("click",async()=>{
    if(!buf){statusBox(s,"err","Choose a PDF first.");return}
    const mode=root.querySelector("[data-mode]").value;const rangeStr=root.querySelector("[data-range]").value;
    /* v1.3.5 (audit #1 Issues 5+6): preflight + one-heavy-job guard, like
       the other PDF tools. `total` is the page count from file load. */
    const pre=await preflightSheet(workloadLimits("pdf-copy",{pages:total,inputBytes:buf.length}),"Splitting a "+total+"-page PDF");
    if(pre==="cancel"){statusBox(s,"info","Split cancelled before it started — no file was downloaded.");return}
    const hv=beginHeavy("pdf-split");
    if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    splitProg.start({stage:"Splitting…"});
    try{
      const src=await PDFDocument.load(buf,{ignoreEncryption:true});
      async function makePdf(pageNums){const d=await PDFDocument.create();const ps=await d.copyPages(src,pageNums.map(n=>n-1));ps.forEach(p=>d.addPage(p));return new Blob([await d.save()],{type:"application/pdf"})}
      if(mode==="extract"){
        const pages=parseRanges(rangeStr,total);if(!pages.length){splitProg.fail();statusBox(s,"err","Enter at least one valid page, e.g. 1-3, 5.");return}
        splitProg.indeterminate("Extracting "+pages.length+" pages into one PDF…");
        download(await makePdf(pages),outName(root,"pdf"));splitProg.done();statusBox(s,"ok","Extracted "+pages.length+" pages into one PDF.");
      }else if(mode==="ranges"){
        const parts=rangeStr.split(",").map(x=>x.trim()).filter(Boolean);if(!parts.length){splitProg.fail();statusBox(s,"err","Enter ranges, e.g. 1-3, 4-6.");return}
        splitProg.start({total:parts.length,unit:"ranges",stage:"Splitting by ranges…",cancellable:true});
        const zip=new MiniZip();let n=0,doneParts=0;
        for(const part of parts){
          if(splitProg.cancelled())throw new Error("__cancelled__");
          const pages=parseRanges(part,total);doneParts++;
          if(!pages.length){splitProg.update(doneParts);continue}
          n++;zip.file("Part_"+n+"_pages_"+part.replace(/[^\d-]/g,"")+".pdf",await (await makePdf(pages)).arrayBuffer());
          splitProg.update(doneParts,"Splitting by ranges — part "+n+" done");
          await uiYield();
        }
        if(!n){splitProg.fail();statusBox(s,"err","No valid pages in those ranges.");return}
        splitProg.indeterminate("Packing the ZIP…");
        download(await zip.generateAsync(),smartName("Split_PDF_Parts","zip"));splitProg.done();statusBox(s,"ok","Created "+n+" PDFs in a ZIP.");
      }else{
        splitProg.start({total:total,unit:"pages",stage:"Splitting into single pages…",cancellable:true});
        const zip=new MiniZip();
        for(let i=1;i<=total;i++){
          if(splitProg.cancelled())throw new Error("__cancelled__");
          zip.file("Page_"+String(i).padStart(3,"0")+".pdf",await (await makePdf([i])).arrayBuffer());
          splitProg.update(i,"Splitting into single pages — page "+i+" done");
          await uiYield();
        }
        splitProg.indeterminate("Packing the ZIP…");
        download(await zip.generateAsync(),smartName("Split_PDF_Pages","zip"));splitProg.done();statusBox(s,"ok","Split into "+total+" single-page PDFs (ZIP).");
      }
    }catch(e){splitProg.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Split cancelled — no file was downloaded.");else statusBox(s,"err","Split failed: "+esc(e.message||e))}
    finally{endHeavy(hv)}
  });
  const hf=takeHandoff("split");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;setF(hf)}
};

/* ============ Compress PDF ============ */
/* Render ONE pdf.js page to JPEG bytes. The page is released
   (page.cleanup()) as soon as the render is encoded, so a 500-page job
   never holds 500 rendered pages — the v1.3.4 crash held every page's
   canvas + JPEG in pdf-lib until save(). The caller owns the returned
   bytes and must embed them promptly (batched path) or release them. */
async function renderPageToJpeg(pdf,pageNo,dpi,quality){
  const page=await pdf.getPage(pageNo);
  try{
    const vp1=page.getViewport({scale:1});
    const vp=page.getViewport({scale:dpi/72});
    const cv=document.createElement("canvas");cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
    try{
      /* JPEG has no alpha channel: pdf.js renders onto a transparent
         canvas, and encoding that straight to JPEG composites the
         transparent areas onto BLACK (AUD-004 — a page with no painted
         background came out black). Fill opaque white first, exactly
         as the PDF-to-Image tool's JPEG path already did, so pages
         keep their white paper look. */
      const cx=cv.getContext("2d");cx.fillStyle="#ffffff";cx.fillRect(0,0,cv.width,cv.height);
      await page.render({canvas:cv,viewport:vp,annotationMode:0}).promise;
      const blob=await new Promise(r=>cv.toBlob(r,"image/jpeg",quality));
      if(!blob)throw new Error("Page "+pageNo+" could not be encoded as an image on this device — try a lower compression level or fewer pages at a time.");
      return {bytes:new Uint8Array(await blob.arrayBuffer()),w:vp1.width,h:vp1.height};
    }finally{releaseCanvas(cv)} /* released on success AND on render failure, before the next page */
  }finally{try{page.cleanup()}catch(e){}} /* pdf.js page resources freed per page, not at document destroy */
}
/* The render loop shared by every rasterizing path. `opts`:
   safeMode (smaller batches), batchPages (0 = one pdf-lib document for
   the whole file), isCancelled() (checked before each page and before
   the final save/concat), attemptLabel (e.g. "attempt 2 of 2").
   Batched mode (>100 pages, or >25 in Safe Mode): each batch is saved
   and released on its own, then the parts are concatenated with qpdf
   (streaming copy — pdf-lib never holds all pages at once, and the
   final save() spike of the old single-document path disappears). */
async function rasterizePdfWithDoc(pdf,dpi,quality,onProg,tok,opts){
  opts=opts||{};
  const total=pdf.numPages;
  const batchSize=opts.safeMode?(opts.batchPages||25):(total>100?(opts.batchPages||50):0);
  const cancelled=()=>{if(opts.isCancelled&&opts.isCancelled())throw new Error("__cancelled__");if(tok!=null&&opStale(tok))throw new Error("Cancelled — you left the tool, so the unfinished job was stopped and its memory released.")};
  if(!batchSize){
    const out=await PDFDocument.create();
    benchMark("render-start");
    for(let i=1;i<=total;i++){
      cancelled();
      const r=await renderPageToJpeg(pdf,i,dpi,quality);
      const img=await out.embedJpg(r.bytes);
      const pg=out.addPage([r.w,r.h]);pg.drawImage(img,{x:0,y:0,width:r.w,height:r.h});
      if(onProg)onProg(i,total,opts.attemptLabel);
      await uiYield(); /* keep the progress bar + Cancel responsive between pages */
    }
    benchMark("render-end");
    cancelled(); /* never start the synchronous save() after a cancel */
    benchMark("save-start");
    const saved=await out.save();
    benchMark("save-end");
    return saved;
  }
  const parts=[];
  let done=0;
  benchMark("render-start");
  for(let start=1;start<=total;start+=batchSize){
    cancelled();
    const end=Math.min(total,start+batchSize-1);
    const out=await PDFDocument.create();
    for(let i=start;i<=end;i++){
      cancelled();
      const r=await renderPageToJpeg(pdf,i,dpi,quality);
      const img=await out.embedJpg(r.bytes);
      const pg=out.addPage([r.w,r.h]);pg.drawImage(img,{x:0,y:0,width:r.w,height:r.h});
      done++;if(onProg)onProg(done,total,opts.attemptLabel);
      await uiYield();
    }
    benchMark("batch-save-start");
    parts.push(await out.save()); /* this batch's JPEGs are released with `out` */
    benchMark("batch-save-end");
  }
  benchMark("render-end");
  cancelled(); /* never start the concat after a cancel */
  benchMark("concat-start");
  const joined=await qpdfConcat(parts);
  benchMark("concat-end");
  return joined;
}
async function rasterizePdf(buf,dpi,quality,onProg,tok,opts){
  await libPdfJs();
  await libPdfLib();
  assertPdfBytes(buf);
  /* v1.3.5 (audit #1 Issue 1): no buf.slice() — the old code copied the
     whole input a second time before pdf.js saw it. The buffer is handed
     to pdf.js as-is; the caller must capture buf.length BEFORE this call
     (pdf.js may detach the buffer when it takes ownership) and must not
     use buf afterwards. */
  const pdf=await loadPdfDoc(buf);
  try{
    return await rasterizePdfWithDoc(pdf,dpi,quality,onProg,tok,opts);
  }finally{
    try{await pdf.destroy()}catch(e){} /* destroys the pdf.js document and its worker tasks */
  }
}
/* Sample-based Target estimation (v1.3.5, audit #1 Issue 1): the old
   ladder re-rendered the WHOLE document up to 9 times, highest DPI
   first. Now up to 5 sample pages spread across the document are
   rendered at each rung, highest first, and the full document is
   rendered ONCE at the best rung whose estimated size fits the target
   (mean sample JPEG bytes × pages + ~400 B/page of PDF overhead). If
   even the lowest rung is estimated over target, the lowest rung is
   still tried once — the result is then reported honestly as a miss.
   Small documents (≤10 pages) skip estimation: a full pass is cheaper
   than sampling them. */
async function estimateTargetRung(pdf,total,ladder,target,onStage){
  const n=Math.min(5,total),idx=[];
  for(let k=0;k<n;k++)idx.push(Math.min(total,Math.max(1,Math.round((k+0.5)*total/n))));
  const samples=[...new Set(idx)];
  for(let r=0;r<ladder.length;r++){
    const dpi=ladder[r][0],q=ladder[r][1];
    if(onStage)onStage("Estimating the best quality for your target size ("+dpi+" DPI sample)…");
    let sampleBytes=0;
    for(const pno of samples){
      const img=await renderPageToJpeg(pdf,pno,dpi,q);
      sampleBytes+=img.bytes.length;
      await uiYield();
    }
    const est=Math.ceil(sampleBytes/samples.length*total+total*400+2048);
    if(est<=target)return {rung:r,dpi:dpi,q:q,estimate:est};
  }
  const last=ladder[ladder.length-1];
  return {rung:ladder.length-1,dpi:last[0],q:last[1],estimate:null};
}
/* Target mode with ONE shared pdf.js document: estimate, one full pass,
   and at most ONE justified retry at the next lower rung. Never more
   than 2 full passes. Returns {bytes,note,attempts,estimate}. */
async function rasterizeTarget(buf,target,ladder,onProg,tok,opts){
  await libPdfJs();
  await libPdfLib();
  assertPdfBytes(buf);
  const pdf=await loadPdfDoc(buf);
  const total=pdf.numPages;
  try{
    let pick={rung:0,dpi:ladder[0][0],q:ladder[0][1],estimate:null};
    if(total>10){benchMark("estimate-start");pick=await estimateTargetRung(pdf,total,ladder,target,opts&&opts.onStage);benchMark("estimate-end")}
    let bytes=await rasterizePdfWithDoc(pdf,pick.dpi,pick.q,onProg,tok,Object.assign({},opts,{attemptLabel:null}));
    let note=pick.dpi+" DPI, quality "+Math.round(pick.q*100)+"%",attempts=1;
    if(bytes.length>target&&pick.rung+1<ladder.length){
      const dpi2=ladder[pick.rung+1][0],q2=ladder[pick.rung+1][1];
      bytes=await rasterizePdfWithDoc(pdf,dpi2,q2,onProg,tok,Object.assign({},opts,{attemptLabel:"attempt 2 of 2"}));
      note=dpi2+" DPI, quality "+Math.round(q2*100)+"%";
      attempts=2;
    }
    return {bytes:bytes,note:note,attempts:attempts,estimate:pick.estimate};
  }finally{
    try{await pdf.destroy()}catch(e){}
  }
}
RENDER["compress"]=function(root){
  root.innerHTML='<div class="panel">'+pickPanelHTML(".pdf,application/pdf","Choose a PDF")
    +'<div data-opts class="hidden"><label class="f">Compression</label><select data-mode>'
    +'<option value="light">Light — lossless tidy-up (keeps text sharp)</option>'
    +'<option value="balanced" selected>Balanced — 150 DPI images</option>'
    +'<option value="small">Small — 110 DPI images</option>'
    +'<option value="target">Target size…</option></select>'
    +'<div data-targetwrap class="hidden"><label class="f">Target size</label><div class="row"><select data-preset><option value="204800">200 KB</option><option value="512000">500 KB</option><option value="1048576">1 MB</option><option value="2097152">2 MB</option><option value="custom">Custom…</option></select><span data-customwrap class="hidden" style="display:flex;gap:6px;align-items:center"><input type="number" data-customkb min="30" placeholder="KB" style="flex:1"><span>KB</span></span></div>'
    +'<p class="kbd-note">Re-renders pages as images until the file fits, trying higher quality first. Very small targets look softer.</p></div>'
    +outNameRow("Compressed_PDF","pdf")
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Compress PDF</button></div></div>'
    +'<div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");let buf=null,file=null;
  const setF=async f=>{file=f;buf=await readBuf(f);try{assertPdfBytes(buf)}catch(e){buf=null;statusBox(s,"err",esc(e.message));return}root.querySelector("[data-opts]").classList.remove("hidden");statusBox(s,"ok","Loaded "+esc(f.name)+" ("+fmtBytes(f.size)+").")};
  wirePick(root,setF);
  const modeSel=root.querySelector("[data-mode]"),presetSel=root.querySelector("[data-preset]");
  /* v1.3.4 Stage 5: the compression mode opens with the central
     default from Settings → Tool Preferences (balanced when unset). */
  if(typeof getPdfCompressDefault==="function"){modeSel.value=getPdfCompressDefault();root.querySelector("[data-targetwrap]").classList.toggle("hidden",modeSel.value!=="target")}
  modeSel.addEventListener("change",()=>root.querySelector("[data-targetwrap]").classList.toggle("hidden",modeSel.value!=="target"));
  presetSel.addEventListener("change",()=>root.querySelector("[data-customwrap]").classList.toggle("hidden",presetSel.value!=="custom"));
  root.querySelector("[data-go]").addEventListener("click",async()=>{
    if(!buf){statusBox(s,"err","Choose a PDF first.");return}
    /* v1.3.5 (audit #1 Issue 1): capture the input size NOW. The raster
       paths hand buf to pdf.js, which may detach the buffer when it
       takes ownership — buf.length after that reads 0. */
    const inLen=buf.length;
    const prog=createProgress(s);
    /* AUD-002: the Light and already-under-target paths below call
       PDFDocument.load() directly. In a fresh session where Compress is
       the FIRST tool opened, pdf-lib may not have loaded yet (the
       openTool preload is best-effort), so PDFDocument was undefined
       and Light mode crashed. Load it here, before every path. */
    try{await libPdfLib()}catch(e){prog.fail();statusBox(s,"err","Compression failed: "+esc(e.message||e));return}
    /* v1.3.5 (audit #1 Issues 5+6): preflight BEFORE the heavy job
       starts, from real numbers — page count + first-page size from one
       pdf-lib parse (no rendering). A cancelled preflight costs nothing. */
    let pages=0,pw=612,ph=792;
    try{const d=await PDFDocument.load(buf,{ignoreEncryption:true});pages=d.getPageCount();const sz=d.getPage(0).getSize();pw=sz.width;ph=sz.height}catch(e){pages=0}
    benchMark("parse-done");
    const mode=modeSel.value;
    const dpiFor=mode==="balanced"?150:mode==="small"?110:200;
    const limits=workloadLimits("pdf-raster",{pages:pages||1,dpi:dpiFor,pageWpt:pw,pageHpt:ph,inputBytes:inLen});
    const pre=await preflightSheet(limits,"Compressing "+(file?file.name:"this PDF"));
    benchMark("preflight-done");
    if(pre==="cancel"){statusBox(s,"info","Compression cancelled before it started — no file was downloaded.");return}
    const safeMode=pre==="safe";
    const hv=beginHeavy("pdf-compress");
    if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    const tok=opToken();
    prog.start({stage:"Compressing…",cancellable:true});
    const onProg=(i,n,label)=>{prog.setTotal(n);prog.update(i,"Rendering page "+i+" of "+n+(label?" ("+label+")":"")+"…");if(prog.cancelled())throw new Error("__cancelled__")};
    try{
      let bytes=null,note="",targetInfo=null;
      if(mode==="light"){prog.indeterminate("Applying lossless tidy-up…");
        const d=await PDFDocument.load(buf,{ignoreEncryption:true});benchMark("save-start");bytes=await d.save({useObjectStreams:true});benchMark("save-end");note="lossless tidy-up";
      }else if(mode==="balanced"||mode==="small"){
        const dpi=mode==="balanced"?150:110,q=mode==="balanced"?0.75:0.6;
        bytes=await rasterizePdf(buf,dpi,q,onProg,tok,{safeMode:safeMode,isCancelled:()=>prog.cancelled()});note=dpi+" DPI, quality "+Math.round(q*100)+"%";
      }else{
        let target=Number(presetSel.value);if(presetSel.value==="custom")target=(Number(root.querySelector("[data-customkb]").value)||200)*1024;
        if(inLen<=target){const d=await PDFDocument.load(buf,{ignoreEncryption:true});bytes=await d.save({useObjectStreams:true});note="already under target — applied lossless tidy-up"}
        else{
          /* v1.3.5: sample-based estimation + at most 2 full passes
             (was: up to 9 full passes, highest DPI first). */
          const ladder=[[200,0.82],[170,0.76],[150,0.7],[130,0.64],[110,0.58],[96,0.52],[80,0.47],[72,0.42],[60,0.36]];
          targetInfo=await rasterizeTarget(buf,target,ladder,onProg,tok,{safeMode:safeMode,isCancelled:()=>prog.cancelled(),onStage:t=>prog.stage(t)});
          bytes=targetInfo.bytes;note=targetInfo.note;
        }
        prog.done();
        const pct=Math.round((1-bytes.length/inLen)*100);
        download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
        statusBox(s,bytes.length<=target?"ok":"info","Done: "+fmtBytes(inLen)+" → <b>"+fmtBytes(bytes.length)+"</b> ("+pct+"% smaller, "+note+")."+(bytes.length<=target?" Target met.":(targetInfo&&targetInfo.attempts>1?" Even the lowest setting could not reach the target after "+targetInfo.attempts+" passes — this is the smallest version produced.":" Even the lowest setting could not reach the target — this is the smallest version produced."))+(targetInfo&&targetInfo.estimate?" (Estimated "+fmtBytes(targetInfo.estimate)+" before rendering.)":""));
        return;
      }
      prog.done();const pct=Math.round((1-bytes.length/inLen)*100);
      download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Done: "+fmtBytes(inLen)+" → <b>"+fmtBytes(bytes.length)+"</b> ("+pct+"% change, "+note+")."+(safeMode?" Safe Mode was on — same quality, steadier pace.":""));
    }catch(e){prog.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Compression cancelled — no file was downloaded.");else statusBox(s,"err","Compression failed: "+esc(e.message||e))}
    finally{endHeavy(hv)}
  });
  const hf=takeHandoff("compress");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;setF(hf)}
};

/* ============ PDF to Image ============ */
RENDER["pdf-images"]=function(root){
  root.innerHTML='<div class="panel">'+pickPanelHTML(".pdf,application/pdf","Choose a PDF")
    +'<div data-opts class="hidden"><div class="row"><div><label class="f">Format</label><select data-fmt><option value="jpeg">JPG</option><option value="png">PNG</option></select></div>'
    +'<div><label class="f">Resolution</label><select data-dpi><option value="72">72 DPI (screen)</option><option value="150" selected>150 DPI</option><option value="200">200 DPI</option><option value="300">300 DPI (print)</option></select></div>'
    +'<div><label class="f">JPG quality</label><input type="number" data-q min="10" max="100" value="88"></div></div>'
    +'<label class="f">Pages (blank = all)</label><input type="text" data-range placeholder="e.g. 1-3, 5">'
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Convert pages</button></div>'
    +'<div data-results></div></div>'
    +'<div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");let buf=null;const resultUrls=[];
  onToolCleanup(()=>{resultUrls.forEach(u=>URL.revokeObjectURL(u))});
  const setF=async f=>{buf=await readBuf(f);try{assertPdfBytes(buf)}catch(e){buf=null;statusBox(s,"err",esc(e.message));return}root.querySelector("[data-opts]").classList.remove("hidden");statusBox(s,"ok","Loaded "+esc(f.name)+".")};
  wirePick(root,setF);
  root.querySelector("[data-go]").addEventListener("click",async()=>{
    if(!buf){statusBox(s,"err","Choose a PDF first.");return}
    const hv=beginHeavy("pdf-images");
    if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    const prog=createProgress(s),res=root.querySelector("[data-results]");
    prog.start({stage:"Converting pages…",unit:"pages",cancellable:true});res.innerHTML="";
    let pdf=null;
    try{
      await libPdfJs();
      /* v1.3.5 (audit #1 Issue 1): no buf.slice() — see rasterizePdf. */
      assertPdfBytes(buf);pdf=await loadPdfDoc(buf);
      const total=pdf.numPages;
      const rangeStr=root.querySelector("[data-range]").value.trim();
      const pages=rangeStr?parseRanges(rangeStr,total):Array.from({length:total},(_,i)=>i+1);
      if(!pages.length){statusBox(s,"err","No valid pages selected.");prog.fail();return}
      const dpi=Number(root.querySelector("[data-dpi]").value);
      const vp0=(await pdf.getPage(pages[0])).getViewport({scale:1});
      const pre=await preflightSheet(workloadLimits("pdf-raster",{pages:pages.length,dpi:dpi,pageWpt:vp0.width,pageHpt:vp0.height,inputBytes:buf.length}),"Converting "+pages.length+" page(s) to images");
      if(pre==="cancel"){prog.fail();statusBox(s,"info","Conversion cancelled before it started — nothing was downloaded.");return}
      prog.setTotal(pages.length);
      const fmt=root.querySelector("[data-fmt]").value,q=Math.min(100,Math.max(10,Number(root.querySelector("[data-q]").value)||88))/100;
      const zip=new MiniZip();const ext=fmt==="jpeg"?"jpg":"png";let done=0;
      let grid='<div class="thumbs">';
      for(const pno of pages){
        if(prog.cancelled())throw new Error("__cancelled__");
        const page=await pdf.getPage(pno);const vp=page.getViewport({scale:dpi/72});
        const cv=document.createElement("canvas");cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
        try{
          const ctx=cv.getContext("2d");if(fmt==="jpeg"){ctx.fillStyle="#fff";ctx.fillRect(0,0,cv.width,cv.height)}
          await page.render({canvas:cv,viewport:vp,annotationMode:0}).promise;
          const blob=await new Promise(r=>cv.toBlob(r,"image/"+fmt,q));
          releaseCanvas(cv);
          const name="Page_"+String(pno).padStart(3,"0")+"."+ext;
          zip.file(name,blob);
          const url=URL.createObjectURL(blob);resultUrls.push(url);
          grid+='<div class="thumb"><img src="'+url+'" alt="Page '+pno+'"><div class="tbar"><span class="n">Page '+pno+'</span><a class="btn small" href="'+url+'" download="'+name+'">Save</a></div></div>';
        }finally{try{page.cleanup()}catch(e){}} /* v1.3.5: free each rendered page promptly */
        done++;prog.update(done,"Converting "+done+" of "+pages.length+" selected pages (page "+pno+")…");
        await uiYield();
      }
      grid+='</div>';
      res.innerHTML=grid+(pages.length>1?'<div style="margin-top:12px"><button class="btn primary block" data-zip>Download all as ZIP</button></div>':"");
      const zb=res.querySelector("[data-zip]");if(zb)zb.addEventListener("click",async()=>{download(await zip.generateAsync(),smartName("PDF_Pages","zip"))});
      prog.done();
      statusBox(s,"ok","Converted "+pages.length+" page(s) at "+dpi+" DPI.");
    }catch(e){prog.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Conversion cancelled — nothing was downloaded.");else statusBox(s,"err","Conversion failed: "+esc(e.message||e))}
    finally{if(pdf){try{await pdf.destroy()}catch(e){}}endHeavy(hv)}
  });
  const hf=takeHandoff("pdf-images");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;setF(hf)}
};

/* ============ Page numbers ============ */
RENDER["pagenumbers"]=function(root){
  root.innerHTML='<div class="panel">'+pickPanelHTML(".pdf,application/pdf","Choose a PDF")
    +'<div class="row"><div><label class="f">Position</label><select data-pos><option value="bc" selected>Bottom centre</option><option value="bl">Bottom left</option><option value="br">Bottom right</option><option value="tc">Top centre</option><option value="tl">Top left</option><option value="tr">Top right</option></select></div>'
    +'<div><label class="f">Format</label><select data-fmt><option value="n">1, 2, 3…</option><option value="page">Page 1, Page 2…</option><option value="nofn">1 / 12</option></select></div>'
    +'<div><label class="f">Start from</label><input type="number" data-start value="1" min="0"></div></div>'
    +outNameRow("Numbered_PDF","pdf")
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Add page numbers</button></div><div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");let buf=null;
  const setF=async f=>{buf=await readBuf(f);try{assertPdfBytes(buf)}catch(e){buf=null;statusBox(s,"err",esc(e.message));return}statusBox(s,"ok","Loaded "+esc(f.name)+".")};
  wirePick(root,setF);
  root.querySelector("[data-go]").addEventListener("click",async()=>{
    if(!buf){statusBox(s,"err","Choose a PDF first.");return}
    /* v1.3.5 (audit #1 Issue 6): Page Numbers had no progress, no Cancel
       and no heavy-job guard at all — a 500-page file froze the UI with
       no way out. It now gets all three, plus a preflight. */
    let total=0;
    try{await libPdfLib();const d=await PDFDocument.load(buf,{ignoreEncryption:true});total=d.getPageCount()}catch(e){statusBox(s,"err","Could not open this PDF — it may be password-protected. Unlock it first.");return}
    const pre=await preflightSheet(workloadLimits("pdf-copy",{pages:total,inputBytes:buf.length}),"Adding page numbers to "+total+" pages");
    if(pre==="cancel"){statusBox(s,"info","Cancelled before it started — no file was downloaded.");return}
    const hv=beginHeavy("pdf-pagenumbers");
    if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    const prog=createProgress(s);prog.start({total:total,unit:"pages",stage:"Adding page numbers…",cancellable:true});
    try{
      await libPdfLib();
      const doc=await PDFDocument.load(buf,{ignoreEncryption:true});
      const font=await doc.embedFont(StandardFonts.Helvetica);
      const pages=doc.getPages();const start=Number(root.querySelector("[data-start]").value)||1;
      const pos=root.querySelector("[data-pos]").value,fmt=root.querySelector("[data-fmt]").value;
      for(let i=0;i<pages.length;i++){
        if(prog.cancelled())throw new Error("__cancelled__");
        const pg=pages[i];
        const n=start+i;let label=fmt==="page"?"Page "+n:fmt==="nofn"?n+" / "+(start+pages.length-1):String(n);
        const {width,height}=pg.getSize();const tw=font.widthOfTextAtSize(label,10);
        /* AUD-010: pdf-lib draws in the page's RAW coordinate space, but
           the viewer rotates the whole page by its /Rotate angle for
           display — so on a rotated page the old code put the number on
           the wrong edge, lying sideways. Compute the wanted position in
           VISUAL space (dimensions swapped for 90°/270°), map that point
           back into raw space, and rotate the text by the page angle so
           it reads upright at the chosen visual position. Unrotated
           pages (angle 0) follow exactly the old path. */
        const rot=(((pg.getRotation().angle||0)%360)+360)%360;
        const vw=rot%180===0?width:height, vh=rot%180===0?height:width;
        const xv=pos.endsWith("l")?28:pos.endsWith("r")?vw-28-tw:(vw-tw)/2;
        const yv=pos.startsWith("t")?vh-20:18;
        let x,y;
        if(rot===90){x=width-yv;y=xv}
        else if(rot===180){x=width-xv;y=height-yv}
        else if(rot===270){x=yv;y=height-xv}
        else{x=xv;y=yv}
        pg.drawText(label,{x,y,size:10,font,color:rgb(0.35,0.33,0.3),rotate:degrees(rot)});
        prog.update(i+1,"Adding page numbers — "+(i+1)+" of "+pages.length+"…");
        await uiYield();
      }
      if(prog.cancelled())throw new Error("__cancelled__");
      prog.indeterminate("Saving the numbered PDF…");
      const bytes=await doc.save();prog.done();download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Numbered "+pages.length+" pages.");
    }catch(e){prog.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Cancelled — no file was downloaded.");else statusBox(s,"err","Failed: "+esc(e.message||e))}
    finally{endHeavy(hv)}
  });
  const hf=takeHandoff("pagenumbers");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;setF(hf)}
};

/* ============ Protect PDF ============ */
RENDER["protect"]=function(root){
  root.innerHTML='<div class="panel">'+pickPanelHTML(".pdf,application/pdf","Choose a PDF")
    +'<div class="row"><div><label class="f">Set password</label><input type="password" data-pw autocomplete="new-password"></div>'
    +'<div><label class="f">Confirm password</label><input type="password" data-pw2 autocomplete="new-password"></div></div>'
    +'<p class="kbd-note">256-bit AES encryption via the qpdf engine, running entirely on this device. The password is never stored or sent anywhere — if you forget it, the file cannot be opened.</p>'
    +outNameRow("Protected_PDF","pdf")
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Protect PDF</button></div><div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");let buf=null;
  const setF=async f=>{buf=await readBuf(f);try{assertPdfBytes(buf)}catch(e){buf=null;statusBox(s,"err",esc(e.message));return}statusBox(s,"ok","Loaded "+esc(f.name)+".")};
  wirePick(root,setF);
  root.querySelector("[data-go]").addEventListener("click",async()=>{
    if(!buf){statusBox(s,"err","Choose a PDF first.");return}
    const pw=root.querySelector("[data-pw]").value,pw2=root.querySelector("[data-pw2]").value;
    if(!pw){statusBox(s,"err","Enter a password.");return}
    if(pw!==pw2){statusBox(s,"err","The two passwords do not match.");return}
    const goBtn=root.querySelector("[data-go]");goBtn.disabled=true;
    const hv=beginHeavy("pdf-protect");
    if(!hv){goBtn.disabled=false;statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    const protProg=createProgress(s);protProg.start({stage:"Encrypting on this device…"});protProg.indeterminate("Encrypting on this device (256-bit AES, qpdf engine)…");
    try{
      const out=await qpdfRun(["--encrypt",pw,pw,"256","--","/in.pdf","/out.pdf"],buf);
      /* Never claim success on an unencrypted file: the output must carry
         an /Encrypt dictionary before it is offered as a download. */
      if(!new TextDecoder("latin1").decode(out).includes("/Encrypt"))throw new Error("qpdf finished but the output is not encrypted, so no file was saved. Try again, or re-save the PDF with another tool first.");
      protProg.done();
      download(new Blob([out],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Protected PDF ready ("+fmtBytes(out.length)+") — verified encrypted (256-bit AES). Test it opens with your password before sharing.");
    }catch(e){protProg.fail();statusBox(s,"err","Encryption failed: "+esc(e.message||e))}
    finally{endHeavy(hv);goBtn.disabled=false}
  });
  const hf=takeHandoff("protect");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;setF(hf)}
};

/* ============ Unlock PDF ============ */
RENDER["unlock"]=function(root){
  root.innerHTML='<div class="panel">'+pickPanelHTML(".pdf,application/pdf","Choose a PDF")
    +'<div data-pwwrap class="hidden"><label class="f">Open password (only if the PDF asks for one)</label><input type="password" data-pw autocomplete="off"><p class="kbd-note">Never guesses or brute-forces passwords — enter the correct password once.</p></div>'
    +outNameRow("Unlocked_PDF","pdf")
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Unlock PDF</button></div><div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");let buf=null;
  const setF=async f=>{buf=await readBuf(f);try{assertPdfBytes(buf)}catch(e){buf=null;statusBox(s,"err",esc(e.message));return}statusBox(s,"ok","Loaded "+esc(f.name)+". Tap Unlock — a password box appears only if needed.")};
  wirePick(root,setF);
  root.querySelector("[data-go]").addEventListener("click",async()=>{
    if(!buf){statusBox(s,"err","Choose a PDF first.");return}
    const goBtn=root.querySelector("[data-go]");goBtn.disabled=true;
    const hv=beginHeavy("pdf-unlock");
    if(!hv){goBtn.disabled=false;statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    try{
      await libPdfLib();
      const doc=await PDFDocument.load(buf); // throws if user-password protected
      const bytes=await doc.save();
      download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Unlocked copy saved — print / copy / edit restrictions removed ("+fmtBytes(bytes.length)+").");
      goBtn.disabled=false;endHeavy(hv);
      return;
    }catch(e){/* encrypted: fall through to qpdf below */}
    const pw=root.querySelector("[data-pw]").value;
    const unlProg=createProgress(s);
    if(!pw){
      /* AUD-010: owner-restricted PDFs whose USER password is empty
         also make pdf-lib throw above — but they need no password at
         all: qpdf --decrypt with no password removes the encryption
         and the restrictions. The old flow demanded a password the
         user does not have (the box rejects an empty entry by looping
         back here), so such files could never be unlocked. Try the
         no-password decrypt FIRST; only if qpdf refuses (a real user
         password exists) is the password box shown. Verified against a
         synthetic QPDF fixture: empty user password + owner password +
         print/modify/extract restrictions — decrypts with no password,
         and a wrong password still fails. */
      unlProg.start({stage:"Unlocking on this device…"});unlProg.indeterminate("Unlocking on this device (qpdf engine)…");
      try{
        const out=await qpdfRun(["--decrypt","/in.pdf","/out.pdf"],buf);
        unlProg.done();
        download(new Blob([out],{type:"application/pdf"}),outName(root,"pdf"));
        statusBox(s,"ok","Unlocked copy saved — empty open password and owner restrictions removed ("+fmtBytes(out.length)+").");
        goBtn.disabled=false;endHeavy(hv);
        return;
      }catch(e){unlProg.fail();root.querySelector("[data-pwwrap]").classList.remove("hidden");statusBox(s,"info","This PDF needs its open password. Enter it above and tap Unlock again.");goBtn.disabled=false;endHeavy(hv);return}
    }
    unlProg.start({stage:"Unlocking on this device…"});unlProg.indeterminate("Unlocking on this device (qpdf engine)…");
    try{
      const out=await qpdfRun(["--password="+pw,"--decrypt","/in.pdf","/out.pdf"],buf);
      unlProg.done();
      download(new Blob([out],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Unlocked copy saved ("+fmtBytes(out.length)+").");
    }catch(e){unlProg.fail();statusBox(s,"err","Unlock failed: "+esc(e.message||e))}
    endHeavy(hv);goBtn.disabled=false;
  });
  const hf=takeHandoff("unlock");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;setF(hf)}
};
