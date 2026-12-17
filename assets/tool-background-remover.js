"use strict";
/* Standalone background remover — v1.3.1 redesign.
   Cloud only on explicit request (confirmSheet -> Turnstile -> ONE
   upload via the shared cloud module); local mask editing + export.
   Preserved from v1.3.0: Android-safe file snapshot (snapshotFile —
   the picked File is read exactly once at selection time, never
   re-read), cancellation + stale-response protection (generation
   counters, AbortController, cloudVerifySession), the Turnstile/cloud
   flow (never bypassed, never auto-uploaded, never auto-retried),
   and the composite rule (original x mask + background).
   Changed in v1.3.1: upload/selected/editor screens rebuilt to match
   Passport Photo Studio (dashed dropzone, styled confirmation
   sheets, tabbed editor — Background / Refine / Shadow / Export,
   never all controls at once), and brush history rewritten as
   tiled alpha-only patches with copy-on-write snapshots and a
   bounded, adaptive history budget (no full-resolution snapshot
   per stroke). All CSS lives in this module (injected once); the
   app stylesheet is untouched. */
RENDER["background-remover"]=function(root){
 /* ---- module CSS, injected once per page load ---- */
 if(!document.getElementById("br-css")){
  const st=document.createElement("style");st.id="br-css";
  st.textContent=".br-vh{position:absolute!important;width:1px;height:1px;padding:0;margin:0;opacity:0;overflow:hidden;pointer-events:none}"
  +".br-drop{border:1.5px dashed var(--line);border-radius:12px;padding:22px 16px 18px;text-align:center;background:var(--surface);cursor:pointer}"
  +".br-drop:hover,.br-drop.drag{border-color:var(--ink);background:var(--surface2)}"
  +".br-drop[aria-disabled=\"true\"]{opacity:.55;pointer-events:none}"
  +".br-drop .br-ic{color:var(--ink);display:grid;place-items:center;margin-bottom:10px}"
  +".br-drop strong{font-size:17px;display:block}"
  +".br-drop .br-sub{color:var(--ink2);font-size:var(--fs-body-sm);display:block;margin:2px 0 14px}"
  +".br-pickrow{justify-content:center}.br-pickrow>*{flex:0 1 auto}"
  +".br-privacy{display:flex;gap:8px;align-items:flex-start;color:var(--ink2);font-size:var(--fs-body-sm);margin:12px 2px 0}"
  +".br-privacy svg{flex:none;margin-top:2px}"
  +".br-selimg{display:block;width:100%;max-height:340px;object-fit:contain;border:1px solid var(--line-soft);border-radius:10px;background:repeating-conic-gradient(#d8d8d8 0% 25%,#f0f0f0 0% 50%) 0/20px 20px}"
  +".br-filemeta{display:flex;flex-direction:column;gap:1px;margin:10px 0 4px;min-width:0}"
  +".br-fname{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
  +".br-fmeta{color:var(--ink2);font-size:var(--fs-small)}"
  +".br-note{color:var(--ink2);font-size:var(--fs-body-sm);margin:6px 0 12px}"
  +".br-prog{margin-top:12px}.br-prog-stage{font-size:var(--fs-body-sm);font-weight:600;margin-bottom:6px}"
  +".br-verify{border:1px solid var(--line);border-radius:10px;padding:12px;margin-top:12px}"
  +".br-verify .br-vlabel{font-size:var(--fs-body-sm);font-weight:600;color:var(--ink2);margin-bottom:8px}"
  +".br-stage{border:1px solid var(--line-soft);border-radius:10px;overflow:hidden;background:repeating-conic-gradient(#d8d8d8 0% 25%,#f0f0f0 0% 50%) 0/20px 20px}"
  +".br-stage canvas{display:block;width:100%;height:auto;touch-action:none}"
  +".br-toolbar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:10px}"
  +".br-toolbar .spacer{flex:1}"
  +".br-toolbar .br-zoomv{min-width:52px;text-align:center;font-size:var(--fs-body-sm);font-weight:600;font-variant-numeric:tabular-nums}"
  +".br-toolbar .btn[aria-pressed=\"true\"]{background:var(--brand-soft)}"
  +".br-tabs{margin-top:12px}.br-tabs button{flex:1;white-space:nowrap}"
  +".br-tabpanel{margin-top:4px}"
  +".br-seglabel{font-weight:600;font-size:var(--fs-body-sm);margin:12px 0 5px;display:block}"
  +".br-swatches{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0 2px}"
  +".br-sw{width:44px;height:44px;border-radius:10px;border:1px solid var(--line);cursor:pointer;padding:0;appearance:none}"
  +".br-sw[aria-pressed=\"true\"]{box-shadow:0 0 0 2px var(--surface),0 0 0 4px var(--brand)}"
  +".br-sw.trans{background:repeating-conic-gradient(#c9c9c9 0% 25%,#fff 0% 50%) 0/12px 12px}"
  +".br-hint{color:var(--ink2);font-size:var(--fs-body-sm);margin:8px 0 0}"
  +".iconbtn[aria-pressed=\"true\"]{background:var(--brand-soft);color:var(--brand-deep)}"
  +".iconbtn:disabled{opacity:.4;cursor:not-allowed}";
  document.head.appendChild(st);
 }
 const IC={
  up:'<svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4m0 0 4 4m-4-4-4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>',
  cam:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h2.5l2-2.5h5.5l2 2.5H20a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>',
  shield:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6z"/><path d="M9 12l2 2 4-4"/></svg>',
  undo:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  redo:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>'
 };
 root.innerHTML=
 /* ---------- upload screen ---------- */
 '<div class="panel" data-upload>'
 +'<div class="br-drop" data-drop>'
 +'<div class="br-ic">'+IC.up+'</div><strong>Add a photo</strong><span class="br-sub">JPG, PNG or WebP</span>'
 +'<div class="row br-pickrow"><button type="button" class="btn primary" data-pick-btn>Choose Photo</button>'
 +'<button type="button" class="btn" data-camera-btn>'+IC.cam+' Take Photo</button></div>'
 +'<input type="file" class="br-vh" tabindex="-1" data-photo accept="image/jpeg,image/png,image/webp" aria-label="Choose a photo">'
 +'<input type="file" class="br-vh" tabindex="-1" data-camera accept="image/*" capture="environment" aria-label="Take a photo with the camera">'
 +'</div>'
 +'<p class="br-privacy">'+IC.shield+'<span>Only Remove background uploads your photo — after a quick bot check. Editing and export stay on this device.</span></p>'
 +'<div data-status-up class="status" role="status" aria-live="polite"></div></div>'
 /* ---------- selected-photo screen ---------- */
 +'<div class="panel hidden" data-selected>'
 +'<img data-selimg class="br-selimg" alt="Selected photo">'
 +'<div class="br-filemeta"><span class="br-fname" data-fname></span><span data-fmeta></span></div>'
 +'<p class="br-note">Removes the background online via Cloudflare — a bot check runs first, and your photo is sent only when you tap Remove background.</p>'
 +'<button type="button" class="btn primary block big" data-remove>Remove Background</button>'
 +'<div class="row" style="margin-top:10px"><button type="button" class="btn" data-change>Change Photo</button>'
 +'<button type="button" class="btn" data-remove-photo>Remove Photo</button></div>'
 +'<div class="br-prog hidden" data-prog><div class="br-prog-stage" data-prog-stage>Preparing…</div>'
 +'<progress data-prog-bar max="100" value="0"></progress>'
 +'<div class="row" style="margin-top:10px"><button type="button" class="btn danger" data-cancel>Cancel</button></div></div>'
 +'<div class="br-verify hidden" data-verify-wrap><div class="br-vlabel">Bot verification</div>'
 +'<div data-verify class="hidden" aria-label="Bot verification"></div></div>'
 +'<div data-status class="status" role="status" aria-live="polite"></div></div>'
 /* ---------- editor ---------- */
 +'<div class="panel hidden" data-editor>'
 +'<div class="br-stage"><canvas data-preview style="touch-action:none" tabindex="0" role="img" aria-label="Photo preview. Drag to paint when a brush is active, or to pan when zoomed."></canvas></div>'
 +'<div class="br-toolbar" role="toolbar" aria-label="Preview tools">'
 +'<button type="button" class="iconbtn" data-undo aria-label="Undo" title="Undo">'+IC.undo+'</button>'
 +'<button type="button" class="iconbtn" data-redo aria-label="Redo" title="Redo">'+IC.redo+'</button>'
 +'<button type="button" class="btn small" data-compare-btn aria-pressed="false">Before / After</button>'
 +'<span class="spacer"></span>'
 +'<button type="button" class="iconbtn" data-zoom-out aria-label="Zoom out">−</button>'
 +'<span class="br-zoomv" data-zoomv>100%</span>'
 +'<button type="button" class="iconbtn" data-zoom-in aria-label="Zoom in">+</button>'
 +'<button type="button" class="btn small" data-reset-view>Reset view</button></div>'
 +'<div class="seg br-tabs" role="tablist" aria-label="Editing tools">'
 +'<button type="button" data-tab="background" aria-pressed="true">Background</button>'
 +'<button type="button" data-tab="refine" aria-pressed="false">Refine</button>'
 +'<button type="button" data-tab="shadow" aria-pressed="false">Shadow</button>'
 +'<button type="button" data-tab="export" aria-pressed="false">Export</button></div>'
 /* --- tab 1: background --- */
 +'<div data-tabpanel="background"><span class="br-seglabel">Background</span>'
 +'<div class="seg" role="group" aria-label="Background style">'
 +'<button type="button" data-bgmode="transparent" aria-pressed="true">Transparent</button>'
 +'<button type="button" data-bgmode="solid" aria-pressed="false">Colour</button>'
 +'<button type="button" data-bgmode="linear" aria-pressed="false">Linear</button>'
 +'<button type="button" data-bgmode="radial" aria-pressed="false">Radial</button>'
 +'<button type="button" data-bgmode="photo" aria-pressed="false">Photo</button></div>'
 +'<div class="br-swatches" role="group" aria-label="Common colours">'
 +'<button type="button" class="br-sw trans" data-sw="transparent" aria-label="Transparent"></button>'
 +'<button type="button" class="br-sw" data-sw="#ffffff" style="background:#ffffff" aria-label="White"></button>'
 +'<button type="button" class="br-sw" data-sw="#000000" style="background:#000000" aria-label="Black"></button>'
 +'<button type="button" class="br-sw" data-sw="#2f6fed" style="background:#2f6fed" aria-label="Blue"></button>'
 +'<button type="button" class="br-sw" data-sw="#3d9970" style="background:#3d9970" aria-label="Green"></button>'
 +'<button type="button" class="br-sw" data-sw="#f2e3c6" style="background:#f2e3c6" aria-label="Warm sand"></button></div>'
 +'<div class="row"><div><label class="f">Colour 1</label><input type="color" data-c1 value="#ffffff" aria-label="First colour"></div>'
 +'<div data-c2row class="hidden"><label class="f">Colour 2</label><input type="color" data-c2 value="#7799cc" aria-label="Second colour"></div></div>'
 +'<div data-bgphoto class="hidden">'
 +'<div class="row" style="margin-top:12px"><button type="button" class="btn" data-bg-btn>Choose background image</button>'
 +'<input type="file" class="br-vh" tabindex="-1" data-bg accept="image/jpeg,image/png,image/webp" aria-label="Choose a background image"></div>'
 +'<span class="br-seglabel">Image fit</span>'
 +'<div class="seg" role="group" aria-label="Background image fit">'
 +'<button type="button" data-fitbtn="fill" aria-pressed="true">Fill</button>'
 +'<button type="button" data-fitbtn="fit" aria-pressed="false">Fit</button></div>'
 +'<label class="f">Background scale <span data-scalev>100%</span></label>'
 +'<input type="range" data-scale min="100" max="200" value="100" aria-label="Background scale">'
 +'<label class="f">Horizontal position</label><input type="range" data-x min="-100" max="100" value="0" aria-label="Background horizontal position">'
 +'<label class="f">Vertical position</label><input type="range" data-y min="-100" max="100" value="0" aria-label="Background vertical position">'
 +'</div></div>'
 /* --- tab 2: refine --- */
 +'<div data-tabpanel="refine" class="hidden"><span class="br-seglabel">Brush</span>'
 +'<div class="seg" role="group" aria-label="Brush mode">'
 +'<button type="button" data-brushmode="none" aria-pressed="true">Off</button>'
 +'<button type="button" data-brushmode="erase" aria-pressed="false">Erase</button>'
 +'<button type="button" data-brushmode="restore" aria-pressed="false">Restore</button></div>'
 +'<p class="br-hint">Erase removes subject pixels. Restore brings back the original underneath — it never invents pixels.</p>'
 +'<label class="f">Brush diameter <span data-sizev>35</span></label>'
 +'<input type="range" data-size min="5" max="150" value="35" aria-label="Brush diameter">'
 +'<label class="f">Brush hardness <span data-hardv>75%</span></label>'
 +'<input type="range" data-hard min="0" max="100" value="75" aria-label="Brush hardness">'
 +'<label class="f">Edge feathering <span data-featherv>0 px</span></label>'
 +'<input type="range" data-feather min="0" max="8" value="0" aria-label="Edge feathering">'
 +'<div class="row" style="margin-top:12px"><button type="button" class="btn" data-reset>Reset mask</button></div>'
 +'<p class="br-hint hidden" data-hist-note role="status"></p></div>'
 /* --- tab 3: shadow --- */
 +'<div data-tabpanel="shadow" class="hidden">'
 +'<label class="checkline"><input type="checkbox" data-shadow-on> Add shadow</label>'
 +'<div data-shadow-adv class="hidden">'
 +'<label class="f">Opacity <span data-opacityv>0%</span></label>'
 +'<input type="range" data-opacity min="0" max="100" value="0" aria-label="Shadow opacity">'
 +'<label class="f">Blur <span data-blurv>12 px</span></label>'
 +'<input type="range" data-blur min="0" max="40" value="12" aria-label="Shadow blur">'
 +'<label class="f">Shadow colour</label><input type="color" data-shadow value="#000000" aria-label="Shadow colour">'
 +'<label class="f">Horizontal offset <span data-sxv>8 px</span></label>'
 +'<input type="range" data-sx min="-40" max="40" value="8" aria-label="Shadow horizontal offset">'
 +'<label class="f">Vertical offset <span data-syv>8 px</span></label>'
 +'<input type="range" data-sy min="-40" max="40" value="8" aria-label="Shadow vertical offset">'
 +'</div><p class="br-hint">The shadow appears once the background is removed and opacity is above 0.</p></div>'
 /* --- tab 4: export --- */
 +'<div data-tabpanel="export" class="hidden"><span class="br-seglabel">Format</span>'
 +'<div class="seg" role="group" aria-label="Export format">'
 +'<button type="button" data-fmt="image/png" aria-pressed="true">PNG</button>'
 +'<button type="button" data-fmt="image/jpeg" aria-pressed="false">JPEG</button>'
 +'<button type="button" data-fmt="image/webp" aria-pressed="false">WebP</button></div>'
 +'<div class="row"><div><label class="f">Width (px)</label><input type="number" data-width min="1" max="4096" inputmode="numeric"></div>'
 +'<div><label class="f">Height (px)</label><input type="number" data-height min="1" max="4096" inputmode="numeric"></div></div>'
 +'<label class="checkline"><input type="checkbox" data-lock checked> Lock aspect ratio</label>'
 +'<div data-qualityrow><label class="f">Quality <span data-qualityv>92%</span></label>'
 +'<input type="range" data-quality min="10" max="100" value="92" aria-label="Export quality"></div>'
 +'<label class="f">Target size (KB, optional)</label>'
 +'<input type="number" data-target min="1" max="50000" placeholder="No target" inputmode="numeric">'
 +'<p class="br-hint">Dimensions are never shrunk to hit a target — if it can’t be reached, you’ll be told the smallest size possible.</p>'
 +'<div class="row" style="margin-top:12px"><button type="button" class="btn" data-check-size>Check file size</button>'
 +'<button type="button" class="btn primary" data-export>Download image</button></div>'
 +'<p class="br-hint" data-export-note aria-live="polite"></p></div>'
 +'</div>'
 /* State store: the real form controls behind the segmented buttons.
    Kept visually hidden (never display:none) so the existing
    data-hooks ([data-mode], [data-brush], [data-format], [data-fit])
    keep working for tests and assistive tech; the visible segmented
    buttons write through them via setKey(). */
 +'<div class="br-vh" aria-hidden="true"><select data-mode tabindex="-1"><option value="transparent">Transparent</option><option value="solid">Solid colour</option><option value="linear">Linear gradient</option><option value="radial">Radial gradient</option><option value="photo">Custom image</option></select>'
 +'<select data-brush tabindex="-1"><option value="none">Off</option><option value="erase">Erase</option><option value="restore">Restore</option></select>'
 +'<select data-format tabindex="-1"><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select>'
 +'<select data-fit tabindex="-1"><option value="fill">Fill</option><option value="fit">Fit</option></select></div>';
 const q=s=>root.querySelector("[data-"+s+"]");
 const status=(s,k="info")=>{const m=esc(s);statusBox(q("status"),k,m);const up=q("status-up");if(up)statusBox(up,k,m)};
 const make=(w=1,h=1)=>{const c=document.createElement("canvas");c.width=w;c.height=h;return c};
 const orig=make(),mask=make(),initial=make(),subject=make(),result=make(),blurMask=make(),preview=q("preview");
 let bg=null,ready=false,removed=false,dead=false,busy=false,generation=0,abort=null,session=null,raf=0,stroke=null,bgSeq=0;
 let history=[],future=[],histBytes=0,oldSettings=null,photoUrl=null,aspect=1,showOrig=false,shadowOn=false;
 let tile=256,tileCols=0,tileRows=0,view={z:1,ox:0,oy:0},pinchD=0,panLast=null;
 const pointers=new Map();
 const keys=["mode","c1","c2","fit","scale","x","y","opacity","blur","sx","sy","shadow","feather"];
 const settings=()=>Object.fromEntries(keys.map(k=>[k,q(k).value]));
 const restoreSettings=s=>{for(const k of keys)q(k).value=s[k]};
 const dispose=x=>{if(x&&typeof x.close==="function")x.close();else if(x instanceof HTMLCanvasElement)releaseCanvas(x)};
 const cap=()=>lowMemEffective()?1000000:2200000;
 const limits=(w,h)=>{const f=Math.min(1,4096/Math.max(w,h),Math.sqrt(cap()/(w*h)));return [Math.max(1,Math.round(w*f)),Math.max(1,Math.round(h*f))]};
 const blob=(c,t="image/png",v)=>new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error("Could not encode image.")),t,v));
 /* ---- set a state control + run its normal listeners, so segmented
    buttons, swatches and tests all go through one undoable path ---- */
 function setKey(k,v){const el=q(k);if(!el||el.value===v)return;el.value=v;el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}))}
 function setSel(k,v){const el=q(k);if(!el||el.value===v)return;el.value=v;el.dispatchEvent(new Event("change",{bubbles:true}))}

 /* ============ tiled brush history (v1.3.1) ============
    The mask's RGB is always white — only its ALPHA carries meaning
    (destination-in uses alpha; erase/restore only change alpha).
    So history stores alpha-only Uint8Arrays (1 byte/px, 1/4 of RGBA),
    split into tiles (256 px, 512 px on >4 MP images so the tile
    count stays bounded). A stroke snapshots each tile it touches
    ONCE, lazily, just before the first dab paints into it
    (copy-on-write) — a stroke that never touches a tile costs
    nothing for that tile, and there is never a full-resolution
    snapshot at pointerdown. Undo/redo replays only the touched
    tiles. Reset mask is one entry holding the whole alpha plane
    (after = uniformly opaque, stored as a flag, 0 bytes).
    Budget: 12 MB stored alpha normally, 4 MB on low-memory devices;
    oldest entries are evicted (whole entries, newest always kept so
    the current stroke stays undoable) and the user is told when
    that trimming happens. */
 const histCap=()=>lowMemEffective()?4*1024*1024:12*1024*1024;
 function tileRect(tx,ty){const x0=tx*tile,y0=ty*tile;return {x0:x0,y0:y0,w:Math.min(tile,mask.width-x0),h:Math.min(tile,mask.height-y0)}}
 function getTileAlpha(tx,ty){const r=tileRect(tx,ty),d=mask.getContext("2d").getImageData(r.x0,r.y0,r.w,r.h).data,a=new Uint8Array(r.w*r.h);for(let i=0;i<a.length;i++)a[i]=d[i*4+3];return a}
 function putTileAlpha(tx,ty,a){const r=tileRect(tx,ty),img=new ImageData(r.w,r.h),d=img.data;for(let i=0;i<r.w*r.h;i++){d[i*4]=255;d[i*4+1]=255;d[i*4+2]=255;d[i*4+3]=a[i]}mask.getContext("2d").putImageData(img,r.x0,r.y0)}
 function getFullAlpha(){const d=mask.getContext("2d").getImageData(0,0,mask.width,mask.height).data,a=new Uint8Array(mask.width*mask.height);for(let i=0;i<a.length;i++)a[i]=d[i*4+3];return a}
 function putFullAlpha(a){for(let ty=0;ty<tileRows;ty++)for(let tx=0;tx<tileCols;tx++){const r=tileRect(tx,ty),t=new Uint8Array(r.w*r.h);for(let j=0;j<r.h;j++)t.set(a.subarray((r.y0+j)*mask.width+r.x0,(r.y0+j)*mask.width+r.x0+r.w),j*r.w);putTileAlpha(tx,ty,t)}}
 function fillMaskWhite(){const x=mask.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,mask.width,mask.height)}
 function eqArr(a,b){if(a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;return true}
 function histNote(msg){const n=q("hist-note");if(n){n.textContent=msg;n.classList.remove("hidden")}}
 function bytes(e){if(e.kind==="tiles"){let n=0;for(const t of e.tiles)n+=t.before.length+t.after.length+32;return n}if(e.kind==="full")return e.before.length+32;return 512}
 function push(e){future=[];history.push(e);histBytes+=bytes(e);let dropped=0;while((history.length>50||histBytes>histCap())&&history.length>1){histBytes-=bytes(history.shift());dropped++}if(dropped>0)histNote("Undo history trimmed to save memory — the oldest steps were removed.");else if(histBytes>histCap())histNote("This edit is large — older undo steps were cleared to save memory.");controls()}
 function apply(e,side){
  if(e.kind==="tiles"){for(const t of e.tiles)putTileAlpha(t.tx,t.ty,t[side])}
  else if(e.kind==="full"){if(side==="before")putFullAlpha(e.before);else fillMaskWhite()}
  else restoreSettings(e[side]);
  oldSettings=settings();syncSegs();schedule()}
 function clearHistory(){history=[];future=[];histBytes=0;stroke=null;const n=q("hist-note");if(n)n.classList.add("hidden");controls()}

 /* ---- UI sync: segmented buttons + conditional groups follow the
    state controls, whichever way the state changed (button, test,
    undo) ---- */
 function syncSegs(){const s=settings();
  root.querySelectorAll("[data-bgmode]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.bgmode===s.mode?"true":"false"));
  root.querySelectorAll("[data-brushmode]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.brushmode===q("brush").value?"true":"false"));
  root.querySelectorAll("[data-fmt]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.fmt===q("format").value?"true":"false"));
  root.querySelectorAll("[data-fitbtn]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.fitbtn===s.fit?"true":"false"));
  root.querySelectorAll("[data-sw]").forEach(b=>b.setAttribute("aria-pressed",(s.mode==="solid"&&b.dataset.sw===s.c1)||(s.mode==="transparent"&&b.dataset.sw==="transparent")?"true":"false"));
  q("c2row").classList.toggle("hidden",!(s.mode==="linear"||s.mode==="radial"));
  q("bgphoto").classList.toggle("hidden",s.mode!=="photo");
  q("qualityrow").classList.toggle("hidden",q("format").value==="image/png");
  q("shadow-adv").classList.toggle("hidden",!shadowOn)}
 function setTab(name){root.querySelectorAll("[data-tab]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.tab===name?"true":"false"));root.querySelectorAll("[data-tabpanel]").forEach(p=>p.classList.toggle("hidden",p.dataset.tabpanel!==name))}
 function setProg(stage,pct){q("prog").classList.remove("hidden");q("prog-stage").textContent=stage;q("prog-bar").value=pct}
 function hideProg(){q("prog").classList.add("hidden");q("verify-wrap").classList.add("hidden")}
 function verifyShow(on){q("verify-wrap").classList.toggle("hidden",!on)}

 function controls(){
  for(const k of keys)q(k).disabled=busy;
  for(const k of ["photo","camera"])q(k).disabled=busy;
  q("pick-btn").disabled=busy;q("camera-btn").disabled=busy;q("change").disabled=busy;q("remove-photo").disabled=busy;
  q("remove").disabled=busy||!ready;q("export").disabled=busy||!ready;q("check-size").disabled=busy||!ready;q("bg").disabled=busy||!ready;
  q("cancel").disabled=!busy;
  q("undo").disabled=!history.length||busy;q("redo").disabled=!future.length||busy;q("reset").disabled=!removed||busy;
  q("brush").disabled=!removed||busy;
  q("shadow-on").disabled=busy;q("lock").disabled=busy;
  root.querySelectorAll("[data-brushmode]").forEach(b=>{b.disabled=!removed||busy});
  q("drop").setAttribute("aria-disabled",busy?"true":"false")}
 function stop(){generation++;stroke=null;if(session)session.cancel();if(abort)abort.abort();busy=false;hideProg();controls()}
 function resizeAll(w,h){for(const c of [orig,mask,initial,subject,result,blurMask]){c.width=w;c.height=h}}
 function clampView(){if(!ready)return;const vw=orig.width/view.z,vh=orig.height/view.z,mx=Math.max(0,(orig.width-vw)/2),my=Math.max(0,(orig.height-vh)/2);view.ox=Math.max(-mx,Math.min(mx,view.ox));view.oy=Math.max(-my,Math.min(my,view.oy))}
 function setZoom(z){view.z=Math.max(1,Math.min(3,z));clampView();q("zoomv").textContent=Math.round(view.z*100)+"%";schedule()}
 function resetView(){view={z:1,ox:0,oy:0};q("zoomv").textContent="100%";schedule()}
 function draw(){if(!ready||dead)return;const w=orig.width,h=orig.height,s=settings(),sx=subject.getContext("2d"),mx=blurMask.getContext("2d"),rx=result.getContext("2d");
  sx.clearRect(0,0,w,h);sx.drawImage(orig,0,0);sx.globalCompositeOperation="destination-in";if(+s.feather){mx.clearRect(0,0,w,h);mx.filter="blur("+s.feather+"px)";mx.drawImage(mask,0,0);mx.filter="none";sx.drawImage(blurMask,0,0)}else sx.drawImage(mask,0,0);sx.globalCompositeOperation="source-over";
  rx.clearRect(0,0,w,h);if(s.mode==="solid"){rx.fillStyle=s.c1;rx.fillRect(0,0,w,h)}else if(s.mode==="linear"||s.mode==="radial"){const g=s.mode==="linear"?rx.createLinearGradient(0,0,w,h):rx.createRadialGradient(w/2,h/2,0,w/2,h/2,Math.max(w,h)/2);g.addColorStop(0,s.c1);g.addColorStop(1,s.c2);rx.fillStyle=g;rx.fillRect(0,0,w,h)}else if(s.mode==="photo"&&bg){const f=(s.fit==="fill"?Math.max(w/bg.width,h/bg.height):Math.min(w/bg.width,h/bg.height))*(+s.scale/100);const bw=bg.width*f,bh=bg.height*f;rx.drawImage(bg,(w-bw)/2+(+s.x/100)*w/2,(h-bh)/2+(+s.y/100)*h/2,bw,bh)}
  if(shadowOn&&+s.opacity){rx.save();const n=parseInt(s.shadow.slice(1),16);rx.shadowColor="rgba("+[(n>>16)&255,(n>>8)&255,n&255,+s.opacity/100].join(",")+")";rx.shadowBlur=+s.blur;rx.shadowOffsetX=+s.sx;rx.shadowOffsetY=+s.sy;rx.drawImage(subject,0,0);rx.restore()}else rx.drawImage(subject,0,0);
  const f=Math.min(1,900/Math.max(w,h)),pw=Math.max(1,Math.round(w*f)),ph=Math.max(1,Math.round(h*f));if(preview.width!==pw||preview.height!==ph){preview.width=pw;preview.height=ph}const px=preview.getContext("2d"),z=view.z,vw=w/z,vh=h/z,ox=(w-vw)/2+view.ox,oy=(h-vh)/2+view.oy;px.clearRect(0,0,pw,ph);px.drawImage(result,ox,oy,vw,vh,0,0,pw,ph);if(showOrig)px.drawImage(orig,ox,oy,vw,vh,0,0,pw,ph)}
 function schedule(){if(!raf&&!dead)raf=requestAnimationFrame(()=>{raf=0;draw()})}
 for(const k of keys){q(k).addEventListener("input",schedule);q(k).addEventListener("change",()=>{const now=settings();if(oldSettings&&JSON.stringify(now)!==JSON.stringify(oldSettings))push({kind:"settings",before:oldSettings,after:now});oldSettings=now;syncSegs();schedule()})}
 q("brush").addEventListener("change",syncSegs);
 q("format").addEventListener("change",syncSegs);
 /* live value labels for the sliders */
 function bindVal(k,span,fmt){const el=q(k),sp=q(span);if(!el||!sp)return;const up=()=>{sp.textContent=fmt(el.value)};el.addEventListener("input",up);up()}
 bindVal("size","sizev",v=>v);bindVal("hard","hardv",v=>v+"%");bindVal("feather","featherv",v=>v+" px");
 bindVal("opacity","opacityv",v=>v+"%");bindVal("blur","blurv",v=>v+" px");bindVal("sx","sxv",v=>v+" px");bindVal("sy","syv",v=>v+" px");
 bindVal("scale","scalev",v=>v+"%");bindVal("quality","qualityv",v=>v+"%");
 /* ---- tabs + segmented controls ---- */
 root.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>setTab(b.dataset.tab)));
 root.querySelectorAll("[data-bgmode]").forEach(b=>b.addEventListener("click",()=>{if(!busy)setKey("mode",b.dataset.bgmode)}));
 root.querySelectorAll("[data-brushmode]").forEach(b=>b.addEventListener("click",()=>{if(!busy&&!b.disabled)setSel("brush",b.dataset.brushmode)}));
 root.querySelectorAll("[data-fmt]").forEach(b=>b.addEventListener("click",()=>{if(!busy)setSel("format",b.dataset.fmt)}));
 root.querySelectorAll("[data-fitbtn]").forEach(b=>b.addEventListener("click",()=>{if(!busy)setKey("fit",b.dataset.fitbtn)}));
 root.querySelectorAll("[data-sw]").forEach(b=>b.addEventListener("click",()=>{if(busy)return;if(b.dataset.sw==="transparent")setKey("mode","transparent");else{setKey("c1",b.dataset.sw);if(q("mode").value!=="solid")setKey("mode","solid")}}));
 q("shadow-on").addEventListener("change",e=>{shadowOn=e.target.checked;if(shadowOn&&+q("opacity").value===0)setKey("opacity","50");syncSegs();schedule()});

 /* ---- undo / redo / reset ---- */
 q("undo").onclick=()=>{const e=history.pop();if(!e)return;histBytes-=bytes(e);future.push(e);apply(e,"before");controls()};
 q("redo").onclick=()=>{const e=future.pop();if(!e)return;history.push(e);histBytes+=bytes(e);apply(e,"after");controls()};
 q("reset").onclick=()=>{if(!removed||busy||stroke)return;try{const before=getFullAlpha();fillMaskWhite();push({kind:"full",before:before});schedule()}catch(err){status("Not enough memory to reset the mask.","err")}};

 /* ---- photo loading (Android-safe snapshot, unchanged logic) ---- */
 async function readPhoto(f){if(!f||busy||dead||stroke)return;const n=++generation;busy=true;controls();let image=null;try{
  const held=await snapshotFile(f),head=new Uint8Array(await held.slice(0,32).arrayBuffer());
  if(!["jpeg","png","webp"].includes(sniffKind(head)))throw Error("Choose a valid JPEG, PNG or WebP image.");
  image=await decodeFullImage(held);if(dead||n!==generation)return;
  const [w,h]=limits(image.width,image.height);resizeAll(w,h);
  tile=(w*h>4000000)?512:256;tileCols=Math.ceil(w/tile);tileRows=Math.ceil(h/tile);
  orig.getContext("2d").drawImage(image,0,0,w,h);
  fillMaskWhite();initial.getContext("2d").drawImage(mask,0,0);
  if(photoUrl)URL.revokeObjectURL(photoUrl);photoUrl=URL.createObjectURL(held);
  dispose(bg);bg=null;aspect=w/h;setKey("mode","transparent");
  ready=true;removed=false;shadowOn=false;q("shadow-on").checked=false;showOrig=false;resetView();
  clearHistory();
  q("width").value=w;q("height").value=h;
  q("selimg").src=photoUrl;q("fname").textContent=f.name||"Photo";
  q("fmeta").textContent=w+" × "+h+" · "+fmtBytes(f.size)+(w!==image.width||h!==image.height?" · reduced for memory safety":"");
  q("upload").classList.add("hidden");q("selected").classList.remove("hidden");q("editor").classList.remove("hidden");
  setTab("background");setSel("brush","none");oldSettings=settings();syncSegs();
  status("Photo ready: "+w+" × "+h+(w!==image.width||h!==image.height?" (reduced for memory).":".")+" No upload yet.","ok");schedule()}
 catch(e){if(n===generation&&!dead)status(e.message,"err")}
 finally{dispose(image);if(n===generation&&!dead){busy=false;controls()}}}
 function clearPhoto(){const n=++generation;stop();ready=false;removed=false;clearHistory();dispose(bg);bg=null;
  if(photoUrl){URL.revokeObjectURL(photoUrl);photoUrl=null}q("selimg").removeAttribute("src");
  q("selected").classList.add("hidden");q("editor").classList.add("hidden");q("upload").classList.remove("hidden");
  status("Photo removed.")}
 for(const k of ["photo","camera"])q(k).addEventListener("change",async e=>{try{await readPhoto(e.target.files[0])}finally{e.target.value=""}});
 q("pick-btn").onclick=()=>{if(!busy)q("photo").click()};
 q("camera-btn").onclick=e=>{e.stopPropagation();if(!busy)q("camera").click()};
 q("change").onclick=()=>{if(!busy)q("photo").click()};
 q("remove-photo").onclick=()=>{if(busy||!ready)return;confirmSheet("Remove this photo?","The photo and its background removal will be discarded. This only affects this tool.","Remove photo",clearPhoto)};
 const dropEl=q("drop");
 dropEl.addEventListener("click",e=>{if(e.target.closest("button")||busy)return;q("photo").click()});
 ["dragover","dragenter"].forEach(ev=>dropEl.addEventListener(ev,e=>{e.preventDefault();if(!busy)dropEl.classList.add("drag")}));
 ["dragleave","drop"].forEach(ev=>dropEl.addEventListener(ev,e=>{e.preventDefault();dropEl.classList.remove("drag");if(ev==="drop"&&e.dataTransfer&&e.dataTransfer.files[0])readPhoto(e.dataTransfer.files[0])}));
 /* dropping a replacement photo onto the preview is allowed too (locked while busy) */
 ["dragover","drop"].forEach(ev=>preview.addEventListener(ev,e=>{e.preventDefault();if(ev==="drop"&&e.dataTransfer&&e.dataTransfer.files[0])readPhoto(e.dataTransfer.files[0])}));

 /* ---- background removal: the ONE cloud step (unchanged flow) ---- */
 q("remove").onclick=()=>{if(!ready||busy||dead||stroke)return;
  confirmSheet("Send this photo for background removal?","A bot check runs first, then this photo is uploaded to Cloudflare for AI background removal. The token is single-use and never stored. Editing and export stay on this device.","Send photo",()=>{runRemoval()})};
 async function runRemoval(){const n=++generation;busy=true;controls();setProg("Preparing photo…",15);
  let cut=null;session=cloudVerifySession();abort=new AbortController();
  try{
   let upload=await blob(orig,"image/png");if(upload.size>CLOUD_MAX_UPLOAD)upload=await blob(orig,"image/webp",.88);if(upload.size>CLOUD_MAX_UPLOAD)upload=await blob(orig,"image/jpeg",.8);
   const invalid=cloudValidateUpload(upload);if(invalid)throw invalid;if(dead||n!==generation)return;
   setProg("Verifying you’re human…",35);verifyShow(true);
   const token=await session.acquire(q("verify"),()=>dead||n!==generation);
   if(dead||n!==generation)return;session.cleanup();verifyShow(false);
   setProg("Uploading…",60);
   const data=await cloudPostImage({blob:upload,type:upload.type,token:token,signal:abort.signal});
   if(dead||n!==generation)return;
   setProg("Removing background…",85);
   if(data.byteLength>20*1024*1024||sniffKind(new Uint8Array(data,0,Math.min(32,data.byteLength)))!=="png")throw Error("Invalid image response.");
   cut=await decodeFullImage(new Blob([data],{type:"image/png"}));if(dead||n!==generation)return;
   if(Math.abs(cut.width/cut.height-orig.width/orig.height)>.02)throw Error("Unexpected output aspect ratio; cannot safely align mask.");
   const x=mask.getContext("2d");x.clearRect(0,0,mask.width,mask.height);x.drawImage(cut,0,0,mask.width,mask.height);
   initial.getContext("2d").clearRect(0,0,mask.width,mask.height);initial.getContext("2d").drawImage(mask,0,0);
   removed=true;clearHistory();hideProg();
   status("Background removed ("+cut.width+" × "+cut.height+"). Local editing is ready.","ok");
   setTab("refine");schedule()}
  catch(e){if(!dead&&n===generation){const m={"rate-limit":"Too many requests. Try again later.","blocked":"Verification could not load. No photo uploaded.","failed":"Verification failed. No photo uploaded.","expired":"Verification expired. Try again.","timeout":"Request timed out.","verify-timeout":"Verification timed out.","cancelled":"Cancelled.","network":"Network request failed."};status(m[e.cloudCode]||e.message,"err")}}
  finally{dispose(cut);if(n===generation&&!dead){if(session)session.cleanup();session=null;abort=null;busy=false;hideProg();controls()}}};
 q("cancel").onclick=()=>{stop();status("Cancelled. Your existing image is unchanged.")};

 /* ---- brush (tiled copy-on-write) + pan / pinch zoom ---- */
 function point(e){const r=preview.getBoundingClientRect(),z=view.z,vw=orig.width/z,vh=orig.height/z;return {x:(orig.width-vw)/2+view.ox+(e.clientX-r.left)/r.width*vw,y:(orig.height-vh)/2+view.oy+(e.clientY-r.top)/r.height*vh}}
 function tilesForDab(x,y,r){const out=[],tx0=Math.max(0,Math.floor((x-r)/tile)),tx1=Math.min(tileCols-1,Math.floor((x+r)/tile)),ty0=Math.max(0,Math.floor((y-r)/tile)),ty1=Math.min(tileRows-1,Math.floor((y+r)/tile));for(let ty=ty0;ty<=ty1;ty++)for(let tx=tx0;tx<=tx1;tx++)out.push({tx:tx,ty:ty,key:ty*tileCols+tx});return out}
 function paint(p){if(!stroke)return;const x=mask.getContext("2d"),radius=Math.max(1,+q("size").value/2*orig.width/preview.width/view.z),hard=+q("hard").value/100;
  for(const t of tilesForDab(p.x,p.y,radius))if(!stroke.tiles.has(t.key))stroke.tiles.set(t.key,{tx:t.tx,ty:t.ty,before:getTileAlpha(t.tx,t.ty)});
  const g=x.createRadialGradient(p.x,p.y,radius*Math.min(.99,hard),p.x,p.y,radius);g.addColorStop(0,"rgba(255,255,255,1)");g.addColorStop(1,"rgba(255,255,255,0)");
  x.globalCompositeOperation=q("brush").value==="erase"?"destination-out":"source-over";x.fillStyle=g;x.fillRect(p.x-radius,p.y-radius,radius*2,radius*2);x.globalCompositeOperation="source-over"}
 function finishStroke(){if(!stroke)return;const tiles=[...stroke.tiles.values()];stroke=null;
  try{const changed=[];for(const t of tiles){const after=getTileAlpha(t.tx,t.ty);if(!eqArr(t.before,after))changed.push({tx:t.tx,ty:t.ty,before:t.before,after:after})}if(changed.length)push({kind:"tiles",tiles:changed});schedule()}
  catch(err){for(const t of tiles){try{putTileAlpha(t.tx,t.ty,t.before)}catch(ign){}}status("Brush edit could not be saved; restored previous mask.","err");schedule()}}
 preview.addEventListener("pointerdown",e=>{if(!ready||busy||dead)return;e.preventDefault();try{preview.setPointerCapture(e.pointerId)}catch(err){}pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2){pinchD=0;panLast=null;finishStroke();return}
  if(removed&&q("brush").value!=="none"){try{const p=point(e);stroke={tiles:new Map(),last:p,id:e.pointerId};showOrig=false;syncCompareBtn();paint(p);schedule()}catch(err){stroke=null;status("Not enough memory for brush editing.","err")}}
  else panLast={x:e.clientX,y:e.clientY}});
 preview.addEventListener("pointermove",e=>{if(!pointers.has(e.pointerId))return;const prev=pointers.get(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2){const pts=[...pointers.values()],d=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);if(pinchD>0&&d>0)setZoom(view.z*d/pinchD);pinchD=d;return}
  if(stroke&&stroke.id===e.pointerId){const p=point(e),a=stroke.last,step=Math.max(1,+q("size").value/6*orig.width/preview.width/view.z),n=Math.max(1,Math.ceil(Math.hypot(p.x-a.x,p.y-a.y)/step));for(let i=1;i<=n;i++)paint({x:a.x+(p.x-a.x)*i/n,y:a.y+(p.y-a.y)*i/n});stroke.last=p;schedule()}
  else if(panLast){const r=preview.getBoundingClientRect();view.ox+=(e.clientX-panLast.x)/r.width*orig.width/view.z;view.oy+=(e.clientY-panLast.y)/r.height*orig.height/view.z;clampView();panLast={x:e.clientX,y:e.clientY};schedule()}});
 function endPointer(e){pointers.delete(e.pointerId);if(pointers.size<2)pinchD=0;
  if(stroke&&stroke.id===e.pointerId)finishStroke();
  if(e.pointerId&&pointers.size===0)panLast=null}
 preview.addEventListener("pointerup",endPointer);
 preview.addEventListener("pointercancel",endPointer);
 preview.addEventListener("lostpointercapture",endPointer);
 preview.addEventListener("wheel",e=>{if(e.ctrlKey){e.preventDefault();setZoom(view.z*(e.deltaY<0?1.1:0.9))}},{passive:false});
 function syncCompareBtn(){q("compare-btn").setAttribute("aria-pressed",showOrig?"true":"false")}
 q("compare-btn").onclick=()=>{showOrig=!showOrig;syncCompareBtn();schedule()};
 q("zoom-in").onclick=()=>setZoom(view.z*1.25);
 q("zoom-out").onclick=()=>setZoom(view.z/1.25);
 q("reset-view").onclick=resetView;

 /* ---- custom background image ---- */
 q("bg-btn").onclick=()=>{if(!busy)q("bg").click()};
 q("bg").addEventListener("change",async e=>{const n=++bgSeq;let im=null;try{const f=e.target.files[0];if(!f||busy)return;
  const held=await snapshotFile(f);if(!["jpeg","png","webp"].includes(sniffKind(new Uint8Array(await held.slice(0,32).arrayBuffer()))))throw Error("Invalid background image.");
  im=await decodeFullImage(held);if(dead||n!==bgSeq)return;
  const [w,h]=limits(im.width,im.height),c=make(w,h);c.getContext("2d").drawImage(im,0,0,w,h);
  dispose(bg);bg=c;setKey("mode","photo");schedule()}
 catch(err){if(!dead)status(err.message,"err")}
 finally{dispose(im);e.target.value=""}});

 /* ---- export ---- */
 q("width").addEventListener("input",()=>{if(q("lock").checked&&aspect>0){const w=+q("width").value;if(w>0)q("height").value=Math.max(1,Math.round(w/aspect))}});
 q("height").addEventListener("input",()=>{if(q("lock").checked&&aspect>0){const h=+q("height").value;if(h>0)q("width").value=Math.max(1,Math.round(h*aspect))}});
 async function encodeExport(){const w=+q("width").value,h=+q("height").value,t=q("format").value,target=+q("target").value*1024,qual=+q("quality").value/100;
  if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>4096||h>4096||w*h>cap())throw Error("Choose dimensions within the device memory limit ("+cap()+" pixels).");
  const c=make(w,h);try{draw();const x=c.getContext("2d");
   if(t==="image/jpeg"){x.fillStyle="#fff";x.fillRect(0,0,w,h)}
   x.drawImage(result,0,0,w,h);
   let out=await blob(c,t,t==="image/png"?undefined:qual);
   if(out.type!==t)throw Error("This format is not supported by your browser.");
   let over=false;
   if(target>0&&out.size>target){
    if(t==="image/png"){over=true}
    else{let lo=.03,hi=qual,best=out;for(let i=0;i<8;i++){const mid=(lo+hi)/2,b=await blob(c,t,mid);if(b.size<=target){best=b;lo=mid}else{if(best.size>target&&b.size<best.size)best=b;hi=mid}}out=best;over=out.size>target}}
   return {blob:out,over:over,w:w,h:h,t:t,target:target}}
  finally{releaseCanvas(c)}}
 function exportNote(r,downloaded){const fmt=r.t.split("/")[1].toUpperCase();let msg=fmtBytes(r.blob.size)+" — "+r.w+" × "+r.h+" "+fmt;
  if(r.target>0){if(r.over)msg+=r.t==="image/png"?" — target "+Math.round(r.target/1024)+" KB not reached. PNG has no quality setting; try JPEG/WebP or a smaller size. Dimensions unchanged.":" — target "+Math.round(r.target/1024)+" KB not reached; this is the smallest quality allows. Dimensions unchanged.";else msg+=" — within target "+Math.round(r.target/1024)+" KB."}
  else msg+=downloaded?" — exported.":" — ready to download.";
  return msg}
 async function runExport(downloadIt){if(!ready||busy||dead||stroke)return;busy=true;controls();const n=++generation;
  try{const r=await encodeExport();if(dead||n!==generation)return;
   if(downloadIt)download(r.blob,"background-removed."+(r.t==="image/jpeg"?"jpg":r.t==="image/webp"?"webp":"png"));
   q("export-note").textContent=exportNote(r,downloadIt)}
  catch(e){if(!dead)q("export-note").textContent=e.message}
  finally{if(n===generation&&!dead){busy=false;controls()}}}
 q("export").onclick=()=>runExport(true);
 q("check-size").onclick=()=>runExport(false);

 onToolCleanup(()=>{dead=true;stop();bgSeq++;cancelAnimationFrame(raf);clearHistory();dispose(bg);if(photoUrl)URL.revokeObjectURL(photoUrl);for(const c of [orig,mask,initial,subject,result,blurMask,preview])releaseCanvas(c)});
 controls();syncSegs();setTab("background");
 const held=takeHandoff("background-remover");if(held)readPhoto(held);
};
