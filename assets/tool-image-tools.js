"use strict";
/* Lazy tool module — Image tools (v1.2.6: extracted verbatim from
   index.html; no behaviour change). Compress, Resize & Convert
   (Image Tools), Blur / Redact Screenshot, Remove Photo Metadata
   and CSV Charts. CSV Charts uses the core's shared spreadsheet
   loading (loadTableUI / loadHandoff / fmtNum), which is why those
   helpers stay in index.html. Loaded on demand by openTool() via
   TOOL_MODULES. No framework, no build step. */
/* ============ Image compress / resize / convert ============ */
const IMG_ASPECTS={"1:1":1,"3.5:4.5":3.5/4.5,"4.5:2":4.5/2,"2:2":1,"140:60":140/60};
const IMG_PRESETS=[
  {name:"PAN Card Photo",unit:"cm",w:3.5,h:4.5,dpi:200,fmt:"jpeg",targetKB:50,aspect:3.5/4.5,aspectKey:"3.5:4.5"},
  {name:"PAN Card Signature",unit:"cm",w:4.5,h:2,dpi:200,fmt:"jpeg",targetKB:30,aspect:4.5/2,aspectKey:"4.5:2"},
  {name:"PAN Photo (UTI square)",unit:"px",w:213,h:213,fmt:"jpeg",targetKB:30,aspect:1,aspectKey:"1:1"},
  {name:"Passport / ID Photo",unit:"mm",w:35,h:45,dpi:300,fmt:"jpeg",targetKB:0,aspect:35/45,aspectKey:"3.5:4.5"},
  {name:"Passport Square 2×2 in",unit:"inch",w:2,h:2,dpi:300,fmt:"jpeg",targetKB:240,aspect:1,aspectKey:"1:1"},
  {name:"Exam Photo (SSC/IBPS)",unit:"px",w:200,h:230,fmt:"jpeg",targetKB:50,aspect:200/230,aspectKey:""},
  {name:"Exam Signature",unit:"px",w:140,h:60,fmt:"jpeg",targetKB:20,aspect:140/60,aspectKey:"140:60"}
];
RENDER["img-tools"]=function(root){
  root.innerHTML='<div class="panel"><div class="filepick" data-mpick tabindex="0" role="button" aria-label="Add image files"><div class="fname">Tap to add images</div><div class="fmeta">JPG / PNG / WebP · batch supported</div><input type="file" class="hidden" data-minput accept="image/*" multiple aria-label="Add image files"></div>'
    +'<p class="kbd-note" style="margin:8px 0 0">Long-press one photo, then tap the others to select many. Adding more appends to the batch; use the arrows on a row to reorder.</p>'
    +'<div class="row" style="margin-top:6px"><button type="button" class="btn" data-addfiles>Choose from Files app</button></div>'
    +'<input type="file" class="hidden" data-mfilefm accept="image/*" multiple aria-label="Choose images from the Files app">'
    +'<div class="filelist" data-list></div>'
    +'<div data-editor class="hidden">'
    +'<div class="rz-stage" data-stage style="margin-top:14px"><img data-pvimg alt="Selected image preview"><div class="croplayer" data-rzlayer><div class="rzrect" data-rzrect tabindex="0" role="group" aria-label="Crop area — use the arrow keys to move it"></div></div><div class="croplayer rz-hlayer" data-rzhlayer></div></div>'
    +'<div class="rotbar"><button type="button" class="btn" data-rotl aria-label="Rotate selected image 90 degrees left"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>Rotate left</button><button type="button" class="btn" data-rotr aria-label="Rotate selected image 90 degrees right"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>Rotate right</button></div>'
    +'<div class="row" style="margin-top:10px"><div><label class="f">Crop aspect</label><select data-aspect><option value="free">Free</option><option value="orig">Original</option><option value="1:1">1 : 1</option><option value="3.5:4.5">3.5 : 4.5</option><option value="4.5:2">4.5 : 2</option><option value="2:2">2 : 2</option><option value="140:60">140 : 60</option></select></div><div><label class="f">&nbsp;</label><button class="btn block" data-resetcrop>Reset crop</button></div></div>'
    +'<p class="kbd-note">Drag inside the box to move it; drag the handles to resize. The crop is applied before resizing.</p>'
    +'<h3 style="margin-top:18px">Presets for forms &amp; ID photos</h3><div class="presetrow" data-presets></div>'
    +'<p class="kbd-note">One tap sets the crop shape, exact size, DPI, JPG format and max file size — all editable afterwards. <b>Check your portal/form — specs change.</b></p>'
    +'<div class="subcard"><h3>Output size</h3>'
    +'<label class="checkline"><input type="checkbox" data-exact/> Set exact output size</label>'
    +'<div class="row"><div><label class="f">Width</label><input type="number" data-w step="any" min="0"></div><div><label class="f">Height</label><input type="number" data-h step="any" min="0"></div><div><label class="f">Unit</label><select data-unit><option value="px">px</option><option value="cm">cm</option><option value="mm">mm</option><option value="inch">inch</option></select></div><div><label class="f">DPI</label><input type="number" data-dpi value="300" min="1" max="1200"></div></div>'
    +'<label class="checkline"><input type="checkbox" data-lock checked/> Lock aspect ratio (follows the crop shape)</label>'
    +'<p class="sizeinfo" data-sizeinfo></p></div>'
    +'<div class="subcard"><h3>Format &amp; file size</h3>'
    +'<div class="row"><div><label class="f">Output format</label><select data-fmt><option value="jpeg">JPG</option><option value="png">PNG</option><option value="webp">WebP</option><option value="same">Keep original</option></select></div><div><label class="f">Quality %</label><input type="number" data-q min="5" max="100" value="82"></div></div>'
    +'<label class="checkline"><input type="checkbox" data-target-on/> Fit under target size (JPG / WebP)</label>'
    +'<div class="row"><div><label class="f">Target size (KB)</label><input type="number" data-targetkb min="1" value="50"></div></div>'
    +'<p class="kbd-note" data-originfo></p></div>'
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Process images</button></div>'
    +'</div>'
    +'<div class="status" data-status></div><div data-results></div></div>';
  const s=root.querySelector("[data-status]");
  const entries=[];let sel=0;const resultUrls=[];
  const pick=root.querySelector("[data-mpick]"),inp=root.querySelector("[data-minput]");
  const listEl=root.querySelector("[data-list]"),editorEl=root.querySelector("[data-editor]");
  const stage=root.querySelector("[data-stage]"),pvimg=root.querySelector("[data-pvimg]"),layer=root.querySelector("[data-rzlayer]"),hlayer=root.querySelector("[data-rzhlayer]"),rectEl=root.querySelector("[data-rzrect]");
  const aspectSel=root.querySelector("[data-aspect]"),exactChk=root.querySelector("[data-exact]"),lockChk=root.querySelector("[data-lock]");
  const wInp=root.querySelector("[data-w]"),hInp=root.querySelector("[data-h]"),unitSel=root.querySelector("[data-unit]"),dpiInp=root.querySelector("[data-dpi]");
  const fmtSel=root.querySelector("[data-fmt]"),qInp=root.querySelector("[data-q]"),targetChk=root.querySelector("[data-target-on]"),targetKbInp=root.querySelector("[data-targetkb]");
  /* v1.3.4 Stage 5: export format/quality open with the central
     defaults from Settings → Tool Preferences (JPG, 82% when unset).
     A preset tapped below still overrides them for that photo. */
  if(typeof getImageExportFormatDefault==="function")fmtSel.value=getImageExportFormatDefault();
  if(typeof getImageExportQualityDefault==="function")qInp.value=getImageExportQualityDefault();
  const sizeInfo=root.querySelector("[data-sizeinfo]"),origInfo=root.querySelector("[data-originfo]");
  let outPx={w:0,h:0};
  /* ---------- size / unit math ---------- */
  const dpiVal=()=>Math.min(1200,Math.max(1,parseFloat(dpiInp.value)||300));
  function perInch(unit){return unit==="cm"?2.54:unit==="mm"?25.4:1}
  function toPx(v,unit){if(!(v>0))return 0;if(unit==="px")return Math.round(v);return Math.round(v/perInch(unit)*dpiVal())}
  function fromPx(px,unit){if(unit==="px")return px;return Math.round(px/dpiVal()*perInch(unit)*100)/100}
  function cropAspectPx(){const e=entries[sel];if(!e||!e.img||!(e.crop.h>0))return 1;return (e.crop.w*e.w)/(e.crop.h*e.h)}
  function refreshSizeInputs(){wInp.value=outPx.w?fromPx(outPx.w,unitSel.value):"";hInp.value=outPx.h?fromPx(outPx.h,unitSel.value):""}
  function syncHeightFromWidth(){if(!outPx.w)return;outPx.h=Math.min(8000,Math.max(1,Math.round(outPx.w/cropAspectPx())));hInp.value=fromPx(outPx.h,unitSel.value)}
  function updateInfo(){
    const e=entries[sel];
    if(e&&e.img)origInfo.textContent="Original: "+e.w+" × "+e.h+" px · "+fmtBytes(e.file.size)+(e.rot?" · rotated "+e.rot+"°":"")+" · crop region "+Math.max(1,Math.round(e.crop.w*e.w))+" × "+Math.max(1,Math.round(e.crop.h*e.h))+" px";
    else origInfo.textContent="";
    if(exactChk.checked){
      sizeInfo.innerHTML=(outPx.w>0&&outPx.h>0)?"Output size: <b>"+outPx.w+" × "+outPx.h+" px</b> · "+dpiVal()+" DPI":"<span style=\"color:var(--danger);font-weight:600\">Enter a valid width and height (1–8000 px each).</span>";
    }else sizeInfo.innerHTML="Output size: <b>the crop region at full resolution</b> — tick “Set exact output size” for exact dimensions.";
  }
  /* ---------- crop ---------- */
  function aspectValue(){
    const v=aspectSel.value;if(v==="free")return null;
    const e=entries[sel];if(v==="orig")return e&&e.h?e.w/e.h:null;
    return IMG_ASPECTS[v]||null;
  }
  function updateRzOverlay(){
    const e=entries[sel];if(!e)return;const c=e.crop;
    rectEl.style.left=(c.x*100)+"%";rectEl.style.top=(c.y*100)+"%";rectEl.style.width=(c.w*100)+"%";rectEl.style.height=(c.h*100)+"%";
    const l=c.x*100,t=c.y*100,r=(c.x+c.w)*100,b=(c.y+c.h)*100;
    const pos={nw:[l,t],n:[(l+r)/2,t],ne:[r,t],e:[r,(t+b)/2],se:[r,b],s:[(l+r)/2,b],sw:[l,b],w:[l,(t+b)/2]};
    /* v1.2.3: handles render in the unclipped handle layer, clamped so
       the visible dot always stays inside the stage's bounds (a corner
       at 0%/100% would otherwise spill half the dot over the rotation
       bar and file cards below). Only the DOT is clamped — dragging
       still works from pointer fractions over the stage, so the crop
       coordinates themselves stay exact. */
    hlayer.querySelectorAll("[data-handle]").forEach(hd=>{const pt=pos[hd.dataset.handle];if(pt){hd.style.left="clamp(9px,"+pt[0]+"%,calc(100% - 9px))";hd.style.top="clamp(9px,"+pt[1]+"%,calc(100% - 9px))"}});
  }
  function fitCropToAspect(A){
    const e=entries[sel];if(!e||!e.img||!(A>0))return;
    const k=e.w/(A*e.h); /* crop height fraction per unit of crop width fraction */
    let w=e.crop.w,h=w*k;
    if(h>1){h=1;w=h/k}
    if(w>1){w=1;h=w*k}
    const cx=e.crop.x+e.crop.w/2,cy=e.crop.y+e.crop.h/2;
    e.crop={x:Math.min(1-w,Math.max(0,cx-w/2)),y:Math.min(1-h,Math.max(0,cy-h/2)),w:w,h:h};
    updateRzOverlay();if(lockChk.checked&&exactChk.checked)syncHeightFromWidth();updateInfo();
  }
  function rzFraction(ev){
    const r=stage.getBoundingClientRect();if(!r.width||!r.height)return null;
    return{x:Math.min(1,Math.max(0,(ev.clientX-r.left)/r.width)),y:Math.min(1,Math.max(0,(ev.clientY-r.top)/r.height))};
  }
  function startRzDrag(ev,mode){
    ev.preventDefault();const e=entries[sel];if(!e||!e.img)return;
    const el=ev.currentTarget;try{el.setPointerCapture(ev.pointerId)}catch(err){}
    const startF=rzFraction(ev);if(!startF)return;
    const orig={x:e.crop.x,y:e.crop.y,w:e.crop.w,h:e.crop.h};
    const A=aspectValue(),MIN=0.04;
    const move=e2=>{
      const f=rzFraction(e2);if(!f)return;const c=e.crop;
      if(mode==="move"){
        c.x=Math.min(1-c.w,Math.max(0,orig.x+(f.x-startF.x)));
        c.y=Math.min(1-c.h,Math.max(0,orig.y+(f.y-startF.y)));
      }else{
        let x0=orig.x,y0=orig.y,x1=orig.x+orig.w,y1=orig.y+orig.h;
        if(mode.indexOf("w")>=0)x0=Math.min(f.x,x1-MIN);
        if(mode.indexOf("e")>=0)x1=Math.max(f.x,x0+MIN);
        if(mode.indexOf("n")>=0)y0=Math.min(f.y,y1-MIN);
        if(mode.indexOf("s")>=0)y1=Math.max(f.y,y0+MIN);
        x0=Math.max(0,x0);y0=Math.max(0,y0);x1=Math.min(1,x1);y1=Math.min(1,y1);
        if(A){
          const k=e.w/(A*e.h);
          let h=(x1-x0)*k;
          if(mode.indexOf("n")>=0)y0=y1-h;else if(mode.indexOf("s")>=0)y1=y0+h;else{const cy=(y0+y1)/2;y0=cy-h/2;y1=cy+h/2}
          if(y0<0||y1>1){ /* vertical space ran out: shrink width to fit instead */
            const avail=(mode.indexOf("n")>=0)?y1:(mode.indexOf("s")>=0)?1-y0:1;
            h=Math.min(h,avail);const w2=h/k;
            if(mode.indexOf("w")>=0)x0=x1-w2;else x1=x0+w2;
            if(mode.indexOf("n")>=0)y0=y1-h;else if(mode.indexOf("s")>=0)y1=y0+h;else{const cy=(orig.y+orig.h/2);y0=Math.max(0,cy-h/2);y1=y0+h}
          }
        }
        c.x=x0;c.y=y0;c.w=Math.max(MIN,x1-x0);c.h=Math.max(MIN,y1-y0);
      }
      updateRzOverlay();updateInfo();
    };
    const up=()=>{el.removeEventListener("pointermove",move);el.removeEventListener("pointerup",up);el.removeEventListener("pointercancel",up);if(lockChk.checked&&exactChk.checked)syncHeightFromWidth();updateInfo()};
    el.addEventListener("pointermove",move);el.addEventListener("pointerup",up);el.addEventListener("pointercancel",up);
  }
  ["nw","n","ne","e","se","s","sw","w"].forEach(h=>{
    const b=document.createElement("button");b.type="button";b.className="chandle"+(h.length===1?" edge":"");
    b.dataset.handle=h;b.setAttribute("aria-label","Crop handle ("+({nw:"top left corner",n:"top edge",ne:"top right corner",e:"right edge",se:"bottom right corner",s:"bottom edge",sw:"bottom left corner",w:"left edge"})[h]+")");
    b.addEventListener("pointerdown",ev=>startRzDrag(ev,h));
    hlayer.appendChild(b);
  });
  rectEl.addEventListener("pointerdown",ev=>startRzDrag(ev,"move"));
  rectEl.addEventListener("keydown",ev=>{
    const e=entries[sel];if(!e||!e.img)return;const c=e.crop,st=ev.shiftKey?0.05:0.01;let used=true;
    if(ev.key==="ArrowLeft")c.x=Math.max(0,c.x-st);
    else if(ev.key==="ArrowRight")c.x=Math.min(1-c.w,c.x+st);
    else if(ev.key==="ArrowUp")c.y=Math.max(0,c.y-st);
    else if(ev.key==="ArrowDown")c.y=Math.min(1-c.h,c.y+st);
    else used=false;
    if(used){ev.preventDefault();updateRzOverlay();updateInfo()}
  });
  aspectSel.addEventListener("change",()=>{const A=aspectValue();if(A)fitCropToAspect(A)});
  root.querySelector("[data-resetcrop]").addEventListener("click",()=>{const e=entries[sel];if(!e)return;e.crop={x:0,y:0,w:1,h:1};updateRzOverlay();if(lockChk.checked&&exactChk.checked)syncHeightFromWidth();updateInfo()});
  /* ---------- size inputs ---------- */
  wInp.addEventListener("input",()=>{
    const v=parseFloat(wInp.value);if(!(v>0))return;
    outPx.w=Math.min(8000,Math.max(1,toPx(v,unitSel.value)));
    if(lockChk.checked){outPx.h=Math.min(8000,Math.max(1,Math.round(outPx.w/cropAspectPx())));hInp.value=fromPx(outPx.h,unitSel.value)}
    updateInfo();
  });
  hInp.addEventListener("input",()=>{
    const v=parseFloat(hInp.value);if(!(v>0))return;
    outPx.h=Math.min(8000,Math.max(1,toPx(v,unitSel.value)));
    if(lockChk.checked){outPx.w=Math.min(8000,Math.max(1,Math.round(outPx.h*cropAspectPx())));wInp.value=fromPx(outPx.w,unitSel.value)}
    updateInfo();
  });
  unitSel.addEventListener("change",()=>{refreshSizeInputs();updateInfo()});
  dpiInp.addEventListener("input",()=>{
    if(unitSel.value!=="px"){ /* physical sizes stay the same, pixel size follows DPI */
      const wv=parseFloat(wInp.value),hv=parseFloat(hInp.value);
      if(wv>0)outPx.w=Math.min(8000,Math.max(1,toPx(wv,unitSel.value)));
      if(hv>0)outPx.h=Math.min(8000,Math.max(1,toPx(hv,unitSel.value)));
    }
    updateInfo();
  });
  exactChk.addEventListener("change",()=>{
    if(exactChk.checked&&!(outPx.w>0)){const e=entries[sel];if(e&&e.img){outPx.w=Math.max(1,Math.round(e.crop.w*e.w));outPx.h=Math.max(1,Math.round(e.crop.h*e.h));refreshSizeInputs()}}
    updateInfo();
  });
  lockChk.addEventListener("change",()=>{if(lockChk.checked&&exactChk.checked){syncHeightFromWidth();updateInfo()}});
  /* ---------- presets ---------- */
  const presetWrap=root.querySelector("[data-presets]");
  IMG_PRESETS.forEach(p=>{
    const b=document.createElement("button");b.type="button";b.className="presetbtn";b.setAttribute("aria-pressed","false");
    const sizeTxt=p.unit==="px"?p.w+" × "+p.h+" px":p.w+" × "+p.h+" "+p.unit;
    b.innerHTML=esc(p.name)+"<small>"+sizeTxt+(p.dpi?" · "+p.dpi+" DPI":"")+(p.targetKB?" · ≤ "+p.targetKB+" KB":"")+"</small>";
    b.addEventListener("click",()=>{
      presetWrap.querySelectorAll(".presetbtn").forEach(x=>x.setAttribute("aria-pressed","false"));
      b.setAttribute("aria-pressed","true");
      fmtSel.value=p.fmt;exactChk.checked=true;unitSel.value=p.unit;
      if(p.dpi)dpiInp.value=p.dpi;
      targetChk.checked=!!p.targetKB;if(p.targetKB)targetKbInp.value=p.targetKB;
      aspectSel.value=p.aspectKey||"free";
      fitCropToAspect(p.aspect); /* fit the crop first… */
      outPx.w=toPx(p.w,p.unit);outPx.h=toPx(p.h,p.unit); /* …then set the exact preset pixels (no lock rounding) */
      refreshSizeInputs();updateInfo();
      statusBox(s,"ok","Preset applied: <b>"+esc(p.name)+"</b> — output "+outPx.w+" × "+outPx.h+" px"+(p.targetKB?", target ≤ "+p.targetKB+" KB":"")+". All editable — check your portal, specs change.");
    });
    presetWrap.appendChild(b);
  });
  /* ---------- file list / selection ---------- */
  function renderList(){
    listEl.innerHTML=entries.map((e,i)=>'<div class="filerow imgrow'+(i===sel?" selected":"")+'" data-row="'+i+'"><span class="fmain"><span class="nm" title="'+esc(e.name)+'">'+esc(e.name)+'</span><span class="meta">'+(e.img?e.w+" × "+e.h+" · "+fmtBytes(e.file.size):"loading…")+'</span></span><button class="iconbtn" data-mvup="'+i+'" aria-label="Move image earlier" '+(i===0?"disabled":"")+'><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 15l6-6 6 6"/></svg></button><button class="iconbtn" data-mvdn="'+i+'" aria-label="Move image later" '+(i===entries.length-1?"disabled":"")+'><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg></button><button class="iconbtn" data-rm="'+i+'" aria-label="Remove"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>').join("");
    listEl.querySelectorAll("[data-row]").forEach(r=>r.addEventListener("click",ev=>{if(ev.target.closest("[data-rm],[data-mvup],[data-mvdn]"))return;select(+r.dataset.row)}));
    listEl.querySelectorAll("[data-mvup]").forEach(b=>b.addEventListener("click",()=>{const i=+b.dataset.mvup;if(i<1)return;const t=entries[i-1];entries[i-1]=entries[i];entries[i]=t;if(sel===i)sel=i-1;else if(sel===i-1)sel=i;select(sel)}));
    listEl.querySelectorAll("[data-mvdn]").forEach(b=>b.addEventListener("click",()=>{const i=+b.dataset.mvdn;if(i>=entries.length-1)return;const t=entries[i+1];entries[i+1]=entries[i];entries[i]=t;if(sel===i)sel=i+1;else if(sel===i+1)sel=i;select(sel)}));
    listEl.querySelectorAll("[data-rm]").forEach(b=>b.addEventListener("click",()=>{
      const rmE=entries[+b.dataset.rm];if(rmE){if(rmE.pvurl)URL.revokeObjectURL(rmE.pvurl);if(rmE.url)URL.revokeObjectURL(rmE.url);if(rmE.img&&rmE.img.tagName==="CANVAS")releaseCanvas(rmE.img)}
      entries.splice(+b.dataset.rm,1);
      if(sel>=entries.length)sel=Math.max(0,entries.length-1);
      if(!entries.length){editorEl.classList.add("hidden");renderList();return}
      select(sel);
    }));
  }
  function select(i){
    sel=i;const e=entries[i];if(!e)return;
    editorEl.classList.remove("hidden");
    pvimg.src=e.pvurl||e.url;
    renderList();updateRzOverlay();updateInfo();
  }
  /* Rotate the selected image one quarter turn (dir +1 = right/clockwise).
     The rotated pixels become the working image, so the preview, the crop
     box, the size readout, presets and the processed output all follow.
     Width/height swap, the crop rectangle is remapped to the same region,
     and a set exact output size swaps with it. Other batch entries are
     untouched. */
  function rotateSelected(dir){
    const e=entries[sel];if(!e||!e.img)return;
    const src=e.img,sw=src.naturalWidth||src.width,sh=src.naturalHeight||src.height;
    if(!sw||!sh)return;
    const cv=document.createElement("canvas");cv.width=sh;cv.height=sw;
    const cx2=cv.getContext("2d");cx2.translate(sh/2,sw/2);cx2.rotate(dir*Math.PI/2);cx2.drawImage(src,-sw/2,-sh/2);
    const c=e.crop;
    e.crop=dir>0?{x:1-(c.y+c.h),y:c.x,w:c.h,h:c.w}:{x:c.y,y:1-(c.x+c.w),w:c.h,h:c.w};
    e.img=cv;const tw=e.w;e.w=e.h;e.h=tw;
    e.rot=((e.rot||0)+dir*90+360)%360;
    if(e.pvurl)URL.revokeObjectURL(e.pvurl);e.pvurl=null;
    cv.toBlob(b=>{if(b){e.pvurl=URL.createObjectURL(b);if(entries[sel]===e)pvimg.src=e.pvurl}},e.file.type==="image/png"?"image/png":"image/jpeg",0.92);
    if(exactChk.checked&&outPx.w>0&&outPx.h>0){const t2=outPx.w;outPx.w=outPx.h;outPx.h=t2;refreshSizeInputs()}
    renderList();updateRzOverlay();updateInfo();
  }
  root.querySelector("[data-rotl]").addEventListener("click",()=>rotateSelected(-1));
  root.querySelector("[data-rotr]").addEventListener("click",()=>rotateSelected(1));
  let importingImgs=false;
  async function addFiles(fileList){
    /* Same live-FileList root cause as the scanner: callers snapshot
       Array.from(files) first and reset the input only after the
       import settles (v1.2.3), because resetting value="" empties the
       live list on Android mid-import and only the first image
       survived — and the reset itself can revoke the picked Files.
       Sequential decode: originals stay as Blobs
       (the File itself) and only one image is decoded at a time;
       previews stay small and full resolution is touched at process
       time. A corrupted/unsupported file is skipped and reported by
       name instead of cancelling the batch (it no longer lingers as a
       stuck "loading…" row), and new images are always APPENDED to the
       existing batch. Progress is real (decoded/total) with elapsed
       time and a Cancel that stops between images. */
    const files=Array.from(fileList||[]);
    if(!files.length)return;
    if(importingImgs){statusBox(s,"info","An import is already running — wait for it to finish, then add more images.");return}
    const oldRetry=root.querySelector("[data-retry-import]");if(oldRetry)oldRetry.remove();
    const totalBytes=files.reduce((a,f)=>a+(f.size||0),0);
    const pre=await preflightSheet(workloadLimits("scanner-import",{count:files.length,totalBytes:totalBytes}),"Importing "+files.length+" image(s)");
    if(pre==="cancel"){statusBox(s,"info","Import cancelled before it started — nothing was added.");return}
    importingImgs=true;
    const startIdx=entries.length,total=files.length,failed=[],failedFiles=[];let done=0,added=0,cancelled=false,notReadable=0;
    const prog=createProgress(s);
    prog.start({total:total,unit:"images",stage:"Importing "+total+" selected image"+(total===1?"":"s")+"…",cancellable:true});
    /* v1.3.5 (audit #1 Issue 2): one-ahead snapshot window — see scanner. */
    let pendingSnap=null,pendingIdx=-1;
    const startSnap=i=>{if(i<files.length){pendingIdx=i;pendingSnap=snapshotFile(files[i]).then(v=>({ok:true,file:v})).catch(e=>({ok:false,error:e}))}};
    startSnap(0);
    try{
      for(let idx=0;idx<files.length;idx++){
        const f=files[idx];
        if(prog.cancelled()){cancelled=true;break}
        let snap=null;
        if(pendingIdx===idx&&pendingSnap)snap=await pendingSnap;
        startSnap(idx+1); /* snapshot the next file while this one decodes */
        if(f.type&&f.type.indexOf("image/")!==0){failed.push({name:f.name,reason:"not an image file"});failedFiles.push(f);done++;prog.update(done,"Importing images…");continue}
        /* AUD-001: snapshot the bytes into memory BEFORE creating the
           object URL — Android can revoke the original File before
           this decode (or a later re-decode) runs (an app switch, or
           the input reset the caller performs once this import
           settles). Sequential, one file at a time, exactly like the
           scanner's import loop. */
        let src=f,snapNR=false;
        if(snap&&snap.ok)src=snap.file;
        else if(snap&&!snap.ok){snapNR=!!(snap.error&&snap.error.name==="NotReadableError")}
        else{try{src=await snapshotFile(f)}catch(e2){snapNR=!!(e2&&e2.name==="NotReadableError")}}
        try{
          const head=new Uint8Array(await src.slice(0,16).arrayBuffer());
          const kind=sniffKind(head);
          if(kind==="heic"||kind==="heif"){failed.push({name:f.name,reason:"HEIC/HEIF photo — this browser can't open it. Convert it to JPG first."});failedFiles.push(f);done++;prog.update(done,"Importing images…");continue}
        }catch(e){/* unreadable header: the decode below reports it */}
        const e={file:src,name:f.name,url:URL.createObjectURL(src),img:null,w:0,h:0,rot:0,pvurl:null,crop:{x:0,y:0,w:1,h:1}};
        const img=new Image();
        try{
          await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src=e.url});
        }catch(err){URL.revokeObjectURL(e.url);failed.push({name:f.name,reason:snapNR?"your phone withdrew access before it could be read — pick it again, or choose it through the Files app instead of the gallery":classifyImportError(err)});failedFiles.push(f);if(snapNR)notReadable++;done++;prog.update(done,"Importing images…");continue}
        e.img=img;e.w=img.naturalWidth;e.h=img.naturalHeight;entries.push(e);added++;
        if(total===1&&lowMemEffective()&&(img.naturalWidth>3000||img.naturalHeight>3000||f.size>8*1024*1024))statusBox(s,"info","Large photo ("+img.naturalWidth+" × "+img.naturalHeight+") in Low Memory Mode — still full quality; work on one photo at a time.");
        else if(total===1&&lowEndDevice()&&(img.naturalWidth>4500||img.naturalHeight>4500))statusBox(s,"info","Large photo ("+img.naturalWidth+" × "+img.naturalHeight+") on a low-memory phone — if it slows down, work on one photo at a time.");
        done++;prog.update(done,"Importing images — "+added+" added so far");
        renderList();
        await uiYield(); /* keep the progress bar + Cancel responsive between images */
      }
    }finally{
      importingImgs=false;
      if(cancelled){prog.fail();statusBox(s,"info","Import cancelled — <b>"+added+" of "+total+"</b> image(s) were added. The rest were not imported.")}
      else{
        prog.done();
        let msg="Added <b>"+added+" of "+total+"</b> selected image(s) — "+entries.length+" in the batch now.";
        if(failed.length)msg+=" <b>"+failed.length+" skipped</b>: <details style=\"margin-top:6px\"><summary>See which files and why ("+failed.length+")</summary><ul style=\"margin:6px 0 0;padding-left:18px\">"+failed.map(x=>"<li>"+esc(x.name)+" — "+esc(x.reason)+"</li>").join("")+"</ul></details> The rest imported fine.";
        if(notReadable)msg+=" Your phone withdrew access to "+(notReadable===1?"one of the picked files":"some picked files")+" before it could be read — pick it again, or choose it through the Files app instead of the gallery.";
        if(total>1&&added===1)msg+=" If only one photo arrived, long-press in the gallery to select several, or use <b>Choose from Files app</b>.";
        statusBox(s,failed.length?"info":"ok",msg);
        if(failedFiles.length){
          const rb=document.createElement("button");rb.className="btn small";rb.setAttribute("data-retry-import","");rb.textContent="Retry failed ("+failedFiles.length+")";
          rb.addEventListener("click",()=>{rb.remove();addFiles(failedFiles)});
          s.insertAdjacentElement("afterend",rb);
        }
      }
      if(entries.length)select(Math.min(startIdx,entries.length-1));
      renderList();
    }
  }
  pick.addEventListener("click",()=>inp.click());
  pickKeys(pick,()=>inp.click());
  /* v1.2.3 (AUD-001 remainder): snapshot the FileList into a plain
     array, but do NOT reset the input yet. The old handler reset
     value="" BEFORE addFiles' asynchronous loop had read a single
     file — on Android that reset can revoke access to every picked
     File in the array before its snapshot read runs
     (NotReadableError). The input is now reset only after the import
     settles (success, partial failure or cancellation alike), which
     still preserves same-file reselection: picking the same images
     again afterwards fires change as usual. */
  function imgPickHandler(el){return ()=>{
    const fs=Array.from(el.files||[]);
    const reset=()=>{try{el.value=""}catch(e){}};
    if(!fs.length){reset();return}
    let r;try{r=addFiles(fs)}catch(e){reset();return}
    if(r&&typeof r.then==="function")r.then(reset,reset);else reset();
  }}
  inp.addEventListener("change",imgPickHandler(inp));
  const fmInp2=root.querySelector("[data-mfilefm]"),fmBtn2=root.querySelector("[data-addfiles]");
  if(fmInp2)fmInp2.addEventListener("change",imgPickHandler(fmInp2));
  if(fmBtn2&&fmInp2)fmBtn2.addEventListener("click",()=>fmInp2.click());
  /* Drag & drop onto the picker (desktop / file managers) uses the
     same sequential batch import. */
  pick.addEventListener("dragover",e=>e.preventDefault());
  pick.addEventListener("drop",e=>{e.preventDefault();const fs=Array.from((e.dataTransfer&&e.dataTransfer.files)||[]);if(fs.length)addFiles(fs)});
  /* ---------- processing ---------- */
  async function processOne(e){
    let fmt=fmtSel.value;
    if(fmt==="same")fmt=e.file.type.includes("png")?"png":e.file.type.includes("webp")?"webp":"jpeg";
    const sx=e.crop.x*e.w,sy=e.crop.y*e.h,sw=Math.max(1,e.crop.w*e.w),sh=Math.max(1,e.crop.h*e.h);
    let ow,oh;
    if(exactChk.checked&&outPx.w>0&&outPx.h>0){ow=outPx.w;oh=outPx.h}else{ow=Math.round(sw);oh=Math.round(sh)}
    const cv=document.createElement("canvas");cv.width=ow;cv.height=oh;
    const cx=cv.getContext("2d");if(fmt==="jpeg"){cx.fillStyle="#fff";cx.fillRect(0,0,ow,oh)}
    cx.drawImage(e.img,sx,sy,sw,sh,0,0,ow,oh);
    const mime="image/"+fmt,ext=fmt==="jpeg"?"jpg":fmt;
    let blob,unmet=false;const targetKB=parseFloat(targetKbInp.value)||0;
    if(targetChk.checked&&targetKB>0&&(fmt==="jpeg"||fmt==="webp")){
      const targetBytes=targetKB*1024;let lo=0.05,hi=0.95,best=null;
      for(let i=0;i<7;i++){const q=(lo+hi)/2;const b=await new Promise(r=>cv.toBlob(r,mime,q));if(b&&b.size<=targetBytes){best=b;lo=q}else hi=q}
      if(best)blob=best;else{blob=await new Promise(r=>cv.toBlob(r,mime,0.05));unmet=true}
    }else{
      blob=await new Promise(r=>cv.toBlob(r,mime,Math.min(100,Math.max(5,parseFloat(qInp.value)||82))/100));
    }
    releaseCanvas(cv);
    return{blob:blob,name:e.name.replace(/\.[^.]+$/,"")+"."+ext,ow:ow,oh:oh,unmet:unmet,targetKB:targetKB};
  }
  root.querySelector("[data-go]").addEventListener("click",async()=>{
    if(!entries.length){statusBox(s,"err","Add at least one image.");return}
    if(exactChk.checked&&!(outPx.w>0&&outPx.h>0)){statusBox(s,"err","Enter a valid output width and height first (or untick exact size).");return}
    /* v1.3.5 (audit #1 Issues 5+6): preflight from the known dimensions. */
    const pre=await preflightSheet(workloadLimits("image-batch",{images:entries.filter(e=>e.img).map(e=>({w:e.w,h:e.h})),count:entries.length}),"Processing "+entries.length+" image(s)");
    if(pre==="cancel"){statusBox(s,"info","Processing cancelled before it started — nothing was downloaded.");return}
    const hv=beginHeavy("img-process");
    if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    const goBtn=root.querySelector("[data-go]");goBtn.disabled=true; /* one memory-heavy job at a time, with a clear busy state */
    const res=root.querySelector("[data-results]");res.innerHTML="";
    const imgProg=createProgress(s);
    const imgTotal=entries.filter(e=>e.img).length;
    imgProg.start({total:imgTotal,unit:"images",stage:"Processing images…",cancellable:true});
    try{
      const zip=new MiniZip();let html='<div class="thumbs">';let unmetCount=0,doneImgs=0,cancelled=false;
      for(const e of entries){
        if(!e.img)continue;
        if(imgProg.cancelled()){cancelled=true;break} /* safe between images: nothing partial is offered as a finished batch */
        const r=await processOne(e);zip.file(r.name,r.blob);const u=URL.createObjectURL(r.blob);resultUrls.push(u);
        if(r.unmet)unmetCount++;
        doneImgs++;imgProg.update(doneImgs,"Processing images — "+esc(r.name)+" done");
        html+='<div class="thumb"><img src="'+u+'" alt=""><div class="tbar"><span class="n">'+esc(r.name)+'<br>'+r.ow+' × '+r.oh+' px · '+fmtBytes(r.blob.size)+(r.unmet?'<br><span style="color:var(--danger);font-weight:700">Could not fit under '+r.targetKB+' KB — smallest possible at this size &amp; dimensions.</span>':"")+'</span><a class="btn small" href="'+u+'" download="'+esc(r.name)+'">Save</a></div></div>';
      }
      if(cancelled){imgProg.fail();statusBox(s,"info","Processing cancelled after "+doneImgs+" of "+imgTotal+" image(s) — no batch was downloaded. Run Process again when ready.");endHeavy(hv);goBtn.disabled=false;return}
      html+='</div>';if(entries.length>1)html+='<div style="margin-top:12px"><button class="btn primary block" data-zip>Download all as ZIP</button></div>';
      res.innerHTML=html;const zb=res.querySelector("[data-zip]");if(zb)zb.addEventListener("click",async()=>download(await zip.generateAsync(),smartName("Images","zip")));
      imgProg.done();
      statusBox(s,unmetCount?"info":"ok","Done — "+entries.length+" image(s) processed."+(unmetCount?" <b>"+unmetCount+" image(s) could not fit under the target size</b> — see the warnings on those results.":""));
    }catch(e){imgProg.fail();statusBox(s,"err","Processing failed: "+esc(e.message||e))}
    finally{endHeavy(hv);goBtn.disabled=false}
  });
  /* Leaving the tool releases every source/preview/result object URL. */
  onToolCleanup(()=>{entries.forEach(e=>{if(e.pvurl)URL.revokeObjectURL(e.pvurl);if(e.url)URL.revokeObjectURL(e.url)});resultUrls.forEach(u=>URL.revokeObjectURL(u))});
  const hf=takeHandoff("img-tools");if(hf)addFiles([hf]);
};

