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
  wireMultiPick(root,async f=>{let buf=null,pages=null;try{buf=await readBuf(f);pages=await pdfPageCount(buf)}catch(e){}if(!buf){try{buf=await readBuf(f)}catch(e){buf=new Uint8Array(0)}}mp.files.push({file:f,buf,pages});mp.render()});
  const mergeProg=createProgress(s);
  root.querySelector("[data-go]").addEventListener("click",async()=>{
    if(mp.files.length<2){statusBox(s,"err","Add at least two PDFs to merge.");return}
    mergeProg.start({total:mp.files.length,unit:"files",stage:"Merging PDFs…",cancellable:true});
    try{
      await libPdfLib();
      const out=await PDFDocument.create();
      let fi=0;
      for(const f of mp.files){
        if(mergeProg.cancelled())throw new Error("__cancelled__");
        const src=await PDFDocument.load(f.buf,{ignoreEncryption:true});const pages=await out.copyPages(src,src.getPageIndices());pages.forEach(p=>out.addPage(p));
        fi++;mergeProg.update(fi,"Merging PDFs — added "+esc(f.file.name));
        await uiYield();
      }
      mergeProg.indeterminate("Saving the merged PDF…");
      const bytes=await out.save({useObjectStreams:true});
      mergeProg.done();
      download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Merged "+mp.files.length+" PDFs into "+out.getPageCount()+" pages ("+fmtBytes(bytes.length)+").");
    }catch(e){mergeProg.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Merge cancelled — no file was downloaded.");else statusBox(s,"err","Merge failed: "+esc(e.message||e))}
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
    splitProg.start({stage:"Splitting…"});
    try{
      const src=await PDFDocument.load(buf);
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
  });
  const hf=takeHandoff("split");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;setF(hf)}
};

