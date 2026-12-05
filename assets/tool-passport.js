"use strict";
/* Lazy tool module — Passport Photo Studio (v1.2.4: Cloudflare
   Turnstile bot verification gates the one cloud step — the official
   Turnstile script is lazy-loaded only when Remove Background is
   tapped, a fresh single-use token is obtained BEFORE any upload,
   the photo is sent only after verification passes (token in the
   X-Turnstile-Token header, raw body and Content-Type unchanged),
   and the widget is removed after every operation; v1.2.3: AI processing
   lock — while background removal runs, every route that could
   replace the photo is disabled and setFile() refuses to run, so a
   photo can no longer be changed mid-request; v1.2.1: Android file
   handling hotfix — the picked photo is snapshotted into memory at
   selection time and the original picker File is never re-read).
   Loaded on demand by openTool() via TOOL_MODULES. Everything runs
   on-device EXCEPT the one optional, clearly-labelled cloud step:
   tapping "Remove background" sends that single photo to the toolbox's
   own Cloudflare Worker (POST raw image bytes, no key, no FormData)
   and receives a transparent PNG back. The photo is never stored by
   this app — not in localStorage, not in IndexedDB — and is only ever
   uploaded on that explicit tap.
   Pure maths (layout, unit conversion, KB-target search, magic-byte
   sniffing) lives between the PASSPORT-CORE markers for Node testing. */
/*PASSPORT-CORE-START*/
const PP_API="https://chirags-toolbox-api.city16448.workers.dev/remove-background";
const PP_MAX_UPLOAD=5*1024*1024;
/* v1.2.4 Cloudflare Turnstile (bot verification for the one cloud
   step). The site key is PUBLIC by design — it ships in the page and
   only identifies this site's widget; the secret key exists solely
   inside the Cloudflare Worker and never appears in frontend code.
   The script URL is the official explicit-render build; it is loaded
   lazily, only when Remove Background is tapped, and is never part
   of the offline pack. */
const PP_TURNSTILE_KEY="0x4AAAAAAGhgQ1XLkFI106LN";
const PP_TURNSTILE_SRC="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const PP_TURNSTILE_ACTION="remove_background";
const PP_PHOTO_PRESETS=[
 {id:"35x45",label:"35 × 45 mm — India passport / most visas",w:35,h:45},
 {id:"35x35",label:"35 × 35 mm",w:35,h:35},
 {id:"25x35",label:"25 × 35 mm",w:25,h:35},
 {id:"30x40",label:"30 × 40 mm",w:30,h:40},
 {id:"33x48",label:"33 × 48 mm — China visa",w:33,h:48},
 {id:"2x2in",label:"50.8 × 50.8 mm — US passport / visa (2 × 2 in)",w:50.8,h:50.8}
];
const PP_PAPERS=[
 {id:"a4",label:"A4 — 210 × 297 mm",w:210,h:297},
 {id:"a3",label:"A3 — 297 × 420 mm",w:297,h:420},
 {id:"letter",label:"Letter — 215.9 × 279.4 mm",w:215.9,h:279.4},
 {id:"4x6",label:"4 × 6 in — 101.6 × 152.4 mm",w:101.6,h:152.4},
 {id:"5x7",label:"5 × 7 in — 127 × 177.8 mm",w:127,h:177.8}
];
function ppMmToPt(mm){return mm*72/25.4}
function ppMmToPx300(mm){return Math.round(mm/25.4*300)}
function ppValidDim(v){return isFinite(v)&&v>=10&&v<=100}
/* Grid layout in millimetres. Positions are top-left corners in mm,
   origin at the paper's top-left. Returns cols/rows of 0 when the
   photo cannot fit inside the margins at all. */
function ppLayout(paperW,paperH,photoW,photoH,margin,spacing,copies){
  const uw=paperW-2*margin, uh=paperH-2*margin;
  const cols=photoW>0?Math.max(0,Math.floor((uw+spacing)/(photoW+spacing))):0;
  const rows=photoH>0?Math.max(0,Math.floor((uh+spacing)/(photoH+spacing))):0;
  const perPage=cols*rows;
  const pages=perPage>0?Math.ceil(copies/perPage):0;
  const positions=[];
  if(perPage>0){
    for(let i=0;i<copies;i++){
      const onPage=i%perPage, page=Math.floor(i/perPage);
      const c=onPage%cols, r=Math.floor(onPage/cols);
      positions.push({page:page,x:margin+c*(photoW+spacing),y:margin+r*(photoH+spacing)});
    }
  }
  return {cols:cols,rows:rows,perPage:perPage,pages:pages,positions:positions,fits:perPage>0};
}
/* Magic-byte sniffing for the three uploadable formats plus PNG
   (the API response). Returns "jpeg" | "png" | "webp" | null. */
function ppSniffImage(b){
  if(!b||b.length<4)return null;
  if(b[0]===0x89&&b[1]===0x50&&b[2]===0x4E&&b[3]===0x47)return "png";
  if(b[0]===0xFF&&b[1]===0xD8&&b[2]===0xFF)return "jpeg";
  if(b[0]===0x52&&b[1]===0x49&&b[2]===0x46&&b[3]===0x46&&b.length>11&&b[8]===0x57&&b[9]===0x45&&b[10]===0x42&&b[11]===0x50)return "webp";
  return null;
}
function ppContentType(kind){return kind==="png"?"image/png":kind==="webp"?"image/webp":"image/jpeg"}
/* Non-image signatures that must be rejected as "not a photo" (the
   same three kinds the app-wide sniffKind blocks). Kept inside the
   core so the snapshot logic below stays testable on its own. */
function ppBlockedKind(b){
  if(!b||b.length<4)return null;
  if(b[0]===0x25&&b[1]===0x50&&b[2]===0x44&&b[3]===0x46)return "pdf"; /* %PDF */
  if(b[0]===0x50&&b[1]===0x4B&&(b[2]===0x03||b[2]===0x05||b[2]===0x07))return "zip"; /* xlsx/docx/zip */
  if(b[0]===0xD0&&b[1]===0xCF&&b[2]===0x11&&b[3]===0xE0)return "ole"; /* legacy .xls/.doc */
  return null;
}
/* v1.2.1 Android file-handling hotfix. Read the picked file's bytes
   EXACTLY ONCE, immediately at selection time, and build an
   independent memory-backed File/Blob from them. Android Chrome can
   revoke access to the original gallery/camera File once the picker
   input is reset or some time passes — every later read then throws
   NotReadableError ("The requested file could not be read, typically
   due to permission problems…"), which is why the preview (decoded
   from the first read) worked in v1.2.0 but Remove Background (a
   second read of the retained File in prepareUpload) failed. The
   snapshot's bytes live in page memory, so decoding, re-reading and
   uploading can happen any number of times afterwards. The single
   read's bytes also carry the signature validation (kind + blocked),
   so nothing ever needs to touch the original file again. Returns
   {blob, kind, blocked, name, size} — kind is the ppSniffImage
   result (null for e.g. HEIC), blocked is "pdf"|"zip"|"ole"|null.
   The Blob constructor copies the bytes into its own storage, so the
   caller's raw buffer is not retained alongside it. */
async function ppSnapshotFile(file){
  const buf=new Uint8Array(await file.arrayBuffer());
  const kind=ppSniffImage(buf);
  const blocked=ppBlockedKind(buf);
  const mime=kind?ppContentType(kind):(file.type||"");
  let blob=null;
  if(typeof File==="function"){try{blob=new File([buf],file.name||"photo",{type:mime})}catch(e){blob=null}}
  if(!blob)blob=new Blob([buf],{type:mime});
  return {blob:blob,kind:kind,blocked:blocked,name:file.name||"",size:blob.size};
}
/* Upload decision, made ONLY from the snapshot (never the original
   file): the stored memory blob goes to the API unchanged when its
   sniffed kind is one the API takes and it fits the 5 MB cap.
   Anything else (too big, or a format like HEIC that the API does
   not take) returns direct:false and the caller re-encodes from the
   already-decoded image via canvas instead. */
function ppUploadPlan(snap){
  if(snap&&snap.blob&&snap.kind&&snap.blob.size<=PP_MAX_UPLOAD)return {direct:true,blob:snap.blob,type:ppContentType(snap.kind)};
  return {direct:false};
}
/* Exact-KB JPEG search. encode(scale, quality) must return (a promise
   of) an object with a numeric .size (a Blob in the browser). Binary-
   searches quality at full size first; only if even the lowest
   quality is too big does it step the scale down (×0.8, up to 4
   steps). Returns {blob, quality, scale, over} — over:true means the
   target could not be reached and blob is the smallest achieved;
   sizes are "at or under" the target, never claimed byte-exact. */