/* ============ Redact image ============ */
RENDER["redact"]=function(root){
  root.innerHTML='<div class="panel">'+pickPanelHTML("image/*","Choose a screenshot or photo")
    +'<div data-ed class="hidden"><div class="row"><div><label class="f">Cover style</label><select data-style><option value="black">Solid black</option><option value="blur">Blur</option><option value="pixel">Pixelate</option></select></div></div>'
    +'<p class="kbd-note">Drag on the image to draw a box over each name, number or face. Boxes are burned into the exported image — they cannot be undone.</p>'
    +'<canvas class="stage" data-cv width="600" height="400"></canvas>'
    +'<div class="row" style="margin-top:10px"><button class="btn" data-undo>Undo last box</button><button class="btn" data-clear>Clear all</button></div>'
    +'<div class="row" style="margin-top:10px"><div><label class="f">Export as</label><select data-fmt><option value="png">PNG</option><option value="jpeg">JPG</option></select></div></div>'
    +'<div style="margin-top:12px"><button class="btn primary block" data-go>Download redacted image</button></div></div>'
    +'<div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");const cv=root.querySelector("[data-cv]"),cx=cv.getContext("2d");
  let img=null,boxes=[];
  function redraw(){
    if(!img)return;cx.drawImage(img,0,0,cv.width,cv.height);
    boxes.forEach(b=>applyBox(b));
  }
  function applyBox(b){
    const st=root.querySelector("[data-style]").value;
    if(st==="black"){cx.fillStyle="#000";cx.fillRect(b.x,b.y,b.w,b.h)}
    else{const tmp=document.createElement("canvas");tmp.width=Math.max(1,Math.round(b.w));tmp.height=Math.max(1,Math.round(b.h));
      const tx=tmp.getContext("2d");tx.drawImage(cv,b.x,b.y,b.w,b.h,0,0,tmp.width,tmp.height);
      const sm=document.createElement("canvas");
      if(st==="blur"){sm.width=Math.max(2,Math.round(b.w/14));sm.height=Math.max(2,Math.round(b.h/14));sm.getContext("2d").drawImage(tmp,0,0,sm.width,sm.height);cx.imageSmoothingEnabled=true;cx.drawImage(sm,0,0,sm.width,sm.height,b.x,b.y,b.w,b.h)}
      else{sm.width=Math.max(2,Math.round(b.w/10));sm.height=Math.max(2,Math.round(b.h/10));sm.getContext("2d").drawImage(tmp,0,0,sm.width,sm.height);cx.imageSmoothingEnabled=false;cx.drawImage(sm,0,0,sm.width,sm.height,b.x,b.y,b.w,b.h);cx.imageSmoothingEnabled=true}
      releaseCanvas(tmp);releaseCanvas(sm); /* AUD-010: temp canvases are freed after each box, not left for GC */}
  }
  let curUrl=null;
  onToolCleanup(()=>{if(curUrl)URL.revokeObjectURL(curUrl);curUrl=null;releaseCanvas(cv)});
  wirePick(root,async f=>{
    /* AUD-001: snapshot the bytes into memory at selection time — the
       decode below is asynchronous, and Android can revoke the original
       picker File before it finishes (NotReadableError). */
    let src=f;
    try{src=await snapshotFile(f)}catch(e){
      if(e&&e.name==="NotReadableError"){statusBox(s,"err","Your phone couldn't read that image — pick it again, or choose it through the Files app instead of the gallery.");return}
    }
    if(curUrl)URL.revokeObjectURL(curUrl);
    const url=URL.createObjectURL(src);curUrl=url;const i=new Image();
    i.onload=()=>{img=i;cv.width=i.naturalWidth;cv.height=i.naturalHeight;boxes=[];redraw();root.querySelector("[data-ed]").classList.remove("hidden");statusBox(s,"ok","Loaded "+esc(f.name)+".");URL.revokeObjectURL(url);if(curUrl===url)curUrl=null};
    /* AUD-010: a failed decode used to fail SILENTLY (no onerror handler
       at all) — the user just never saw the editor open. Say what
       happened and what to try instead. */
    i.onerror=()=>{URL.revokeObjectURL(url);if(curUrl===url)curUrl=null;statusBox(s,"err","That image could not be opened — it may be corrupted, still downloading, or HEIC. Try a JPG or PNG copy instead.")};
    i.src=url;
  });
  let drag=null;
  function pos(e){const r=cv.getBoundingClientRect();return{x:(e.clientX-r.left)*cv.width/r.width,y:(e.clientY-r.top)*cv.height/r.height}}
  cv.addEventListener("pointerdown",e=>{if(!img)return;drag=pos(e);cv.setPointerCapture(e.pointerId)});
  cv.addEventListener("pointermove",e=>{if(!drag)return;const p=pos(e);redraw();cx.strokeStyle="#b3261e";cx.lineWidth=Math.max(2,cv.width/300);cx.setLineDash([8,6]);cx.strokeRect(Math.min(drag.x,p.x),Math.min(drag.y,p.y),Math.abs(p.x-drag.x),Math.abs(p.y-drag.y));cx.setLineDash([])});
  cv.addEventListener("pointerup",e=>{if(!drag)return;const p=pos(e);const b={x:Math.min(drag.x,p.x),y:Math.min(drag.y,p.y),w:Math.abs(p.x-drag.x),h:Math.abs(p.y-drag.y)};drag=null;if(b.w>4&&b.h>4)boxes.push(b);redraw()});
  root.querySelector("[data-undo]").addEventListener("click",()=>{boxes.pop();redraw()});
  root.querySelector("[data-clear]").addEventListener("click",()=>{boxes=[];redraw()});
  root.querySelector("[data-style]").addEventListener("change",redraw);
  root.querySelector("[data-go]").addEventListener("click",()=>{
    if(!img){statusBox(s,"err","Choose an image first.");return}
    if(!boxes.length){statusBox(s,"err","Draw at least one box first.");return}
    const fmt=root.querySelector("[data-fmt]").value;
    cv.toBlob(b=>{download(b,smartName("Redacted_Image",fmt==="jpeg"?"jpg":"png"));statusBox(s,"ok","Redacted image downloaded with "+boxes.length+" covered area(s).")},"image/"+fmt,0.92);
  });
  const hf=takeHandoff("redact");if(hf){const inp=root.querySelector("[data-pick-input]");const dt=new DataTransfer();dt.items.add(hf);inp.files=dt.files;inp.dispatchEvent(new Event("change"))}
};

