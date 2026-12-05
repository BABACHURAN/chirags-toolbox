"use strict";
/* Lazy tool module — PDF Signature (visual e-signature, NOT cryptographic).
   Loaded on demand by openTool(). Uses pdf-lib; signature is embedded as a
   transparent PNG so original text/vectors are preserved. */
RENDER["pdf-sign"]=function(root){
  root.innerHTML='<div class="panel"><p class="kbd-note" style="margin-top:0"><b>Visual signature only.</b> This stamps a picture of your signature onto the PDF. It is not a cryptographic digital signature and does not certify identity or detect later edits.</p>'
    +pickPanelHTML(".pdf,application/pdf","Choose a PDF")
    +'<div data-opts class="hidden">'
    +'<label class="f">Signature source</label><div class="seg" role="group" aria-label="Signature source"><button type="button" data-stab="draw" aria-pressed="true">Draw</button><button type="button" data-stab="upload" aria-pressed="false">Upload</button><button type="button" data-stab="type" aria-pressed="false">Type</button></div>'
    +'<div data-pane="draw"><canvas data-pad width="520" height="200" class="stage" style="width:100%;background:#fff" aria-label="Draw your signature here"></canvas>'
    +'<div class="row"><div><label class="f">Pen colour</label><select data-pencolor><option value="#111111">Black</option><option value="#1a3fae">Blue</option><option value="#b3261e">Red</option></select></div>'
    +'<div><label class="f">Pen thickness</label><input type="range" data-pensize min="1" max="8" value="3" aria-label="Pen thickness"></div></div>'
    +'<div class="row" style="margin-top:8px"><button class="btn" data-clearpad type="button">Clear drawing</button><button class="btn" data-usepad type="button">Use this signature</button></div></div>'
    +'<div data-pane="upload" class="hidden"><label class="f">Signature image (PNG with transparency works best)</label><input type="file" data-sigfile accept="image/*" aria-label="Choose signature image">'
    +'<label class="checkline"><input type="checkbox" data-whiterm> Remove near-white background</label>'
    +'<label class="f">White-removal threshold</label><input type="range" data-thresh min="180" max="254" value="235" aria-label="White removal threshold">'
    +'<div style="margin-top:8px"><button class="btn" data-useupload type="button">Use this signature</button></div></div>'
    +'<div data-pane="type" class="hidden"><label class="f">Your name / signature text</label><input type="text" data-typename placeholder="e.g. Chirag Jaiswal">'
    +'<label class="f">Style</label><select data-typefont><option value="cursive">Cursive (handwriting)</option><option value="serif">Serif</option><option value="sans">Plain</option></select>'
    +'<div style="margin-top:8px"><button class="btn" data-usetype type="button">Use this signature</button></div></div>'
    +'<div data-savedwrap></div>'
    +'<div data-placewrap class="hidden"><h3>Place on page</h3>'
    +'<p class="kbd-note">Tap or drag on the page preview to place / move the selected signature. Drag the corner of a placed signature with the size slider.</p>'
    +'<div class="row"><div><label class="f">Page</label><input type="number" data-page value="1" min="1"></div>'
    +'<div><label class="f">Signature width (pt)</label><input type="range" data-sigw min="40" max="320" value="160" aria-label="Signature width in points"></div></div>'
    +'<canvas data-stage width="300" height="200" class="stage" style="width:100%" aria-label="Page preview — tap to place signature"></canvas>'
    +'<div class="row" style="margin-top:10px"><button class="btn" data-undo type="button">Undo</button><button class="btn" data-redo type="button">Redo</button><button class="btn danger" data-delsel type="button">Delete selected</button></div>'
    +'<div data-plist class="filelist"></div>'
    +'<label class="checkline"><input type="checkbox" data-savesig> Save this signature on this device (only if you tick this — stored locally, never uploaded)</label>'
    +outNameRow("Signed_PDF","pdf")
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Apply signatures &amp; download</button></div></div>'
    +'</div><div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");const g=a=>root.querySelector("[data-"+a+"]");
  let buf=null,total=0,pdoc=null,sigCanvas=null,placements=[],selIdx=-1,hist=[],histPos=-1,tab="draw",drawing=false,lastPt=null,uploadImg=null;
  onToolCleanup(()=>{if(pdoc){try{pdoc.destroy()}catch(e){}pdoc=null}["pad","stage"].forEach(k=>{const c=g(k);if(c)releaseCanvas(c)});if(sigCanvas)releaseCanvas(sigCanvas)});
  function snapshot(){hist=hist.slice(0,histPos+1);hist.push(JSON.stringify(placements));if(hist.length>60)hist.shift();histPos=hist.length-1}
  function restore(json){placements=JSON.parse(json);selIdx=-1;renderList();drawStage()}
  g("undo").addEventListener("click",()=>{if(histPos>0){histPos--;restore(hist[histPos])}});
  g("redo").addEventListener("click",()=>{if(histPos<hist.length-1){histPos++;restore(hist[histPos])}});
  /* ---- draw pad ---- */
  const pad=g("pad"),pctx=pad.getContext("2d");pctx.lineCap="round";pctx.lineJoin="round";
  function padPos(e){const r=pad.getBoundingClientRect();return{x:(e.clientX-r.left)*pad.width/r.width,y:(e.clientY-r.top)*pad.height/r.height}}
  pad.addEventListener("pointerdown",e=>{e.preventDefault();pad.setPointerCapture(e.pointerId);drawing=true;lastPt=padPos(e);pctx.strokeStyle=g("pencolor").value;pctx.lineWidth=Number(g("pensize").value);pctx.beginPath();pctx.moveTo(lastPt.x,lastPt.y)});
  pad.addEventListener("pointermove",e=>{if(!drawing)return;const p=padPos(e);pctx.lineTo(p.x,p.y);pctx.stroke();lastPt=p});
  ["pointerup","pointercancel"].forEach(ev=>pad.addEventListener(ev,()=>{drawing=false}));
  g("clearpad").addEventListener("click",()=>{pctx.clearRect(0,0,pad.width,pad.height)});
  function trimCanvas(src){
    const c=src.getContext("2d",{willReadFrequently:true});const W=src.width,H=src.height;const d=c.getImageData(0,0,W,H).data;
    let minX=W,minY=H,maxX=-1,maxY=-1;
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){if(d[(y*W+x)*4+3]>8){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y}}
    if(maxX<0)return null;
    const padPx=6;minX=Math.max(0,minX-padPx);minY=Math.max(0,minY-padPx);maxX=Math.min(W-1,maxX+padPx);maxY=Math.min(H-1,maxY+padPx);
    const out=document.createElement("canvas");out.width=maxX-minX+1;out.height=maxY-minY+1;out.getContext("2d").drawImage(src,minX,minY,out.width,out.height,0,0,out.width,out.height);return out;
  }
  function setSig(canvas,note){
    if(!canvas){statusBox(s,"err","Nothing there yet — create a signature first.");return}
    if(sigCanvas)releaseCanvas(sigCanvas);
    sigCanvas=canvas;g("placewrap").classList.remove("hidden");
    statusBox(s,"ok",note||"Signature ready — tap the page preview to place it.");
    drawStage();
  }
  g("usepad").addEventListener("click",()=>setSig(trimCanvas(pad),"Drawn signature ready — tap the page preview to place it."));
  /* ---- upload ---- */
  g("sigfile").addEventListener("change",async()=>{const f=g("sigfile").files[0];if(!f)return;try{uploadImg=await decodeFullImage(f);statusBox(s,"ok","Image loaded. Tick white-removal if it has a white background, then tap “Use this signature”.")}catch(e){statusBox(s,"err","Could not read that image.")}finally{g("sigfile").value=""}});
  g("useupload").addEventListener("click",()=>{
    if(!uploadImg){statusBox(s,"err","Choose a signature image first.");return}
    const c=document.createElement("canvas");const maxW=900;const sc=Math.min(1,maxW/uploadImg.width);c.width=Math.round(uploadImg.width*sc);c.height=Math.round(uploadImg.height*sc);
    const cx=c.getContext("2d",{willReadFrequently:true});cx.drawImage(uploadImg,0,0,c.width,c.height);
    if(g("whiterm").checked){const th=Number(g("thresh").value);const id=cx.getImageData(0,0,c.width,c.height);const d=id.data;for(let i=0;i<d.length;i+=4){const lum=Math.min(d[i],d[i+1],d[i+2]);if(lum>=th)d[i+3]=0;else if(lum>th-40)d[i+3]=Math.round(d[i+3]*(th-lum)/40)}cx.putImageData(id,0,0)}
    setSig(trimCanvas(c),"Uploaded signature ready — tap the page preview to place it.");releaseCanvas(c);
  });
  /* ---- type ---- */
  g("usetype").addEventListener("click",()=>{
    const txt=g("typename").value.trim();if(!txt){statusBox(s,"err","Type your name first.");return}
    const fam=g("typefont").value==="cursive"?"'Segoe Script','Brush Script MT',cursive":g("typefont").value==="serif"?"Georgia,'Times New Roman',serif":"Arial,sans-serif";
    const c=document.createElement("canvas");c.width=900;c.height=220;const cx=c.getContext("2d");cx.font="110px "+fam;cx.fillStyle="#111111";cx.textBaseline="middle";cx.fillText(txt,20,115);
    setSig(trimCanvas(c),"Typed signature ready — tap the page preview to place it.");releaseCanvas(c);
  });
  /* ---- saved signature (explicit opt-in only) ---- */
  function renderSaved(){
    let saved=null;try{saved=localStorage.getItem("ptb-sig")}catch(e){}
    g("savedwrap").innerHTML=saved?'<div class="row" style="margin-top:10px"><button class="btn" data-usesaved type="button">Use saved signature</button><button class="btn danger" data-delsaved type="button">Delete saved signature</button></div>':"";
    const u=g("savedwrap").querySelector("[data-usesaved]"),d=g("savedwrap").querySelector("[data-delsaved]");
    if(u)u.addEventListener("click",()=>{const img=new Image();img.onload=()=>{const c=document.createElement("canvas");c.width=img.width;c.height=img.height;c.getContext("2d").drawImage(img,0,0);setSig(c,"Saved signature loaded — tap the page preview to place it.")};img.src=saved});
    if(d)d.addEventListener("click",()=>{try{localStorage.removeItem("ptb-sig")}catch(e){}renderSaved();statusBox(s,"info","Saved signature deleted from this device.")});
  }
  /* ---- tabs ---- */
  root.querySelectorAll("[data-stab]").forEach(b=>b.addEventListener("click",()=>{tab=b.dataset.stab;root.querySelectorAll("[data-stab]").forEach(x=>x.setAttribute("aria-pressed",x===b?"true":"false"));root.querySelectorAll("[data-pane]").forEach(p=>p.classList.toggle("hidden",p.dataset.pane!==tab))}));
  /* ---- file + stage ---- */
  const setF=async f=>{try{buf=await readBuf(f);await libPdfLib();total=await pdfPageCount(buf);g("opts").classList.remove("hidden");g("page").max=total;statusBox(s,"ok","Loaded "+esc(f.name)+" — "+total+" pages. Create a signature, then place it.");renderSaved();drawStage()}catch(e){statusBox(s,"err",/doesn't look like a PDF/.test(e.message||"")?esc(e.message):"Could not open this PDF — it may be password-protected. Unlock it first.")}};
  wirePick(root,setF);
  async function getDoc(){if(!pdoc){await libPdfJs();pdoc=await loadPdfDoc(buf.slice())}return pdoc}
  let stageScale=1,stagePageWH=[0,0];
  async function drawStage(){
    if(!buf||!sigCanvas&&!placements.length){}
    if(!buf)return;
    try{
      const doc=await getDoc();const pno=Math.min(total,Math.max(1,Number(g("page").value)||1));const page=await doc.getPage(pno);
      const vp1=page.getViewport({scale:1});stagePageWH=[vp1.width,vp1.height];
      stageScale=Math.min(560/vp1.width,1.5);const vp=page.getViewport({scale:stageScale});
      const cv=g("stage");cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
      const ctx=cv.getContext("2d");await page.render({canvas:cv,viewport:vp,annotationMode:0}).promise;
      placements.forEach((pl,i)=>{if(pl.page!==pno)return;const x=pl.x*stageScale,y=(stagePageWH[1]-pl.y-pl.h)*stageScale,w=pl.w*stageScale,h=pl.h*stageScale;
        if(sigCanvas)ctx.drawImage(sigCanvas,x,y,w,h);
        ctx.strokeStyle=i===selIdx?"#b3261e":"#111";ctx.lineWidth=i===selIdx?2.5:1.2;ctx.setLineDash(i===selIdx?[]:[5,4]);ctx.strokeRect(x,y,w,h);ctx.setLineDash([])});
    }catch(e){}
  }
  function renderList(){
    g("plist").innerHTML=placements.map((pl,i)=>'<div class="filerow'+(i===selIdx?" selected":"")+'" data-selpl="'+i+'"><span class="nm">Signature on page '+pl.page+' — '+Math.round(pl.w)+' × '+Math.round(pl.h)+' pt</span><button class="iconbtn" data-delpl="'+i+'" aria-label="Delete this signature"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>').join("")||'<p class="kbd-note">No signatures placed yet.</p>';
    g("plist").querySelectorAll("[data-selpl]").forEach(r=>r.addEventListener("click",e=>{if(e.target.closest("[data-delpl]"))return;selIdx=Number(r.dataset.selpl);g("page").value=placements[selIdx].page;g("sigw").value=placements[selIdx].w;renderList();drawStage()}));
    g("plist").querySelectorAll("[data-delpl]").forEach(b=>b.addEventListener("click",()=>{placements.splice(Number(b.dataset.delpl),1);selIdx=-1;snapshot();renderList();drawStage()}));
  }
  g("delsel").addEventListener("click",()=>{if(selIdx<0){statusBox(s,"info","Select a placed signature first (tap it in the list).");return}placements.splice(selIdx,1);selIdx=-1;snapshot();renderList();drawStage()});
  g("page").addEventListener("change",drawStage);
  g("sigw").addEventListener("input",()=>{if(selIdx>=0&&placements[selIdx]){const pl=placements[selIdx];pl.w=Number(g("sigw").value);pl.h=pl.w*sigCanvas.height/sigCanvas.width;drawStage()}});
  g("sigw").addEventListener("change",()=>{if(selIdx>=0)snapshot()});
  /* drag placement on stage */
  let dragPl=null,dragOff=null;
  function stagePt(e){const cv=g("stage");const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)*cv.width/r.width/stageScale,y:stagePageWH[1]-(e.clientY-r.top)*cv.height/r.height/stageScale}}
  g("stage").addEventListener("pointerdown",e=>{
    if(!buf)return;const pno=Math.min(total,Math.max(1,Number(g("page").value)||1));const pt=stagePt(e);
    let hit=-1;placements.forEach((pl,i)=>{if(pl.page===pno&&pt.x>=pl.x&&pt.x<=pl.x+pl.w&&pt.y>=pl.y&&pt.y<=pl.y+pl.h)hit=i});
    if(hit>=0){selIdx=hit;dragPl=placements[hit];dragOff={dx:pt.x-dragPl.x,dy:pt.y-dragPl.y}}
    else{
      if(!sigCanvas){statusBox(s,"info","Create a signature first (Draw, Upload or Type), then tap the page to place it.");return}
      const w=Number(g("sigw").value)||160,h=w*sigCanvas.height/sigCanvas.width;
      const pl={page:pno,x:Math.max(0,Math.min(stagePageWH[0]-w,pt.x-w/2)),y:Math.max(0,Math.min(stagePageWH[1]-h,pt.y-h/2)),w:w,h:h};
      placements.push(pl);selIdx=placements.length-1;dragPl=pl;dragOff={dx:pt.x-pl.x,dy:pt.y-pl.y};
    }
    g("stage").setPointerCapture(e.pointerId);renderList();drawStage();
  });
  g("stage").addEventListener("pointermove",e=>{if(!dragPl)return;const pt=stagePt(e);dragPl.x=Math.max(0,Math.min(stagePageWH[0]-dragPl.w,pt.x-dragOff.dx));dragPl.y=Math.max(0,Math.min(stagePageWH[1]-dragPl.h,pt.y-dragOff.dy));drawStage()});
  ["pointerup","pointercancel"].forEach(ev=>g("stage").addEventListener(ev,()=>{if(dragPl){dragPl=null;snapshot();renderList()}}));
  snapshot();
  /* ---- apply ---- */
  const prog=createProgress(s);
  g("go").addEventListener("click",async()=>{
    if(!buf){statusBox(s,"err","Choose a PDF first.");return}
    if(!placements.length){statusBox(s,"err","Place at least one signature on a page first.");return}
    const hv=beginHeavy("pdf-sign");if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    prog.start({total:placements.length,unit:"signatures",stage:"Applying signatures…",cancellable:true});
    try{
      await libPdfLib(); /* AUD-002 pattern: never assume the openTool preload succeeded */
      const doc=await PDFDocument.load(buf,{ignoreEncryption:true});
      const pb=await new Promise(r=>sigCanvas.toBlob(r,"image/png"));const png=await doc.embedPng(await pb.arrayBuffer());
      let done=0;
      for(const pl of placements){
        if(prog.cancelled())throw new Error("__cancelled__");
        doc.getPages()[pl.page-1].drawImage(png,{x:pl.x,y:pl.y,width:pl.w,height:pl.h});
        done++;prog.update(done,"Placed signature "+done+" of "+placements.length+"…");await uiYield();
      }
      prog.indeterminate("Saving the signed PDF…");
      const bytes=await doc.save({useObjectStreams:true});prog.done();
      if(g("savesig").checked&&sigCanvas){try{localStorage.setItem("ptb-sig",sigCanvas.toDataURL("image/png"))}catch(e){}}
      download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Signed PDF downloaded with "+placements.length+" visual signature(s). Reminder: this is a visual signature, not a cryptographic digital signature."+(g("savesig").checked?" Signature saved on this device as requested.":""));
      renderSaved();
    }catch(e){prog.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Cancelled — no file was downloaded.");else statusBox(s,"err","Signing failed: "+esc(e.message||e))}
    endHeavy(hv);
  });
  const hf=takeHandoff("pdf-sign");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;setF(hf)}
};