async function ppEncodeToTarget(encode,targetBytes){
  let scale=1, smallest=null;
  for(let step=0;step<5;step++){
    const loBlob=await encode(scale,0.05);
    if(!smallest||loBlob.size<smallest.blob.size)smallest={blob:loBlob,quality:0.05,scale:scale,over:true};
    if(loBlob.size<=targetBytes){
      let lo=0.05, hi=1, best=loBlob, bestQ=0.05;
      for(let i=0;i<7;i++){
        const mid=(lo+hi)/2, b=await encode(scale,mid);
        if(b.size<=targetBytes){best=b;bestQ=mid;lo=mid}else{hi=mid}
      }
      return {blob:best,quality:bestQ,scale:scale,over:false};
    }
    scale*=0.8;
  }
  return smallest;
}
/* 300 DPI metadata (AUD-008). Canvas encoders write JFIF/PNG files with
   no density information, so the exports only had 300 DPI-equivalent
   PIXEL dimensions — viewers and printers assumed 72/96 DPI. These
   helpers stamp the real density: JFIF APP0 units+density for JPEG,
   a pHYs chunk (11811 px/m) for PNG. Both return a NEW Uint8Array, or
   null when the bytes are not that format. The stamp is tiny (JPEG:
   0–20 bytes; PNG: 21 bytes) and callers apply it BEFORE any
   target-KB size check, so a size limit is never silently broken by
   metadata added afterwards. */
function ppJpegDpi300(b){
  if(!b||b.length<4||b[0]!==0xFF||b[1]!==0xD8)return null;
  const D=300;
  if(b[2]===0xFF&&b[3]===0xE0){
    const len=(b[4]<<8)|b[5];
    /* Existing JFIF APP0: patch units + densities in a copy. */
    if(len>=16&&b[6]===0x4A&&b[7]===0x46&&b[8]===0x49&&b[9]===0x46&&b[10]===0){
      const out=new Uint8Array(b);
      out[13]=1;out[14]=(D>>8)&255;out[15]=D&255;out[16]=(D>>8)&255;out[17]=D&255;
      return out;
    }
  }
  /* No JFIF header: insert a standard APP0 right after the SOI marker. */
  const app0=[0xFF,0xE0,0x00,0x10,0x4A,0x46,0x49,0x46,0x00,0x01,0x01,0x01,(D>>8)&255,D&255,(D>>8)&255,D&255,0x00,0x00];
  const out=new Uint8Array(b.length+app0.length);
  out.set(b.subarray(0,2),0);out.set(app0,2);out.set(b.subarray(2),2+app0.length);
  return out;
}
function ppCrc32(bytes){
  let table=ppCrc32._t;
  if(!table){table=[];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;table.push(c)}ppCrc32._t=table}
  let c=0xFFFFFFFF;
  for(let i=0;i<bytes.length;i++)c=table[(c^bytes[i])&0xFF]^(c>>>8);
  return (c^0xFFFFFFFF)>>>0;
}
function ppPngDpi300(b){
  if(!b||b.length<8||ppSniffImage(b)!=="png")return null;
  const ppm=Math.round(300/0.0254); /* 11811 pixels per metre */
  let off=8, ihdrEnd=-1, physAt=-1;
  while(off+12<=b.length){
    const len=((b[off]<<24)|(b[off+1]<<16)|(b[off+2]<<8)|b[off+3])>>>0;
    const type=String.fromCharCode(b[off+4],b[off+5],b[off+6],b[off+7]);
    if(type==="IHDR")ihdrEnd=off+8+len+4;
    else if(type==="pHYs"){physAt=off;break}
    else if(type==="IDAT"||type==="IEND")break;
    off+=8+len+4;
  }
  const data=[(ppm>>>24)&255,(ppm>>>16)&255,(ppm>>>8)&255,ppm&255,(ppm>>>24)&255,(ppm>>>16)&255,(ppm>>>8)&255,ppm&255,1];
  if(physAt>=0){
    const len=((b[physAt]<<24)|(b[physAt+1]<<16)|(b[physAt+2]<<8)|b[physAt+3])>>>0;
    if(len!==9)return null;
    const out=new Uint8Array(b);
    for(let i=0;i<9;i++)out[physAt+8+i]=data[i];
    const crc=ppCrc32(out.subarray(physAt+4,physAt+8+9));
    out[physAt+17]=(crc>>>24)&255;out[physAt+18]=(crc>>>16)&255;out[physAt+19]=(crc>>>8)&255;out[physAt+20]=crc&255;
    return out;
  }
  if(ihdrEnd<0)return null;
  const chunk=new Uint8Array(21);
  chunk[3]=9;
  chunk.set([0x70,0x48,0x59,0x73],4); /* "pHYs" */
  chunk.set(data,8);
  const crc=ppCrc32(chunk.subarray(4,17));
  chunk[17]=(crc>>>24)&255;chunk[18]=(crc>>>16)&255;chunk[19]=(crc>>>8)&255;chunk[20]=crc&255;
  const out=new Uint8Array(b.length+chunk.length);
  out.set(b.subarray(0,ihdrEnd),0);out.set(chunk,ihdrEnd);out.set(b.subarray(ihdrEnd),ihdrEnd+chunk.length);
  return out;
}
/*PASSPORT-CORE-END*/

/* v1.2.4: lazy loader for the official Turnstile script. It runs ONLY
   when Remove Background is tapped in this tool — never at app load,
   never for any other tool, never during offline editing or export —
   and the script is never cached into the offline pack (it is not in
   OFFLINE_FILES and the service worker never sees a request for it
   from anywhere else). A failed or hung load clears the cached
   promise so a later tap can try again, and rejects so the caller can
   tell the user verification could not load — WITHOUT uploading
   anything. The 20 s cap turns a blocked/hung script into that clear
   error instead of an endless wait. */
let _ppTsLoad=null;
function ppLoadTurnstile(){
  if(window.turnstile&&typeof window.turnstile.render==="function")return Promise.resolve(window.turnstile);
  if(_ppTsLoad)return _ppTsLoad;
  _ppTsLoad=new Promise((resolve,reject)=>{
    const s=document.createElement("script");
    s.src=PP_TURNSTILE_SRC;s.async=true;
    const timer=setTimeout(()=>fail(new Error("Turnstile script load timed out")),20000);
    function fail(e){clearTimeout(timer);_ppTsLoad=null;try{s.remove()}catch(err){}reject(e)}
    s.onload=()=>{
      clearTimeout(timer);
      if(window.turnstile&&typeof window.turnstile.render==="function")resolve(window.turnstile);
      else fail(new Error("Turnstile script loaded without its API"));
    };
    s.onerror=()=>fail(new Error("Turnstile script failed to load"));
    document.head.appendChild(s);
  });
  return _ppTsLoad;
}