/* ============ Compress PDF ============ */
async function rasterizePdf(buf,dpi,quality,onProg,tok){
  await libPdfJs();
  await libPdfLib();
  assertPdfBytes(buf);const pdf=await loadPdfDoc(buf.slice());
  const out=await PDFDocument.create();
  try{
    for(let i=1;i<=pdf.numPages;i++){
      if(tok!=null&&opStale(tok))throw new Error("Cancelled — you left the tool, so the unfinished job was stopped and its memory released.");
      const page=await pdf.getPage(i);const vp1=page.getViewport({scale:1});
      const scale=dpi/72;const vp=page.getViewport({scale});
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
        if(!blob)throw new Error("Page "+i+" could not be encoded as an image on this device — try a lower compression level or fewer pages at a time.");
        const img=await out.embedJpg(await blob.arrayBuffer());
        const pg=out.addPage([vp1.width,vp1.height]);pg.drawImage(img,{x:0,y:0,width:vp1.width,height:vp1.height});
      }finally{releaseCanvas(cv)} /* released on success AND on render failure, before the next page */
      if(onProg)onProg(i,pdf.numPages);
    }
    return await out.save();
  }finally{
    try{await pdf.destroy()}catch(e){} /* destroys the pdf.js document and its worker tasks */
  }
}
RENDER["compress"]=function(root){
  root.innerHTML='<div class="panel">'+pickPanelHTML(".pdf,application/pdf","Choose a PDF")
    +'<div data-opts class="hidden"><label class="f">Compression</label><select data-mode>'
    +'<option value="light">Light — lossless tidy-up (keeps text sharp)</option>'
    +'<option value="balanced" selected>Balanced — rasterize at 150 DPI (lossy)</option>'
    +'<option value="small">Small — rasterize at 110 DPI (lossy)</option>'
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
    const mode=modeSel.value;
    if(mode!=="light"&&!window.confirm("This mode converts every page into a JPEG image. Selectable text, links, forms and fine details may be lost. Use Light for a non-rasterizing attempt. Continue?"))return;
    const hv=beginHeavy("pdf-compress");
    if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    const tok=opToken();
    const prog=createProgress(s);prog.start({stage:"Compressing…",cancellable:true});
    /* AUD-002: the Light and already-under-target paths below call
       PDFDocument.load() directly. In a fresh session where Compress is
       the FIRST tool opened, pdf-lib may not have loaded yet (the
       openTool preload is best-effort), so PDFDocument was undefined
       and Light mode crashed. Load it here, before every path. */
    try{await libPdfLib()}catch(e){prog.fail();statusBox(s,"err","Compression failed: "+esc(e.message||e));endHeavy(hv);return}
    const onProg=(i,n)=>{prog.setTotal(n);prog.update(i,"Rendering page "+i+" of "+n+"…");if(prog.cancelled())throw new Error("__cancelled__")};
    try{
      let bytes=null,note="";
      if(modeSel.value==="light"){prog.indeterminate("Applying lossless tidy-up…");
        const d=await PDFDocument.load(buf);bytes=await d.save({useObjectStreams:true});note="lossless tidy-up";
      }else if(modeSel.value==="balanced"||modeSel.value==="small"){
        const dpi=modeSel.value==="balanced"?150:110,q=modeSel.value==="balanced"?0.75:0.6;
        bytes=await rasterizePdf(buf,dpi,q,onProg,tok);note=dpi+" DPI, quality "+Math.round(q*100)+"%";
      }else{
        let target=Number(presetSel.value);if(presetSel.value==="custom")target=(Number(root.querySelector("[data-customkb]").value)||200)*1024;
        if(buf.length<=target){const d=await PDFDocument.load(buf,{ignoreEncryption:true});bytes=await d.save({useObjectStreams:true});note="already under target — applied lossless tidy-up"}
        else{
          const ladder=[[200,0.82],[170,0.76],[150,0.7],[130,0.64],[110,0.58],[96,0.52],[80,0.47],[72,0.42],[60,0.36]];
          for(const [dpi,q] of ladder){prog.stage("Trying "+dpi+" DPI, quality "+Math.round(q*100)+"%…");bytes=await rasterizePdf(buf,dpi,q,onProg,tok);note=dpi+" DPI, quality "+Math.round(q*100)+"%";if(bytes.length<=target)break}
        }
        if(bytes.length>=buf.length){bytes=buf;note="original retained — candidate was not smaller";}
        prog.done();
        const pct=Math.round((1-bytes.length/buf.length)*100);
        download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
        statusBox(s,bytes.length<=target?"ok":"info","Done: "+fmtBytes(buf.length)+" → <b>"+fmtBytes(bytes.length)+"</b> ("+pct+"% smaller, "+note+")."+(bytes.length<=target?" Target met.":" Even the lowest setting could not reach the target — this is the smallest version produced."));
        endHeavy(hv);
        return;
      }
      if(bytes.length>=buf.length){bytes=buf;note="original retained — candidate was not smaller";}
      prog.done();const pct=Math.round((1-bytes.length/buf.length)*100);
      download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Done: "+fmtBytes(buf.length)+" → <b>"+fmtBytes(bytes.length)+"</b> ("+pct+"% change, "+note+").");
    }catch(e){prog.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Compression cancelled — no file was downloaded.");else statusBox(s,"err","Compression failed: "+esc(e.message||e))}
    endHeavy(hv);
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
    try{
      await libPdfJs();
      assertPdfBytes(buf);const pdf=await loadPdfDoc(buf.slice());
      const total=pdf.numPages;
      const rangeStr=root.querySelector("[data-range]").value.trim();
      const pages=rangeStr?parseRanges(rangeStr,total):Array.from({length:total},(_,i)=>i+1);
      if(!pages.length){statusBox(s,"err","No valid pages selected.");prog.fail();endHeavy(hv);return}
      prog.setTotal(pages.length);
      const fmt=root.querySelector("[data-fmt]").value,dpi=Number(root.querySelector("[data-dpi]").value),q=Math.min(100,Math.max(10,Number(root.querySelector("[data-q]").value)||88))/100;
      const zip=new MiniZip();const ext=fmt==="jpeg"?"jpg":"png";let done=0;
      let grid='<div class="thumbs">';
      for(const pno of pages){
        if(prog.cancelled()){try{await pdf.destroy()}catch(e){}throw new Error("__cancelled__")}
        const page=await pdf.getPage(pno);const vp=page.getViewport({scale:dpi/72});
        const cv=document.createElement("canvas");cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
        const ctx=cv.getContext("2d");if(fmt==="jpeg"){ctx.fillStyle="#fff";ctx.fillRect(0,0,cv.width,cv.height)}
        await page.render({canvas:cv,viewport:vp,annotationMode:0}).promise;
        const blob=await new Promise(r=>cv.toBlob(r,"image/"+fmt,q));
        releaseCanvas(cv);
        const name="Page_"+String(pno).padStart(3,"0")+"."+ext;
        zip.file(name,blob);
        const url=URL.createObjectURL(blob);resultUrls.push(url);
        grid+='<div class="thumb"><img src="'+url+'" alt="Page '+pno+'"><div class="tbar"><span class="n">Page '+pno+'</span><a class="btn small" href="'+url+'" download="'+name+'">Save</a></div></div>';
        done++;prog.update(done,"Converting page "+pno+" of "+total+"…");
      }
      try{await pdf.destroy()}catch(e){}
      grid+='</div>';
      res.innerHTML=grid+(pages.length>1?'<div style="margin-top:12px"><button class="btn primary block" data-zip>Download all as ZIP</button></div>':"");
      const zb=res.querySelector("[data-zip]");if(zb)zb.addEventListener("click",async()=>{download(await zip.generateAsync(),smartName("PDF_Pages","zip"))});
      prog.done();
      statusBox(s,"ok","Converted "+pages.length+" page(s) at "+dpi+" DPI.");
    }catch(e){prog.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Conversion cancelled — nothing was downloaded.");else statusBox(s,"err","Conversion failed: "+esc(e.message||e))}
    endHeavy(hv);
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
    try{
      await libPdfLib();
      const doc=await PDFDocument.load(buf,{ignoreEncryption:true});
      const font=await doc.embedFont(StandardFonts.Helvetica);
      const pages=doc.getPages();const start=Number(root.querySelector("[data-start]").value)||1;
      const pos=root.querySelector("[data-pos]").value,fmt=root.querySelector("[data-fmt]").value;
      pages.forEach((pg,i)=>{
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
      });
      const bytes=await doc.save();download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Numbered "+pages.length+" pages.");
    }catch(e){statusBox(s,"err","Failed: "+esc(e.message||e))}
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
    goBtn.disabled=false;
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
    try{
      await libPdfLib();
      const doc=await PDFDocument.load(buf); // throws if user-password protected
      const bytes=await doc.save();
      download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Unlocked copy saved — print / copy / edit restrictions removed ("+fmtBytes(bytes.length)+").");
      goBtn.disabled=false;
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
        goBtn.disabled=false;
        return;
      }catch(e){unlProg.fail();root.querySelector("[data-pwwrap]").classList.remove("hidden");statusBox(s,"info","This PDF needs its open password. Enter it above and tap Unlock again.");goBtn.disabled=false;return}
    }
    unlProg.start({stage:"Unlocking on this device…"});unlProg.indeterminate("Unlocking on this device (qpdf engine)…");
    try{
      const out=await qpdfRun(["--password="+pw,"--decrypt","/in.pdf","/out.pdf"],buf);
      unlProg.done();
      download(new Blob([out],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Unlocked copy saved ("+fmtBytes(out.length)+").");
    }catch(e){unlProg.fail();statusBox(s,"err","Unlock failed: "+esc(e.message||e))}
    goBtn.disabled=false;
  });
  const hf=takeHandoff("unlock");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;setF(hf)}
};
