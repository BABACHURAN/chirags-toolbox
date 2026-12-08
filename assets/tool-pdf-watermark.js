"use strict";
/* Lazy tool module — PDF Watermark. Loaded on demand by openTool().
   Uses pdf-lib so original text stays selectable and vectors are kept. */
RENDER["watermark"]=function(root){
  const FONTS=[["Helvetica","Helvetica"],["HelveticaBold","Helvetica Bold"],["TimesRoman","Times Roman"],["TimesRomanBold","Times Bold"],["Courier","Courier"],["CourierBold","Courier Bold"]];
  const POS=[["tl","Top left"],["tc","Top centre"],["tr","Top right"],["ml","Middle left"],["c","Centre"],["mr","Middle right"],["bl","Bottom left"],["bc","Bottom centre"],["br","Bottom right"],["custom","Custom X / Y %"],["tile","Repeated (tiled)"]];
  root.innerHTML='<div class="panel">'+pickPanelHTML(".pdf,application/pdf","Choose a PDF")
    +'<div data-opts class="hidden">'
    +'<label class="f">Watermark type</label><div class="seg" role="group" aria-label="Watermark type"><button type="button" data-wtype="text" aria-pressed="true">Text</button><button type="button" data-wtype="image" aria-pressed="false">Image</button></div>'
    +'<div data-textwrap><label class="f">Watermark text</label><input type="text" data-wtext value="CONFIDENTIAL">'
    +'<div class="row"><div><label class="f">Font</label><select data-wfont>'+FONTS.map(f=>'<option value="'+f[0]+'">'+f[1]+'</option>').join("")+'</select></div>'
    +'<div><label class="f">Size (pt)</label><input type="number" data-wsize value="42" min="6" max="300"></div>'
    +'<div><label class="f">Colour</label><input type="color" data-wcolor value="#888888" aria-label="Watermark colour"></div></div></div>'
    +'<div data-imgwrap class="hidden"><label class="f">Watermark image (PNG keeps transparency)</label><input type="file" data-wimg accept="image/*" aria-label="Choose watermark image">'
    +'<label class="f">Image width (% of page width)</label><input type="number" data-wiscale value="35" min="5" max="100"></div>'
    +'<div class="row"><div><label class="f">Opacity (%)</label><input type="range" data-wopacity min="5" max="100" value="30" aria-label="Opacity percent"><span data-wopval class="kbd-note">30%</span></div>'
    +'<div><label class="f">Rotation (degrees)</label><input type="number" data-wrot value="0" min="-180" max="180"></div></div>'
    +'<label class="f">Position</label><select data-wpos>'+POS.map(p=>'<option value="'+p[0]+'"'+(p[0]==="c"?" selected":"")+'>'+p[1]+'</option>').join("")+'</select>'
    +'<div data-customwrap class="hidden"><div class="row"><div><label class="f">X position (% from left)</label><input type="number" data-wx value="50" min="0" max="100"></div>'
    +'<div><label class="f">Y position (% from top)</label><input type="number" data-wy value="50" min="0" max="100"></div></div></div>'
    +'<div class="row"><div><label class="f">Apply to pages</label><select data-wpmode><option value="all">All pages</option><option value="range">Custom range</option></select></div>'
    +'<div data-rangewrap class="hidden"><label class="f">Pages / ranges</label><input type="text" data-wrange placeholder="e.g. 1, 3, 5-8"></div></div>'
    +'<div class="previewbox"><div class="pvlabel">Live preview — first selected page</div><canvas data-preview width="300" height="200" aria-label="Watermark preview"></canvas></div>'
    +outNameRow("Watermarked_PDF","pdf")
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Add watermark</button></div></div>'
    +'<div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");
  let buf=null,total=0,fileName="",pdoc=null,wmImgBytes=null,wmImgWH=null,wmType="text";
  onToolCleanup(()=>{if(pdoc){try{pdoc.destroy()}catch(e){}pdoc=null}const cv=root.querySelector("[data-preview]");if(cv)releaseCanvas(cv)});
  const g=a=>root.querySelector("[data-"+a+"]");
  function hexRgb(hx){const n=parseInt(hx.slice(1),16);return[((n>>16)&255)/255,((n>>8)&255)/255,(n&255)/255]}
  function selectedPages(){if(g("wpmode").value==="range"){const p=parseRanges(g("wrange").value,total);return p.length?p:[1]}return Array.from({length:total},(_,i)=>i+1)}
  async function getDoc(){if(!pdoc){await libPdfJs();pdoc=await loadPdfDoc(buf.slice())}return pdoc}
  /* position of watermark anchor (baseline-left for text) in PDF points */
  function anchor(pw,ph,tw,th){
    const pos=g("wpos").value,size=th;
    if(pos==="custom"){const cx=Number(g("wx").value)||0,cy=Number(g("wy").value)||0;return{x:Math.max(0,pw*cx/100-tw/2),y:Math.max(0,ph-ph*cy/100-size)}}
    const row=pos.length===2?pos[0]:pos, col=pos.length===2?pos[1]:pos;
    let x,y;
    if(pos==="c"){x=(pw-tw)/2;y=(ph-size)/2}
    else{
      x=col==="l"?36:col==="r"?pw-36-tw:(pw-tw)/2;
      y=row==="t"?ph-36-size:row==="b"?36:(ph-size)/2;
    }
    return{x,y};
  }
  let previewTimer=null;
  function schedulePreview(){clearTimeout(previewTimer);previewTimer=setTimeout(drawPreview,120)}
  async function drawPreview(){
    if(!buf)return;
    try{
      const doc=await getDoc();const pno=selectedPages()[0]||1;const page=await doc.getPage(pno);
      const vp1=page.getViewport({scale:1});const scale=Math.min(520/vp1.width,1.4);
      const vp=page.getViewport({scale});const cv=g("preview");cv.width=Math.round(vp.width);cv.height=Math.round(vp.height);
      const ctx=cv.getContext("2d");await page.render({canvas:cv,viewport:vp,annotationMode:0}).promise;
      const op=(Number(g("wopacity").value)||30)/100,rot=Number(g("wrot").value)||0;
      ctx.save();ctx.globalAlpha=op;
      if(wmType==="text"){
        const txt=g("wtext").value||" ";const size=Number(g("wsize").value)||42;
        const fam=g("wfont").value.indexOf("Times")===0?"'Times New Roman',serif":g("wfont").value.indexOf("Courier")===0?"'Courier New',monospace":"Arial,sans-serif";
        ctx.font=(g("wfont").value.indexOf("Bold")>0?"bold ":"")+size*scale+"px "+fam;ctx.fillStyle=g("wcolor").value;ctx.textAlign="left";ctx.textBaseline="alphabetic";
        const tw=ctx.measureText(txt).width/scale;
        const drawAt=(ax,ay)=>{ctx.save();ctx.translate(ax*scale,(vp1.height-ay)*scale);ctx.rotate(-rot*Math.PI/180);ctx.fillText(txt,0,0);ctx.restore()};
        if(g("wpos").value==="tile"){const stepX=Math.max(tw*1.5,140),stepY=150;for(let yy=40;yy<vp1.height;yy+=stepY)for(let xx=20;xx<vp1.width;xx+=stepX)drawAt(xx,yy)}
        else{const a=anchor(vp1.width,vp1.height,tw,size);drawAt(a.x,a.y)}
      }else if(wmImgWH){
        const iw=vp1.width*(Number(g("wiscale").value)||35)/100, ih=iw*wmImgWH[1]/wmImgWH[0];
        const img=g("preview")._wmImg;
        if(img){const drawIm=(ax,ay)=>{ctx.save();ctx.translate((ax+iw/2)*scale,(vp1.height-ay-ih/2)*scale);ctx.rotate(-rot*Math.PI/180);ctx.drawImage(img,-iw*scale/2,-ih*scale/2,iw*scale,ih*scale);ctx.restore()};
          if(g("wpos").value==="tile"){for(let yy=20;yy<vp1.height;yy+=ih+70)for(let xx=20;xx<vp1.width;xx+=iw+60)drawIm(xx,yy)}
          else{const a=anchor(vp1.width,vp1.height,iw,ih);drawIm(a.x,a.y)}}
      }
      ctx.restore();
    }catch(e){}
  }
  const setF=async f=>{fileName=f.name;try{buf=await readBuf(f);await libPdfLib();total=await pdfPageCount(buf);g("opts").classList.remove("hidden");statusBox(s,"ok","Loaded "+esc(f.name)+" — "+total+" pages.");drawPreview()}catch(e){statusBox(s,"err",/doesn't look like a PDF/.test(e.message||"")?esc(e.message):"Could not open this PDF — it may be password-protected. Unlock it first.")}};
  wirePick(root,setF);
  root.querySelectorAll("[data-wtype]").forEach(b=>b.addEventListener("click",()=>{wmType=b.dataset.wtype;root.querySelectorAll("[data-wtype]").forEach(x=>x.setAttribute("aria-pressed",x===b?"true":"false"));g("textwrap").classList.toggle("hidden",wmType!=="text");g("imgwrap").classList.toggle("hidden",wmType!=="image");schedulePreview()}));
  g("wimg").addEventListener("change",async()=>{const f=g("wimg").files[0];if(!f)return;try{const b=await readBuf(f);wmImgBytes={bytes:b,type:f.type};const bmp=await decodeFullImage(new Blob([b],{type:f.type}));wmImgWH=[bmp.width,bmp.height];const cv=g("preview");const img=new Image();const u=URL.createObjectURL(new Blob([b],{type:f.type}));img.onload=()=>{cv._wmImg=img;schedulePreview()};img.src=u;onToolCleanup(()=>URL.revokeObjectURL(u));if(bmp.close)bmp.close()}catch(e){statusBox(s,"err","Could not read that image.")}finally{g("wimg").value=""}});
  g("wpos").addEventListener("change",()=>{g("customwrap").classList.toggle("hidden",g("wpos").value!=="custom");schedulePreview()});
  g("wpmode").addEventListener("change",()=>{g("rangewrap").classList.toggle("hidden",g("wpmode").value!=="range");schedulePreview()});
  g("wopacity").addEventListener("input",()=>{g("wopval").textContent=g("wopacity").value+"%";schedulePreview()});
  ["wtext","wfont","wsize","wcolor","wrot","wiscale","wx","wy","wrange"].forEach(k=>{const el=g(k);if(el)el.addEventListener("input",schedulePreview)});
  const prog=createProgress(s);
  g("go").addEventListener("click",async()=>{
    if(!buf){statusBox(s,"err","Choose a PDF first.");return}
    if(wmType==="image"&&!wmImgBytes){statusBox(s,"err","Choose a watermark image first.");return}
    const pages=selectedPages();if(!pages.length){statusBox(s,"err","No valid pages selected.");return}
    /* v1.3.5 (audit #1 Issues 5+6): preflight before the heavy job. */
    const pre=await preflightSheet(workloadLimits("pdf-copy",{pages:total,inputBytes:buf.length}),"Watermarking "+pages.length+" of "+total+" pages");
    if(pre==="cancel"){statusBox(s,"info","Cancelled before it started — no file was downloaded.");return}
    const hv=beginHeavy("pdf-watermark");if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    prog.start({total:pages.length,unit:"pages",stage:"Adding watermark…",cancellable:true});
    try{
      await libPdfLib(); /* AUD-002 pattern: never assume the openTool preload succeeded */
      const doc=await PDFDocument.load(buf,{ignoreEncryption:true});
      const op=(Number(g("wopacity").value)||30)/100,rot=Number(g("wrot").value)||0;
      let font=null,img=null,iwPt=0,ihPt=0;
      if(wmType==="text"){font=await doc.embedFont(StandardFonts[g("wfont").value]||StandardFonts.Helvetica)}
      else{
        if(wmImgBytes.type==="image/png")img=await doc.embedPng(wmImgBytes.bytes);
        else if(wmImgBytes.type==="image/jpeg")img=await doc.embedJpg(wmImgBytes.bytes);
        else{const bmp=await decodeFullImage(new Blob([wmImgBytes.bytes],{type:wmImgBytes.type}));const c=document.createElement("canvas");c.width=bmp.width;c.height=bmp.height;c.getContext("2d").drawImage(bmp,0,0);const pb=await new Promise(r=>c.toBlob(r,"image/png"));img=await doc.embedPng(await pb.arrayBuffer());releaseCanvas(c);if(bmp.close)bmp.close()}
      }
      const col=hexRgb(g("wcolor").value),size=Number(g("wsize").value)||42,txt=g("wtext").value||" ";
      let done=0;
      for(const pno of pages){
        if(prog.cancelled())throw new Error("__cancelled__");
        const pg=doc.getPages()[pno-1];const pw=pg.getWidth(),ph=pg.getHeight();
        if(wmType==="text"){
          const tw=font.widthOfTextAtSize(txt,size);
          const drawAt=(ax,ay)=>pg.drawText(txt,{x:ax,y:ay,size:size,font:font,color:rgb(col[0],col[1],col[2]),opacity:op,rotate:degrees(rot)});
          if(g("wpos").value==="tile"){const stepX=Math.max(tw*1.5,140),stepY=150;for(let yy=40;yy<ph;yy+=stepY)for(let xx=20;xx<pw;xx+=stepX)drawAt(xx,yy)}
          else{const a=anchor(pw,ph,tw,size);drawAt(a.x,a.y)}
        }else{
          iwPt=pw*(Number(g("wiscale").value)||35)/100;ihPt=iwPt*img.height/img.width;
          const drawIm=(ax,ay)=>pg.drawImage(img,{x:ax,y:ay,width:iwPt,height:ihPt,opacity:op,rotate:degrees(rot)});
          if(g("wpos").value==="tile"){for(let yy=20;yy<ph;yy+=ihPt+70)for(let xx=20;xx<pw;xx+=iwPt+60)drawIm(xx,yy)}
          else{const a=anchor(pw,ph,iwPt,ihPt);drawIm(a.x,a.y)}
        }
        done++;prog.update(done,"Watermarking "+done+" of "+pages.length+" selected pages (page "+pno+")…");await uiYield();
      }
      prog.indeterminate("Saving the watermarked PDF…");
      const bytes=await doc.save({useObjectStreams:true});prog.done();
      download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Watermark added to "+pages.length+" page(s) — original text is still selectable.");
    }catch(e){prog.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Cancelled — no file was downloaded.");else statusBox(s,"err","Watermark failed: "+esc(e.message||e))}
    finally{endHeavy(hv)}
  });
  const hf=takeHandoff("watermark");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;setF(hf)}
};