/* ============ Remove metadata ============ */
RENDER["metadata"]=function(root){
  root.innerHTML='<div class="panel">'+pickPanelHTML("image/*","Choose a photo")
    +'<div data-info></div>'
    +'<div style="margin-top:14px"><button class="btn primary block" data-go disabled>Download clean copy</button></div><div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");let file=null;
  /* v1.2.1: the photo is only read when "Download clean copy" is
     tapped — a deferred read of the picker File that Android can
     refuse (NotReadableError). Snapshot its bytes into memory at
     selection time instead, so the later read always works. */
  wirePick(root,async f=>{
    let snap;
    try{snap=await snapshotFile(f)}
    catch(e){
      if(e&&e.name==="NotReadableError"){statusBox(s,"err","Your phone couldn't read that photo — pick it again.");return}
      snap=f;
    }
    file=snap;root.querySelector("[data-go]").disabled=false;
    root.querySelector("[data-info]").innerHTML='<div class="statgrid"><div class="stat"><b>'+fmtBytes(f.size)+'</b><span>original size</span></div><div class="stat"><b>'+esc(f.type||"image")+'</b><span>type</span></div></div><p class="kbd-note">The clean copy is re-encoded pixel-by-pixel, dropping EXIF, GPS location, camera model and timestamps.</p>';
    statusBox(s,"ok","Loaded "+esc(f.name)+".")});
  root.querySelector("[data-go]").addEventListener("click",()=>{
    if(!file)return;const url=URL.createObjectURL(file);const img=new Image();
    img.onload=()=>{URL.revokeObjectURL(url);const cv=document.createElement("canvas");cv.width=img.naturalWidth;cv.height=img.naturalHeight;const cx=cv.getContext("2d");
      const fmt=file.type.includes("png")?"png":file.type.includes("webp")?"webp":"jpeg";
      if(fmt==="jpeg"){cx.fillStyle="#fff";cx.fillRect(0,0,cv.width,cv.height)}
      cx.drawImage(img,0,0);
      cv.toBlob(b=>{download(b,smartName("Clean_Photo",fmt==="jpeg"?"jpg":fmt));statusBox(s,"ok","Clean copy downloaded ("+fmtBytes(b.size)+") — metadata stripped.");releaseCanvas(cv)},"image/"+fmt,0.95)};
    img.onerror=()=>URL.revokeObjectURL(url);
    img.src=url;
  });
  const hf=takeHandoff("metadata");if(hf){const inp=root.querySelector("[data-pick-input]");const dt=new DataTransfer();dt.items.add(hf);inp.files=dt.files;inp.dispatchEvent(new Event("change"))}
};
/* ============ CSV Charts ============ */
RENDER["charts"]=function(root){
  const {st}=loadTableUI(root,".csv,.xlsx,.xls");
  const body=root.querySelector("[data-body]");
  st.onLoad=()=>{
    if(!st.rows||!st.rows.length){body.innerHTML='<p class="empty-note">This sheet is empty — there is nothing to chart.</p>';return}
    const head=st.rows[0].map((h,i)=>isBlank(h)?"Column "+(i+1):String(h));
    body.innerHTML='<div class="row"><div><label class="f">Labels (X)</label><select data-x>'+head.map((h,i)=>'<option value="'+i+'">'+esc(h)+'</option>').join("")+'</select></div>'
      +'<div><label class="f">Values (Y)</label><select data-y>'+head.map((h,i)=>'<option value="'+i+'" '+(i===1?"selected":"")+'>'+esc(h)+'</option>').join("")+'</select></div>'
      +'<div><label class="f">Chart type</label><select data-type><option value="bar">Bar</option><option value="line">Line</option><option value="pie">Pie</option></select></div></div>'
      +'<label class="f">Chart title</label><input type="text" data-title placeholder="e.g. Monthly fee collection">'
      +'<div style="margin-top:12px"><button class="btn primary block" data-draw>Draw chart</button></div>'
      +'<div data-canvas style="margin-top:14px"></div>';
    body.querySelector("[data-draw]").addEventListener("click",()=>{
      const xi=+body.querySelector("[data-x]").value,yi=+body.querySelector("[data-y]").value,type=body.querySelector("[data-type]").value;
      const agg=new Map();
      for(let r=1;r<st.rows.length;r++){const lab=cellStr(st.rows[r][xi])||"(blank)";const v=numOrNull(st.rows[r][yi]);if(v==null)continue;agg.set(lab,(agg.get(lab)||0)+v)}
      const items=[...agg.entries()].slice(0,40);
      const wrap=body.querySelector("[data-canvas]");
      if(!items.length){wrap.innerHTML='<p class="empty-note">No numeric values found in the chosen Y column.</p>';return}
      const cv=document.createElement("canvas");cv.width=960;cv.height=560;cv.style.maxWidth="100%";const cx=cv.getContext("2d");
      cx.fillStyle="#ffffff";cx.fillRect(0,0,960,560);
      const ink="#1d1a15",mut="#57534a";
      const palette=["#0c6b58","#d97706","#2563eb","#b3261e","#7c3aed","#0e7490","#a16207","#be185d","#4d7c0f","#9333ea"];
      const title=body.querySelector("[data-title]").value.trim();
      cx.fillStyle=ink;cx.font="bold 24px Georgia,serif";cx.textAlign="center";if(title)cx.fillText(title,480,38);
      const maxV=Math.max(...items.map(i=>i[1]),0),minV=Math.min(0,...items.map(i=>i[1]));
      if(type==="pie"){
        const total=items.reduce((a,i)=>a+i[1],0);let ang=-Math.PI/2;const cxp=330,cyp=300,R=200;
        items.forEach((it,i)=>{const a2=ang+(it[1]/total)*Math.PI*2;cx.beginPath();cx.moveTo(cxp,cyp);cx.arc(cxp,cyp,R,ang,a2);cx.closePath();cx.fillStyle=palette[i%palette.length];cx.fill();ang=a2});
        cx.font="15px system-ui";cx.textAlign="left";
        items.forEach((it,i)=>{const y=130+i*30;cx.fillStyle=palette[i%palette.length];cx.fillRect(590,y-13,16,16);cx.fillStyle=ink;cx.fillText(it[0]+" — "+fmtNum(it[1])+" ("+Math.round(it[1]/total*100)+"%)",614,y)});
      }else{
        const L=80,B=490,T=70,W=840,H=B-T,range=(maxV-minV)||1;
        const y0=T+H*(maxV/range);
        cx.strokeStyle=mut;cx.fillStyle=mut;cx.font="13px system-ui";cx.textAlign="right";
        for(let g=0;g<=5;g++){const v=minV+range*g/5,y=T+H-(H*g/5);cx.beginPath();cx.moveTo(L,y);cx.lineTo(L+W,y);cx.globalAlpha=0.25;cx.stroke();cx.globalAlpha=1;cx.fillText(fmtNum(v),L-8,y+4)}
        cx.strokeStyle=ink;cx.beginPath();cx.moveTo(L,T);cx.lineTo(L,B);cx.lineTo(L+W,B);cx.stroke();
        const step=W/items.length,bw=Math.min(56,step*0.62);
        cx.textAlign="center";
        if(type==="line"){cx.strokeStyle=palette[0];cx.lineWidth=3;cx.beginPath();
          items.forEach((it,i)=>{const x=L+step*i+step/2,y=T+H*((maxV-it[1])/range);i?cx.lineTo(x,y):cx.moveTo(x,y)});cx.stroke();cx.lineWidth=1;
          items.forEach((it,i)=>{const x=L+step*i+step/2,y=T+H*((maxV-it[1])/range);cx.beginPath();cx.arc(x,y,4.5,0,7);cx.fillStyle=palette[0];cx.fill()});
        }else items.forEach((it,i)=>{const x=L+step*i+(step-bw)/2,y=T+H*((maxV-it[1])/range);cx.fillStyle=palette[i%palette.length];cx.fillRect(x,y,bw,y0-y||0);if(it[1]<0)cx.fillRect(x,y0,bw,y-y0)});
        cx.fillStyle=ink;cx.font="bold 13px system-ui";
        items.forEach((it,i)=>{const x=L+step*i+step/2,y=T+H*((maxV-it[1])/range);cx.fillText(fmtNum(it[1]),x,Math.min(y,y0)-8)});
        cx.fillStyle=mut;cx.font="12.5px system-ui";
        items.forEach((it,i)=>{const x=L+step*i+step/2;cx.save();cx.translate(x,B+14);if(items.length>8){cx.rotate(-0.5);cx.textAlign="right"}cx.fillText(String(it[0]).slice(0,16),0,0);cx.restore()});
      }
      wrap.innerHTML="";wrap.appendChild(cv);
      const dl=document.createElement("button");dl.className="btn primary block";dl.style.marginTop="12px";dl.textContent="Download chart as PNG";
      dl.addEventListener("click",()=>cv.toBlob(b=>download(b,smartName("Chart","png")),"image/png"));
      wrap.appendChild(dl);
    });
  };
  const hf=takeHandoff("charts");if(hf)loadHandoff(root,hf);
};