RENDER["passport-photo"]=function(root){
  const S={
    snap:null,          /* memory-backed snapshot of the chosen photo (ppSnapshotFile); the original picker File is never retained */
    origImg:null,       /* decoded original (ImageBitmap|HTMLImageElement) */
    cutImg:null,        /* decoded background-removed PNG, or null */
    cutUrl:null,        /* object URL of the cutout blob (revoked on cleanup) */
    useCut:false,
    work:null,          /* canvas: current source with 90° steps applied */
    zoom:1, ox:0, oy:0, rot:0, quarter:0,
    bright:0, contrast:0,
    bg:"white", bgCustom:"#87b5e5",
    photoW:35, photoH:45,
    busy:false, aborter:null, cancelFlag:false, timeoutFlag:false,
    /* v1.2.4: while a Turnstile verification is pending, this holds the
       function that rejects its promise — the Cancel button and the
       tool-cleanup path call it so cancelling aborts the verification
       wait immediately, not just the fetch. Null at all other times. */
    verifyReject:null,
    /* AUD-003 generation counters: photoGen increments every time a new
       photo is selected (and when the tool is left); reqGen increments
       every time a background-removal request starts, is cancelled or
       is superseded. An async step that wakes up with a stale counter
       knows its result belongs to a photo/request that no longer exists
       and must dispose of it WITHOUT touching current state. */
    photoGen:0, reqGen:0, a3Warned:false
  };
  const BG_COLORS={white:"#ffffff",blue:"#0066cc",red:"#d92323"};
  root.innerHTML=
  /* ---------- 1 · photo ---------- */
  '<div class="panel"><h2>1 · Your photo</h2>'
  + pickPanelHTML("image/jpeg,image/png,image/webp","Choose a photo from the gallery")
  +'<div class="row" style="margin-top:10px"><button type="button" class="btn" data-camera>Take a photo</button>'
  +'<input type="file" class="hidden" data-camera-input accept="image/*" capture="environment" aria-label="Take a photo with the camera">'
  +'<button type="button" class="btn" data-change-photo disabled>Change photo</button></div>'
  +'<p class="kbd-note" data-fileinfo>No photo chosen yet. You can also drag &amp; drop a photo onto the editor below.</p>'
  +'<div style="border:1px solid var(--line);border-radius:10px;padding:12px;margin-top:6px">'
  +'<b>Optional: remove the background (online)</b>'
  +'<p style="margin:6px 0;color:var(--ink2);font-size:14.5px">Remove background first runs a quick Cloudflare bot check (Turnstile — it may show a short challenge in the box below), and only after that check passes is this photo uploaded to your Cloudflare Worker for AI processing. The verification token is single-use and is never stored. Keeping the original stays fully on-device. The photo is sent only when you tap the button below — never automatically — and this app never stores it.</p>'
  +'<div class="row"><button type="button" class="btn primary" data-remove-bg disabled>Remove background</button>'
  +'<button type="button" class="btn danger hidden" data-cancel-bg>Cancel</button></div>'
  +'<div data-turnstile class="hidden" style="margin-top:10px" role="group" aria-label="Cloudflare bot verification challenge"></div>'
  +'<div data-cutseg class="hidden" style="margin-top:10px"><div class="seg" role="group" aria-label="Which photo to use">'
  +'<button type="button" data-src="orig" aria-pressed="true">Original</button>'
  +'<button type="button" data-src="cut" aria-pressed="false">Background removed</button></div></div>'
  +'<div class="status" data-status1></div></div></div>'
  /* ---------- 2 · background & align ---------- */
  +'<div class="panel"><h2>2 · Background &amp; alignment</h2>'
  +'<label class="f">Background</label><div class="seg" role="group" aria-label="Background colour">'
  +'<button type="button" data-bg="white" aria-pressed="true">White</button>'
  +'<button type="button" data-bg="blue" aria-pressed="false">Blue</button>'
  +'<button type="button" data-bg="red" aria-pressed="false">Red</button>'
  +'<button type="button" data-bg="transparent" aria-pressed="false">Transparent</button>'
  +'<button type="button" data-bg="custom" aria-pressed="false">Custom</button></div>'
  +'<div data-customrow class="hidden"><label class="f">Custom colour</label><input type="color" data-bgcustom value="#87b5e5" aria-label="Custom background colour"></div>'
  +'<p class="kbd-note hidden" data-transnote>Transparent background: JPG and PDF downloads flatten it to white — download PNG to keep the transparency.</p>'
  +'<div data-editorwrap style="margin-top:10px;text-align:center">'
  +'<canvas data-editor width="660" height="849" tabindex="0" role="img" aria-label="Photo editor preview. Drag to move the photo; arrow keys move it too." style="max-width:min(100%,380px);width:100%;height:auto;border:1px solid var(--line);border-radius:8px;touch-action:none;background:#fff"></canvas></div>'
  +'<p class="kbd-note">Drag the photo to position it. The dashed oval and eye line are a framing guide only — they are never printed.</p>'
  +'<div class="row"><div><label class="f">Zoom <span data-zoomv>100%</span></label><input type="range" data-zoom min="100" max="400" value="100" aria-label="Zoom"></div>'
  +'<div><label class="f">Tilt <span data-rotv>0°</span></label><input type="range" data-rot min="-30" max="30" value="0" step="0.5" aria-label="Fine rotation in degrees"></div></div>'
  +'<div class="row" style="margin-top:6px"><button type="button" class="btn small" data-rotl aria-label="Rotate 90 degrees left">⟲ 90°</button>'
  +'<button type="button" class="btn small" data-rotr aria-label="Rotate 90 degrees right">⟳ 90°</button>'
  +'<button type="button" class="btn small" data-reset>Reset alignment</button></div>'
  +'<div class="row"><div><label class="f">Brightness <span data-brightv>0</span></label><input type="range" data-bright min="-50" max="50" value="0" aria-label="Brightness"></div>'
  +'<div><label class="f">Contrast <span data-contrastv>0</span></label><input type="range" data-contrast min="-50" max="50" value="0" aria-label="Contrast"></div></div>'
  +'<label class="checkline"><input type="checkbox" data-guide checked> Show face guide (oval + eye line)</label>'
  +'</div>'
  /* ---------- 3 · photo size ---------- */
  +'<div class="panel"><h2>3 · Photo size</h2>'
  +'<label class="f">Standard size</label><select data-preset aria-label="Passport photo size">'
  + PP_PHOTO_PRESETS.map(p=>'<option value="'+p.id+'">'+esc(p.label)+'</option>').join("")
  +'<option value="custom">Custom size…</option></select>'
  +'<div data-customsize class="hidden"><div class="row"><div><label class="f">Width (mm)</label><input type="number" data-cw min="10" max="100" step="0.1" value="35"></div>'
  +'<div><label class="f">Height (mm)</label><input type="number" data-ch min="10" max="100" step="0.1" value="45"></div></div></div>'
  +'<p class="kbd-note">Sizes are exact physical millimetres. Requirements differ by document and country — check the official size for your passport, visa or exam form before printing.</p>'
  +'<div class="status" data-status3></div></div>'
  /* ---------- 4 · print sheet ---------- */
  +'<div class="panel"><h2>4 · Print sheet &amp; downloads</h2>'
  +'<div class="row"><div><label class="f">Paper</label><select data-paper aria-label="Paper size">'
  + PP_PAPERS.map(p=>'<option value="'+p.id+'">'+esc(p.label)+'</option>').join("")+'</select></div>'
  +'<div><label class="f">Copies (1–200)</label><input type="number" data-copies min="1" max="200" step="1" value="8"></div></div>'
  +'<label class="f">Orientation</label><div class="seg" role="group" aria-label="Paper orientation">'
  +'<button type="button" data-orient="portrait" aria-pressed="true">Portrait</button>'
  +'<button type="button" data-orient="landscape" aria-pressed="false">Landscape</button></div>'
  +'<div class="row"><div><label class="f">Margin (mm)</label><input type="number" data-margin min="0" max="25" step="0.5" value="5"></div>'
  +'<div><label class="f">Gap between photos (mm)</label><input type="number" data-spacing min="0" max="20" step="0.5" value="3"></div></div>'
  +'<label class="checkline"><input type="checkbox" data-guides checked> Cutting guidelines</label>'
  +'<div data-sheetwrap style="text-align:center;margin-top:8px"><canvas data-sheet width="560" height="792" aria-label="Print sheet preview" style="max-width:100%;height:auto;border:1px solid var(--line);border-radius:8px;background:#fff"></canvas></div>'
  +'<p class="kbd-note" data-sheetinfo></p>'
  +'<label class="f">Target size for JPG downloads (optional)</label>'
  +'<div class="row"><input type="number" data-targetkb min="5" max="5120" step="1" placeholder="e.g. 200" aria-label="Target size in kilobytes"><span style="flex:1 1 150px;min-width:0;align-self:center;color:var(--ink2)">KB — JPGs are compressed to at or under this size</span></div>'
  +'<div style="margin-top:14px;display:flex;flex-wrap:wrap;gap:8px">'
  +'<button type="button" class="btn primary" data-dl-pdf>Download print-ready PDF</button>'
  +'<button type="button" class="btn" data-dl-sheetjpg>Sheet JPG</button>'
  +'<button type="button" class="btn" data-dl-sheetpng>Sheet PNG</button>'
  +'<button type="button" class="btn" data-dl-photojpg>Photo JPG</button>'
  +'<button type="button" class="btn" data-dl-photopng>Photo PNG</button>'
  +'<button type="button" class="btn" data-share-photo>Share photo</button></div>'
  +'<p class="kbd-note" style="margin-top:10px">Please note: a photo with a digitally removed or replaced background may not meet official passport, visa or ID requirements — check the rules for your document before using an edited photo.</p>'
  +'<div class="status" data-status4></div></div>';

  const q=a=>root.querySelector("[data-"+a+"]");
  const s1=q("status1"), s3=q("status3"), s4=q("status4");
  const editor=q("editor"), ectx=editor.getContext("2d");
  const sheetCv=q("sheet"), sctx=sheetCv.getContext("2d");

  function curImg(){return S.useCut&&S.cutImg?S.cutImg:S.origImg}
  function hasPhoto(){return !!S.origImg}

  /* ----- v1.2.3 AI processing lock -----
     While a background-removal request runs (S.busy — set
     synchronously at request start, BEFORE upload preparation), every
     route that could replace the photo is locked: Change Photo, the
     gallery picker panel + its hidden input (which also covers
     keyboard activation via pickKeys, since a disabled input cannot
     be opened), the camera button + camera input, and drag & drop
     onto the editor. Cancel and the status/processing messages stay
     live. As a backstop, setFile() itself refuses to run while
     S.busy, so no indirect event handler can bypass the lock. The
     lock is released by the request's own finally-block (guarded by
     the AUD-003 generation check, so a stale request can never
     unlock a newer one) and by the Cancel handler. */
  function setProcessingLock(on){
    const pickInp=root.querySelector("[data-pick-input]");
    const pickEl=root.querySelector("[data-pick]");
    q("change-photo").disabled=on||!S.snap;
    q("camera").disabled=on;
    q("camera-input").disabled=on;
    if(pickInp)pickInp.disabled=on;
    if(pickEl)pickEl.setAttribute("aria-disabled",on?"true":"false");
    editor.setAttribute("aria-disabled",on?"true":"false");
  }

  /* ----- decoding (EXIF orientation honoured where supported) ----- */
  async function decodeBlob(blob){
    if(typeof createImageBitmap==="function"){
      try{return await createImageBitmap(blob,{imageOrientation:"from-image"})}catch(e){}
      try{return await createImageBitmap(blob)}catch(e){}
    }
    return decodeFullImage(blob);
  }
  function imgDims(im){return {w:im.width||im.naturalWidth,h:im.height||im.naturalHeight}}

  /* ----- quarter-turn working copy ----- */
  function rebuildWork(){
    const im=curImg();
    if(S.work){releaseCanvas(S.work);S.work=null}
    if(!im)return;
    const {w,h}=imgDims(im);
    const cv=document.createElement("canvas");
    const q=((S.quarter%4)+4)%4;
    if(q%2===0){cv.width=w;cv.height=h}else{cv.width=h;cv.height=w}
    const cx=cv.getContext("2d");
    cx.translate(cv.width/2,cv.height/2);cx.rotate(q*Math.PI/2);
    cx.drawImage(im,-w/2,-h/2);
    S.work=cv;
  }

  /* ----- core draw: renders the framed photo into any ctx at W×H ----- */
  function drawPhoto(ctx,W,H,forExport){
    const bgc=S.bg==="custom"?S.bgCustom:BG_COLORS[S.bg];
    if(S.bg==="transparent"){
      if(!forExport){ /* checkerboard so transparency is visible */
        const s=Math.max(8,Math.round(W/16));
        for(let y=0;y<H;y+=s)for(let x=0;x<W;x+=s){ctx.fillStyle=((x/s+y/s)%2===0)?"#e8e8e8":"#c9c9c9";ctx.fillRect(x,y,s,s)}
      }
    }else{ctx.fillStyle=bgc;ctx.fillRect(0,0,W,H)}
    if(!S.work)return;
    const iw=S.work.width, ih=S.work.height;
    const cover=Math.max(W/iw,H/ih), sc=cover*S.zoom;
    ctx.save();
    ctx.translate(W/2+S.ox*W,H/2+S.oy*H);
    ctx.rotate(S.rot*Math.PI/180);
    if(S.bright||S.contrast){try{ctx.filter="brightness("+(1+S.bright/100)+") contrast("+(1+S.contrast/100)+")"}catch(e){}}
    ctx.drawImage(S.work,-iw*sc/2,-ih*sc/2,iw*sc,ih*sc);
    ctx.restore();
    if(!forExport&&q("guide").checked){
      ctx.save();
      ctx.strokeStyle="rgba(20,90,200,0.85)";ctx.lineWidth=Math.max(1.5,W/220);ctx.setLineDash([W/45,W/30]);
      ctx.beginPath();ctx.ellipse(W/2,H*0.46,W*0.235,H*0.335,0,0,Math.PI*2);ctx.stroke();
      ctx.beginPath();ctx.moveTo(W*0.30,H*0.44);ctx.lineTo(W*0.70,H*0.44);ctx.stroke();
      ctx.restore();
    }
  }
  function drawEditor(){
    const ratio=S.photoH/S.photoW;
    let W=660,H=Math.round(W*ratio);
    if(H>900){H=900;W=Math.round(H/ratio)}
    if(editor.width!==W||editor.height!==H){editor.width=W;editor.height=H}
    ectx.clearRect(0,0,W,H);
    if(!hasPhoto()){
      ectx.fillStyle="#f4f4f4";ectx.fillRect(0,0,W,H);
      ectx.fillStyle="#777";ectx.font="600 26px system-ui,sans-serif";ectx.textAlign="center";
      ectx.fillText("Choose a photo to begin",W/2,H/2);
      return;
    }
    drawPhoto(ectx,W,H,false);
  }

  /* ----- the finished photo at 300 DPI, rendered once and reused ----- */
  function renderPhoto300(flattenWhite){
    const W=ppMmToPx300(S.photoW), H=ppMmToPx300(S.photoH);
    const cv=document.createElement("canvas");cv.width=W;cv.height=H;
    const ctx=cv.getContext("2d");
    if(flattenWhite&&S.bg==="transparent"){ctx.fillStyle="#ffffff";ctx.fillRect(0,0,W,H)}
    drawPhoto(ctx,W,H,true);
    return cv;
  }
  function canvasBlob(cv,type,quality){
    return new Promise(res=>{if(cv.toBlob)cv.toBlob(res,type,quality);else res(null)});
  }

  /* ----- sheet layout + preview ----- */
  function sheetParams(){
    const paper=PP_PAPERS.find(p=>p.id===q("paper").value)||PP_PAPERS[0];
    const land=root.querySelector('[data-orient="landscape"]').getAttribute("aria-pressed")==="true";
    const pw=land?paper.h:paper.w, ph=land?paper.w:paper.h;
    let copies=parseInt(q("copies").value,10); if(!isFinite(copies))copies=1; copies=Math.min(200,Math.max(1,copies));
    let margin=parseFloat(q("margin").value); if(!isFinite(margin)||margin<0)margin=0; margin=Math.min(25,margin);
    let spacing=parseFloat(q("spacing").value); if(!isFinite(spacing)||spacing<0)spacing=0; spacing=Math.min(20,spacing);
    return {pw:pw,ph:ph,copies:copies,margin:margin,spacing:spacing,
      layout:ppLayout(pw,ph,S.photoW,S.photoH,margin,spacing,copies)};
  }
  function drawSheetPreview(){
    const P=sheetParams(), L=P.layout;
    const scale=560/P.pw, pageH=Math.round(P.ph*scale), gap=18;
    const pages=Math.max(1,L.pages);
    sheetCv.width=560; sheetCv.height=pages*pageH+(pages-1)*gap;
    sctx.clearRect(0,0,sheetCv.width,sheetCv.height);
    const photoCv=hasPhoto()?renderPhoto300(false):null;
    for(let pg=0;pg<pages;pg++){
      const oy=pg*(pageH+gap);
      sctx.fillStyle="#ffffff";sctx.fillRect(0,oy,560,pageH);
      sctx.strokeStyle="#bbb";sctx.strokeRect(0.5,oy+0.5,559,pageH-1);
      if(!L.fits)break;
      L.positions.filter(p=>p.page===pg).forEach(p=>{
        const x=p.x*scale,y=oy+p.y*scale,w=S.photoW*scale,h=S.photoH*scale;
        if(photoCv)sctx.drawImage(photoCv,x,y,w,h);
        else{sctx.fillStyle="#eee";sctx.fillRect(x,y,w,h)}
        if(q("guides").checked){sctx.save();sctx.strokeStyle="rgba(120,120,120,0.8)";sctx.setLineDash([4,3]);sctx.strokeRect(x,y,w,h);sctx.restore()}
      });
    }
    if(photoCv)releaseCanvas(photoCv);
    const info=q("sheetinfo");
    if(!L.fits){
      info.textContent="This photo size does not fit on the chosen paper with these margins. Reduce the margin or pick a bigger paper.";
    }else{
      info.textContent=L.perPage+" per page · "+L.pages+" page"+(L.pages===1?"":"s")+" · "+P.copies+" copies · each photo exactly "+S.photoW+" × "+S.photoH+" mm at 300 DPI.";
    }
    return P;
  }
  function refresh(){drawEditor();drawSheetPreview()}

  /* ----- file loading -----
     The picked File is read exactly once, immediately, into a
     memory-backed snapshot (ppSnapshotFile), and the image is decoded
     from that snapshot. Everything afterwards — background removal,
     any re-read — works from the snapshot, so an Android permission
     revocation on the original file can no longer break the tool
     mid-session. A failed first read, a non-photo file or an
     undecodable image leaves the previous photo (if any) untouched. */
  async function setFile(f){
    if(!f)return;
    /* v1.2.3 processing-lock backstop: while background removal is
       running, NO route may replace the photo — not the gallery
       picker, camera, Change Photo, drag & drop, or any indirect
       handler that reaches this function. The visible controls are
       disabled by setProcessingLock(); this guard covers the rest. */
    if(S.busy){statusBox(s1,"info","Background removal is still running — tap Cancel, or wait for it to finish, before changing the photo. Your current photo is unchanged.");return}
    /* AUD-003: a new photo supersedes everything in flight. Bump the
       photo generation, invalidate any running background-removal
       request and abort its fetch — its late response must never land
       on this new photo. This selection's own async steps re-check the
       generation after every await, so a photo picked a moment later
       wins and this one quietly steps aside. */
    const myGen=++S.photoGen;
    S.reqGen++;
    if(S.aborter){try{S.aborter.abort()}catch(e){}S.aborter=null}
    S.busy=false;S.cancelFlag=false;S.timeoutFlag=false;
    setProcessingLock(false); /* not busy (guard above): make sure no stale lock state survives into the new selection */
    q("cancel-bg").classList.add("hidden");
    q("remove-bg").disabled=true; /* until the new photo has loaded — a tap mid-load would upload the previous photo */
    let snap;
    try{
      snap=await ppSnapshotFile(f);
    }catch(e){
      if(myGen!==S.photoGen)return;
      q("remove-bg").disabled=!S.snap; /* the previous photo (if any) is untouched and still removable */
      if(e&&e.name==="NotReadableError")statusBox(s1,"err","Your phone couldn't read that photo — Android sometimes withdraws access to a just-picked gallery or camera file. Nothing was changed. Please pick the photo again; if it keeps happening, choose it through the Files app instead of the gallery.");
      else statusBox(s1,"err","Could not open that photo. "+esc((e&&e.message)||e));
      return;
    }
    if(myGen!==S.photoGen)return;
    if(snap.blocked){q("remove-bg").disabled=!S.snap;statusBox(s1,"err","Could not open that photo. That file is not a photo.");return}
    let im;
    try{
      im=await decodeBlob(snap.blob);
    }catch(e){if(myGen!==S.photoGen)return;q("remove-bg").disabled=!S.snap;statusBox(s1,"err","Could not open that photo. "+esc((e&&e.message)||e));return}
    if(myGen!==S.photoGen){if(im&&im.close)try{im.close()}catch(e){}return}
    if(S.origImg&&S.origImg.close)S.origImg.close();
    if(S.cutImg&&S.cutImg.close)S.cutImg.close();
    if(S.cutUrl)URL.revokeObjectURL(S.cutUrl);
    S.snap=snap;S.origImg=im;S.cutImg=null;S.cutUrl=null;S.useCut=false;S.quarter=0;
    resetAlign();
    q("fileinfo").textContent=snap.name+" · "+fmtBytes(snap.size)+(snap.kind?" · "+snap.kind.toUpperCase():"");
    q("remove-bg").disabled=false; q("change-photo").disabled=false;
    q("cutseg").classList.add("hidden");
    root.querySelector('[data-src="orig"]').setAttribute("aria-pressed","true");
    root.querySelector('[data-src="cut"]').setAttribute("aria-pressed","false");
    statusBox(s1,"ok","Photo loaded. Adjust the background and alignment below — or tap Remove background for the AI cutout.");
    rebuildWork();refresh();
  }
  const setPick=wirePick(root,setFile);
  q("camera-input").addEventListener("change",async e=>{
    const inp=e.target,f=inp.files&&inp.files[0];
    /* Reset only AFTER setFile's first (and only) read of the file has
       finished: resetting value="" earlier can revoke Android's access
       to the camera/gallery file while that read is still in flight.
       Resetting afterwards still lets the same photo be picked again. */
    try{await setFile(f)}finally{inp.value=""}
  });
  q("camera").addEventListener("click",()=>{if(S.busy)return;q("camera-input").click()});
  q("change-photo").addEventListener("click",()=>{if(S.busy)return;const inp=root.querySelector("[data-pick-input]");if(inp)inp.click()});
  ["dragover","dragleave","drop"].forEach(ev=>editor.addEventListener(ev,e=>{e.preventDefault();if(ev==="drop"&&!S.busy&&e.dataTransfer&&e.dataTransfer.files[0])setFile(e.dataTransfer.files[0])}));

  /* ----- background removal (the one cloud step) ----- */
  async function prepareUpload(){
    /* Works ONLY from the memory snapshot taken at selection time —
       the original picker File is never re-read (that deferred re-read
       was the Android NotReadableError), and the signature kind stored
       with the snapshot is reused instead of being re-derived from
       another read. */
    const plan=ppUploadPlan(S.snap);
    if(plan.direct)return {blob:plan.blob,type:plan.type,note:null};
    /* Too big, or a format the API does not take (e.g. HEIC): make a
       smaller JPEG copy on-device from the decoded image, max
       dimension 2048. */
    const im=S.origImg, {w,h}=imgDims(im);
    const maxDim=2048, sc=Math.min(1,maxDim/Math.max(w,h));
    const cv=document.createElement("canvas");
    cv.width=Math.max(1,Math.round(w*sc));cv.height=Math.max(1,Math.round(h*sc));
    cv.getContext("2d").drawImage(im,0,0,cv.width,cv.height);
    let blob=null;
    for(const qual of [0.92,0.85,0.75,0.6]){
      blob=await canvasBlob(cv,"image/jpeg",qual);
      if(blob&&blob.size<=PP_MAX_UPLOAD)break;
    }
    releaseCanvas(cv);
    if(!blob||blob.size>PP_MAX_UPLOAD)throw new Error("This photo is too large to shrink under the 5 MB upload limit on this device. Keeping the original instead.");
    return {blob:blob,type:"image/jpeg",note:"Your photo was "+fmtBytes(S.snap.size)+", so a smaller copy ("+fmtBytes(blob.size)+") was made on this device to fit the 5 MB upload limit. Only that copy is sent."};
  }
  /* ----- v1.2.4 Cloudflare Turnstile bot verification -----
     One fresh, single-use token per background-removal operation. The
     widget is rendered explicitly into [data-turnstile] only for the
     duration of the check and removed after every operation; the
     token lives only in a local variable in the request handler, is
     sent exactly once in the X-Turnstile-Token header, and is never
     persisted (not localStorage, not IndexedDB, not the offline
     pack). Expired, timed-out and error callbacks mark the token
     dead — it is never reused, and no upload happens without a
     token: there is deliberately no unverified fallback path. */
  let tsWidgetId=null;
  function tsCleanup(){
    if(tsWidgetId!==null){
      try{if(window.turnstile&&typeof window.turnstile.remove==="function")window.turnstile.remove(tsWidgetId)}catch(e){}
      tsWidgetId=null;
    }
    const box=q("turnstile");
    if(box){box.innerHTML="";box.classList.add("hidden")}
  }
  function tsError(code){const e=new Error("turnstile-"+code);e.tsCode=code;return e}
  /* Resolves with the fresh token; rejects with a tsError whose
     tsCode is "blocked" (script could not load — ad-blocker, no
     internet, CSP), "failed" (widget error / verification did not
     pass), "expired", "timeout" (challenge or overall wait cap) or
     "cancelled" (Cancel button / tool closed / superseded). The
     Cancel path reaches the pending wait through S.verifyReject. */
  function runTurnstile(stale){
    return new Promise((resolve,reject)=>{
      let settled=false;
      const cancel=()=>finish(reject,tsError("cancelled"));
      const finish=(fn,val)=>{if(settled)return;settled=true;S.verifyReject=null;fn(val)};
      S.verifyReject=cancel;
      (async()=>{
        let ts;
        try{ts=await ppLoadTurnstile()}
        catch(e){finish(reject,tsError("blocked"));return}
        if(settled)return;
        if(stale()){finish(reject,tsError("cancelled"));return}
        const box=q("turnstile");
        box.innerHTML="";box.classList.remove("hidden");
        /* A challenge the user walks away from must not hold the
           processing lock (or a half-open widget) forever. */
        const waitTimer=setTimeout(()=>finish(reject,tsError("timeout")),120000);
        const done=(fn,val)=>{clearTimeout(waitTimer);finish(fn,val)};
        S.verifyReject=()=>{clearTimeout(waitTimer);finish(reject,tsError("cancelled"))};
        try{
          tsWidgetId=ts.render(box,{
            sitekey:PP_TURNSTILE_KEY,
            action:PP_TURNSTILE_ACTION,
            callback:t=>done(resolve,t),
            "expired-callback":()=>done(reject,tsError("expired")),
            "error-callback":()=>done(reject,tsError("failed")),
            "timeout-callback":()=>done(reject,tsError("timeout"))
          });
        }catch(e){clearTimeout(waitTimer);finish(reject,tsError("failed"))}
      })();
    });
  }
  q("remove-bg").addEventListener("click",async()=>{
    if(!S.snap||S.busy)return;
    /* AUD-003: this request owns (reqGen, photoGen). The generation is
       re-checked after EVERY await — upload preparation, the fetch,
       reading the response body and decoding it — so a response that
       arrives after the user picked another photo, cancelled, or left
       and came back can never overwrite the current photo, and this
       request's cleanup can never reset a newer request's state. */
    const reqGen=++S.reqGen, photoGen=S.photoGen;
    const stale=()=>reqGen!==S.reqGen||photoGen!==S.photoGen;
    S.busy=true;S.cancelFlag=false;S.timeoutFlag=false;
    q("remove-bg").disabled=true;q("cancel-bg").classList.remove("hidden");
    /* v1.2.3: apply the processing lock NOW — synchronously, before
       prepareUpload() or any other await — so there is no window in
       which the photo can still be changed. It is released in this
       request's finally-block below (success, network failure, API
       error, rate limit and timeout all pass through it) or by the
       Cancel handler. */
    setProcessingLock(true);
    statusBox(s1,"info","Preparing your photo…");
    try{
      const prep=await prepareUpload();
      if(stale())return;
      /* v1.2.4: bot verification comes BEFORE any upload. A fresh
         Turnstile token is obtained for this one operation, and the
         photo leaves the device only after verification passes. If
         the script is blocked, verification fails/expires/times out
         or the user cancels, runTurnstile rejects and NO upload
         happens — there is no unverified fallback. */
      statusBox(s1,"info",(prep.note?esc(prep.note)+" ":"")+"Verifying you&rsquo;re human&hellip; a short challenge may appear below.");
      let token=await runTurnstile(stale);
      tsCleanup(); /* the token is captured — the widget's job is done, remove it now */
      if(stale()){token=null;return}
      statusBox(s1,"info","Removing background — this can take up to a minute…");
      const ctrl=new AbortController();S.aborter=ctrl;
      const timer=setTimeout(()=>{S.timeoutFlag=true;ctrl.abort()},60000);
      let res;
      try{
        res=await fetch(PP_API,{method:"POST",headers:{"Content-Type":prep.type,"X-Turnstile-Token":token},body:prep.blob,signal:ctrl.signal});
      }finally{clearTimeout(timer);token=null} /* single-use token: dropped as soon as the request settles — never stored, never reused, and a failed upload is never retried with it */
      if(stale())return;
      if(res.status===429)throw new Error("The background service is receiving too many requests right now (rate limit, HTTP 429). Your original photo is unchanged — wait a moment, then try again.");
      if(!res.ok)throw new Error("The background service replied with an error (HTTP "+res.status+"). Your original photo is unchanged — you can keep editing it, or try again.");
      const outBuf=new Uint8Array(await res.arrayBuffer());
      if(stale())return;
      if(ppSniffImage(outBuf)!=="png")throw new Error("The background service did not return a PNG image. Your original photo is unchanged.");
      const blob=new Blob([outBuf],{type:"image/png"});
      const newCut=await decodeBlob(blob);
      if(stale()){ /* decoded for a photo that is no longer current: dispose, never display */
        if(newCut&&newCut.close)try{newCut.close()}catch(e){}
        return;
      }
      if(S.cutUrl)URL.revokeObjectURL(S.cutUrl);
      if(S.cutImg&&S.cutImg.close)S.cutImg.close();
      S.cutUrl=URL.createObjectURL(blob);
      S.cutImg=newCut;
      S.useCut=true;
      q("cutseg").classList.remove("hidden");
      root.querySelector('[data-src="orig"]').setAttribute("aria-pressed","false");
      root.querySelector('[data-src="cut"]').setAttribute("aria-pressed","true");
      rebuildWork();refresh();
      statusBox(s1,"ok","Background removed. The cutout is being used — switch back to the Original any time with the toggle above. Pick a background colour next.");
    }catch(e){
      if(stale())return; /* a newer photo/request owns the UI now — stay silent */
      if(S.cancelFlag)statusBox(s1,"info","Background removal cancelled. Your original photo is unchanged.");
      else if(S.timeoutFlag)statusBox(s1,"err","Background removal timed out after 60 seconds. Check your connection and try again — your original photo is unchanged.");
      else if(e&&e.name==="AbortError")statusBox(s1,"info","Background removal stopped. Your original photo is unchanged.");
      /* v1.2.4: verification failures — in every one of these the
         photo was NOT uploaded and the original is unchanged. */
      else if(e&&e.tsCode==="blocked")statusBox(s1,"err","Bot verification couldn&rsquo;t load — check your connection, or disable any content blocker for this site, then try again. Your photo was not uploaded, and your original photo is unchanged.");
      else if(e&&e.tsCode==="expired")statusBox(s1,"err","Bot verification expired before it completed. Your photo was not uploaded — tap Remove background to verify again. Your original photo is unchanged.");
      else if(e&&e.tsCode==="timeout")statusBox(s1,"err","Bot verification timed out. Your photo was not uploaded — tap Remove background to try again. Your original photo is unchanged.");
      else if(e&&e.tsCode==="failed")statusBox(s1,"err","Bot verification didn&rsquo;t pass. Your photo was not uploaded — tap Remove background to try again. Your original photo is unchanged.");
      else statusBox(s1,"err",esc((e&&e.message)||"Background removal failed. Your original photo is unchanged — you can keep editing it, or try again when you have a connection."));
    }finally{
      /* Only the CURRENT request may reset the busy/button state — a
         stale request finishing late must not re-enable buttons or
         hide the Cancel button of the request that replaced it. */
      if(!stale()){
        S.busy=false;S.aborter=null;
        tsCleanup(); /* v1.2.4: no widget or challenge survives the operation, whatever path it took */
        q("remove-bg").disabled=!S.snap;q("cancel-bg").classList.add("hidden");
        setProcessingLock(false); /* v1.2.3: release the processing lock with the rest of this request's UI state */
      }
    }
  });
  q("cancel-bg").addEventListener("click",()=>{
    /* Invalidate the request generation so its late response is dropped
       as stale, abort the fetch, and reset the UI here — the stale
       request's own finally-block deliberately does not touch it. */
    S.cancelFlag=true;S.reqGen++;
    /* v1.2.4: cancelling also aborts a pending Turnstile verification
       wait and removes the widget — the stale request's finally-block
       will not touch the UI again, so both happen here. */
    if(S.verifyReject){const vr=S.verifyReject;S.verifyReject=null;try{vr()}catch(e){}}
    tsCleanup();
    if(S.aborter){try{S.aborter.abort()}catch(e){}S.aborter=null}
    S.busy=false;
    q("remove-bg").disabled=!S.snap;q("cancel-bg").classList.add("hidden");
    setProcessingLock(false); /* v1.2.3: cancelling releases the processing lock immediately; the stale request's finally-block will not touch the UI again */
    statusBox(s1,"info","Background removal cancelled. Your original photo is unchanged.");
  });
  root.querySelectorAll("[data-src]").forEach(b=>b.addEventListener("click",()=>{
    S.useCut=b.dataset.src==="cut";
    root.querySelectorAll("[data-src]").forEach(x=>x.setAttribute("aria-pressed",x===b?"true":"false"));
    rebuildWork();refresh();
  }));

  /* ----- background choice ----- */
  root.querySelectorAll("[data-bg]").forEach(b=>b.addEventListener("click",()=>{
    S.bg=b.dataset.bg;
    root.querySelectorAll("[data-bg]").forEach(x=>x.setAttribute("aria-pressed",x===b?"true":"false"));
    q("customrow").classList.toggle("hidden",S.bg!=="custom");
    q("transnote").classList.toggle("hidden",S.bg!=="transparent");
    refresh();
  }));
  q("bgcustom").addEventListener("input",e=>{S.bgCustom=e.target.value;if(S.bg==="custom")refresh()});

  /* ----- editor interaction: drag, pinch, keys ----- */
  function clampPan(){S.ox=Math.max(-0.6,Math.min(0.6,S.ox));S.oy=Math.max(-0.6,Math.min(0.6,S.oy))}
  const pointers=new Map();let pinchD=0;
  editor.addEventListener("pointerdown",e=>{editor.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});pinchD=0});
  editor.addEventListener("pointermove",e=>{
    if(!pointers.has(e.pointerId))return;
    const prev=pointers.get(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const rect=editor.getBoundingClientRect();
    if(pointers.size===1){
      S.ox+=(e.clientX-prev.x)/rect.width;S.oy+=(e.clientY-prev.y)/rect.height;clampPan();drawEditor();
    }else if(pointers.size===2){
      const pts=[...pointers.values()];
      const d=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);
      if(pinchD>0&&d>0){setZoom(S.zoom*d/pinchD)}
      pinchD=d;
    }
  });
  const endPointer=e=>{pointers.delete(e.pointerId);if(pointers.size<2)pinchD=0};
  editor.addEventListener("pointerup",endPointer);
  editor.addEventListener("pointercancel",endPointer);
  editor.addEventListener("keydown",e=>{
    const step=0.02;let used=true;
    if(e.key==="ArrowLeft")S.ox-=step;else if(e.key==="ArrowRight")S.ox+=step;
    else if(e.key==="ArrowUp")S.oy-=step;else if(e.key==="ArrowDown")S.oy+=step;
    else if(e.key==="+"||e.key==="=")setZoom(S.zoom*1.05);
    else if(e.key==="-")setZoom(S.zoom/1.05);
    else used=false;
    if(used){e.preventDefault();clampPan();drawEditor()}
  });
  function setZoom(z){
    S.zoom=Math.max(1,Math.min(4,z));
    q("zoom").value=Math.round(S.zoom*100);
    q("zoomv").textContent=Math.round(S.zoom*100)+"%";
    drawEditor();
  }
  q("zoom").addEventListener("input",e=>setZoom(Number(e.target.value)/100));
  q("rot").addEventListener("input",e=>{S.rot=Number(e.target.value);q("rotv").textContent=S.rot+"°";drawEditor()});
  q("rotl").addEventListener("click",()=>{S.quarter=(S.quarter+3)%4;rebuildWork();drawEditor()});
  q("rotr").addEventListener("click",()=>{S.quarter=(S.quarter+1)%4;rebuildWork();drawEditor()});
  function resetAlign(){
    S.zoom=1;S.ox=0;S.oy=0;S.rot=0;S.bright=0;S.contrast=0;
    q("zoom").value=100;q("zoomv").textContent="100%";
    q("rot").value=0;q("rotv").textContent="0°";
    q("bright").value=0;q("brightv").textContent="0";
    q("contrast").value=0;q("contrastv").textContent="0";
  }
  q("reset").addEventListener("click",()=>{S.quarter=0;resetAlign();rebuildWork();refresh()});
  q("bright").addEventListener("input",e=>{S.bright=Number(e.target.value);q("brightv").textContent=S.bright;drawEditor()});
  q("contrast").addEventListener("input",e=>{S.contrast=Number(e.target.value);q("contrastv").textContent=S.contrast;drawEditor()});
  q("guide").addEventListener("change",drawEditor);

  /* ----- photo size ----- */
  q("preset").addEventListener("change",e=>{
    const v=e.target.value;
    q("customsize").classList.toggle("hidden",v!=="custom");
    if(v==="custom"){applyCustomSize();return}
    const p=PP_PHOTO_PRESETS.find(x=>x.id===v);if(!p)return;
    S.photoW=p.w;S.photoH=p.h;refresh();
  });
  function applyCustomSize(){
    const w=parseFloat(q("cw").value),h=parseFloat(q("ch").value);
    if(!ppValidDim(w)||!ppValidDim(h)){statusBox(s3,"err","Custom size must be between 10 mm and 100 mm on each side.");return}
    statusBox(s3,"ok","Custom size set: "+w+" × "+h+" mm.");
    S.photoW=w;S.photoH=h;refresh();
  }
  q("cw").addEventListener("change",applyCustomSize);
  q("ch").addEventListener("change",applyCustomSize);

  /* ----- sheet controls ----- */
  ["paper","copies","margin","spacing"].forEach(k=>{q(k).addEventListener("input",drawSheetPreview);q(k).addEventListener("change",drawSheetPreview)});
  q("guides").addEventListener("change",drawSheetPreview);
  root.querySelectorAll("[data-orient]").forEach(b=>b.addEventListener("click",()=>{
    root.querySelectorAll("[data-orient]").forEach(x=>x.setAttribute("aria-pressed",x===b?"true":"false"));
    drawSheetPreview();
  }));

  /* ----- downloads ----- */
  function needPhoto(){if(!hasPhoto()){statusBox(s4,"err","Choose a photo first.");return false}return true}
  function targetKB(){
    const v=parseFloat(q("targetkb").value);
    return isFinite(v)&&v>0?Math.round(v*1024):null;
  }
  /* AUD-008: stamp the 300 DPI density metadata onto an encoded blob.
     Applied to every candidate INSIDE the target-KB search below, so
     the size a candidate is judged by already includes the metadata —
     the stamp can never push a "fits" file over its target afterwards. */
  async function blobWithDpi(blob,type){
    if(!blob)return blob;
    try{
      const bytes=new Uint8Array(await blob.arrayBuffer());
      const out=type==="image/png"?ppPngDpi300(bytes):ppJpegDpi300(bytes);
      if(out)return new Blob([out],{type:type});
    }catch(e){}
    return blob;
  }
  async function encodePhotoJpg(photoCv,target){
    if(!target){const b=await canvasBlob(photoCv,"image/jpeg",0.92);return {blob:b?await blobWithDpi(b,"image/jpeg"):b,over:false,scale:1}}
    const r=await ppEncodeToTarget(async(scale,q)=>{
      let b;
      if(scale===1)b=await canvasBlob(photoCv,"image/jpeg",q);
      else{
        const cv=document.createElement("canvas");
        cv.width=Math.max(1,Math.round(photoCv.width*scale));cv.height=Math.max(1,Math.round(photoCv.height*scale));
        cv.getContext("2d").drawImage(photoCv,0,0,cv.width,cv.height);
        b=await canvasBlob(cv,"image/jpeg",q);releaseCanvas(cv);
      }
      if(!b)return {size:Infinity}; /* encoder failed at this setting: counts as "too big" so the search steps down instead of crashing */
      return await blobWithDpi(b,"image/jpeg");
    },target);
    if(r.blob&&typeof r.blob.arrayBuffer!=="function")r.blob=null; /* every encode failed: report failure, never hand callers a placeholder */
    return r;
  }
  function kbNote(r,target){
    if(!target)return "";
    return r.over
      ? " Target "+Math.round(target/1024)+" KB could not be reached — smallest possible is "+fmtBytes(r.blob.size)+"."
      : " Compressed to "+fmtBytes(r.blob.size)+" (target ≤ "+Math.round(target/1024)+" KB).";
  }
  q("dl-photojpg").addEventListener("click",async()=>{
    if(!needPhoto())return;
    const target=targetKB();
    const cv=renderPhoto300(true);
    try{
      const r=await encodePhotoJpg(cv,target);
      if(!r.blob){statusBox(s4,"err","The photo could not be encoded as a JPG on this device — try again, or use the PNG download.");return}
      download(r.blob,smartName("Passport_Photo","jpg"));
      statusBox(s4,"ok","Photo JPG downloaded — exactly "+S.photoW+" × "+S.photoH+" mm at 300 DPI ("+cv.width+" × "+cv.height+" px, 300 DPI marked in the file)."+kbNote(r,target));
    }finally{releaseCanvas(cv)}
  });
  q("dl-photopng").addEventListener("click",async()=>{
    if(!needPhoto())return;
    const cv=renderPhoto300(false);
    try{
      const raw=await canvasBlob(cv,"image/png");
      if(!raw){statusBox(s4,"err","The photo could not be encoded as a PNG on this device — try again, or use the JPG download.");return}
      const b=await blobWithDpi(raw,"image/png");
      download(b,smartName("Passport_Photo","png"));
      statusBox(s4,"ok","Photo PNG downloaded — exactly "+S.photoW+" × "+S.photoH+" mm at 300 DPI ("+cv.width+" × "+cv.height+" px, 300 DPI marked in the file)"+(S.bg==="transparent"?", transparency kept":"")+".");
    }finally{releaseCanvas(cv)}
  });
  q("share-photo").addEventListener("click",async()=>{
    if(!needPhoto())return;
    const cv=renderPhoto300(S.bg!=="transparent");
    try{
      const raw=S.bg==="transparent"?await canvasBlob(cv,"image/png"):await canvasBlob(cv,"image/jpeg",0.92);
      if(!raw){statusBox(s4,"err","The photo could not be prepared for sharing on this device.");return}
      const b=await blobWithDpi(raw,S.bg==="transparent"?"image/png":"image/jpeg");
      await shareOrDownload(b,smartName("Passport_Photo",S.bg==="transparent"?"png":"jpg"));
    }finally{releaseCanvas(cv)}
  });
  async function renderSheetPage(P,pageIdx,photoCv){
    const W=ppMmToPx300(P.pw), H=ppMmToPx300(P.ph);
    const cv=document.createElement("canvas");cv.width=W;cv.height=H;
    const ctx=cv.getContext("2d");
    ctx.fillStyle="#ffffff";ctx.fillRect(0,0,W,H); /* the paper is white; a transparent photo keeps its own alpha only in the single-photo PNG */
    const sx=W/P.pw;
    P.layout.positions.filter(p=>p.page===pageIdx).forEach(p=>{
      ctx.drawImage(photoCv,p.x*sx,p.y*sx,S.photoW*sx,S.photoH*sx);
      if(q("guides").checked){
        ctx.save();ctx.strokeStyle="#999";ctx.lineWidth=1.5;ctx.setLineDash([10,7]);
        ctx.strokeRect(p.x*sx,p.y*sx,S.photoW*sx,S.photoH*sx);ctx.restore();
      }
    });
    return cv;
  }
  async function downloadSheet(kind){
    if(!needPhoto())return;
    const P=sheetParams();
    if(!P.layout.fits){statusBox(s4,"err","This photo size does not fit on the chosen paper with these margins — reduce the margin or pick a bigger paper.");return}
    /* AUD-008: an A3 sheet at 300 DPI is a 3508 × 4961 px canvas
       (~17 MP, ~70 MB in memory) — on a low-memory phone that can fail
       or crash the tab. Warn ONCE per session and point at the PDF,
       which carries the same exact physical sizes in a far smaller
       file; tapping the same button again continues with the raster. */
    const isA3=Math.min(P.pw,P.ph)>=297&&Math.max(P.pw,P.ph)>=420;
    if(isA3&&!S.a3Warned){
      S.a3Warned=true;
      statusBox(s4,"info","Heads-up: an A3 sheet at 300 DPI is a very large image ("+ppMmToPx300(P.pw)+" × "+ppMmToPx300(P.ph)+" px) and may run a low-memory phone out of memory. The print-ready PDF gives the same exact photo sizes in a much smaller file. Tap the same button again to continue with the "+kind.toUpperCase()+" anyway.");
      return;
    }
    const target=kind==="jpg"?targetKB():null;
    let photoCv=null;
    try{
      photoCv=renderPhoto300(kind==="jpg"?true:false);
      for(let pg=0;pg<P.layout.pages;pg++){
        const pageCv=await renderSheetPage(P,pg,photoCv);
        try{
          let blob, note="";
          if(kind==="jpg"){
            const r=await encodePhotoJpg(pageCv,target);
            blob=r.blob;note=kbNote(r,target);
          }else{
            const raw=await canvasBlob(pageCv,"image/png");
            blob=raw?await blobWithDpi(raw,"image/png"):null;
          }
          if(!blob)throw new Error("encode-failed");
          const suffix=P.layout.pages>1?"_page"+(pg+1):"";
          download(blob,"Passport_Sheet_"+dateStamp()+suffix+"."+kind);
          statusBox(s4,"ok","Sheet "+kind.toUpperCase()+" downloaded — page "+(pg+1)+" of "+P.layout.pages+", "+P.copies+" copies total, each photo exactly "+S.photoW+" × "+S.photoH+" mm at 300 DPI."+note);
          if(P.layout.pages>1)await new Promise(r=>setTimeout(r,350));
        }finally{releaseCanvas(pageCv)}
      }
    }catch(e){
      /* Canvas allocation / encoding can fail on big sheets (notably
         A3) when the device is out of memory — report it usefully
         instead of failing silently, and point at the PDF path. */
      statusBox(s4,"err","The sheet image could not be created on this device — the sheet may be too large for its memory. Try the print-ready PDF instead (same exact sizes, much lighter), or a smaller paper size.");
    }finally{if(photoCv)releaseCanvas(photoCv)}
  }
  q("dl-sheetjpg").addEventListener("click",()=>downloadSheet("jpg"));
  q("dl-sheetpng").addEventListener("click",()=>downloadSheet("png"));
  q("dl-pdf").addEventListener("click",async()=>{
    if(!needPhoto())return;
    const P=sheetParams();
    if(!P.layout.fits){statusBox(s4,"err","This photo size does not fit on the chosen paper with these margins — reduce the margin or pick a bigger paper.");return}
    const flatten=S.bg==="transparent";
    const photoCv=renderPhoto300(flatten);
    try{
      statusBox(s4,"info","Building the print-ready PDF…");
      await libPdfLib();
      /* The photo is embedded once as a high-quality JPG (a transparent
         background has already been flattened to white above) and then
         drawn at exact millimetre size in every tile. */
      const blob=await canvasBlob(photoCv,"image/jpeg",0.92);
      const bytes=new Uint8Array(await blob.arrayBuffer());
      const doc=await PDFDocument.create();
      const embedded=await doc.embedJpg(bytes);
      const pageWpt=ppMmToPt(P.pw), pageHpt=ppMmToPt(P.ph);
      const wpt=ppMmToPt(S.photoW), hpt=ppMmToPt(S.photoH);
      for(let pg=0;pg<P.layout.pages;pg++){
        const page=doc.addPage([pageWpt,pageHpt]);
        P.layout.positions.filter(p=>p.page===pg).forEach(p=>{
          const x=ppMmToPt(p.x), y=pageHpt-ppMmToPt(p.y)-hpt; /* pdf-lib origin is bottom-left */
          page.drawImage(embedded,{x:x,y:y,width:wpt,height:hpt});
          if(q("guides").checked)page.drawRectangle({x:x,y:y,width:wpt,height:hpt,borderColor:rgb(0.6,0.6,0.6),borderWidth:0.5});
        });
      }
      const out=await doc.save();
      download(new Blob([out],{type:"application/pdf"}),smartName("Passport_Sheet","pdf"));
      statusBox(s4,"ok","Print-ready PDF downloaded — "+P.layout.pages+" page"+(P.layout.pages===1?"":"s")+", "+P.copies+" copies, each photo exactly "+S.photoW+" × "+S.photoH+" mm."+(flatten?" Transparent background was flattened to white, as PDF print requires.":""));
    }catch(e){statusBox(s4,"err","Could not build the PDF. "+esc(e.message||e))}
    finally{releaseCanvas(photoCv)}
  });

  onToolCleanup(()=>{
    /* AUD-003: leaving the tool cancels any pending request — bump both
       generations so a late response is stale even if this same tool is
       reopened later, then abort the fetch itself. */
    S.reqGen++;S.photoGen++;
    /* v1.2.4: leaving mid-verification aborts the wait and removes
       the widget; no token is kept anywhere. */
    if(S.verifyReject){try{S.verifyReject()}catch(e){}S.verifyReject=null}
    tsCleanup();
    if(S.aborter)try{S.aborter.abort()}catch(e){}
    if(S.cutUrl)URL.revokeObjectURL(S.cutUrl);
    if(S.origImg&&S.origImg.close)try{S.origImg.close()}catch(e){}
    if(S.cutImg&&S.cutImg.close)try{S.cutImg.close()}catch(e){}
    if(S.work)releaseCanvas(S.work);
    /* Drop every reference to the photo bytes and decoded images so
       leaving the tool frees the snapshot as well. */
    S.snap=null;S.origImg=null;S.cutImg=null;S.cutUrl=null;S.work=null;
    releaseCanvas(editor);releaseCanvas(sheetCv);
  });

  refresh();
};
