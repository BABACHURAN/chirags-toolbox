"use strict";
/* Lazy tool module — Document Scanner + Photo to PDF (v1.2.6:
   extracted verbatim from index.html; no behaviour change). Both
   tools keep sharing ONE editor (scanEditor) and ONE processing
   engine, exactly as before. The scanner worker source stays an
   inline Blob worker built from the processing functions'
   .toString() (scanWorkerSource): extracting it to a file would
   break that mechanism and the offline Blob-URL fallback, so it
   deliberately does not move. The IndexedDB draft store stays in
   index.html's core because Settings reads it (draftInfoAll /
   draftDeleteAll) even when the scanner was never opened.
   Loaded on demand by openTool() via TOOL_MODULES. No framework,
   no build step. */
/* ============ Scanner / Photo to PDF (shared page editor) ============ */
const SCAN_FILTERS=[
  {id:"original",name:"Original",b:0,c:0,s:0,sharp:0},
  {id:"auto",name:"Auto Enhance",b:6,c:16,s:10,sharp:35,white:0.35,gamma:0.96},
  {id:"magic",name:"Magic Colour",b:4,c:26,s:38,sharp:45,white:0.65,gamma:0.97},
  {id:"bw",name:"Document B&W",bw:true,c:10},
  {id:"gray",name:"Greyscale",gray:true,c:6,white:0.4,gamma:0.97},
  {id:"lighten",name:"Lighten · Shadow Remove",b:13,c:6,s:-6,sharp:15,white:0.9,gamma:0.78,lift:26},
];
const SCAN_FILTERMAP={};SCAN_FILTERS.forEach(f=>SCAN_FILTERMAP[f.id]=f);
/* ---- Canvas2D readback discipline ----
   A canvas context's attributes are fixed by its FIRST getContext() call,
   so every canvas whose pixels are read back with getImageData() must get
   {willReadFrequently:true} at creation time, before any plain
   getContext("2d") touches it — otherwise Chrome/Android WebView keeps the
   canvas GPU-backed and every readback pays a slow GPU->CPU copy (the
   "multiple readback operations" DevTools warning). Readback-heavy
   canvases (scanner base, corner detection, filters, perspective warp)
   go through readCtx()/readPixels() below. Display/drawing-only canvases
   (on-screen preview, PDF rasterisation, redact stage, processed
   outputs, capture frame) deliberately keep the default context:
   willReadFrequently there would force software rendering and slow
   drawing down. */
function readCtx(cv){return cv.getContext("2d",{willReadFrequently:true})}
function readPixels(cv){return readCtx(cv).getImageData(0,0,cv.width,cv.height)}
/* Build a canvas from finished pixels. putImageData-only output canvas:
   its pixels are drawn/toBlob'd, never read back, so it keeps the
   default context. */
function canvasFromPixels(idata){const cv=document.createElement("canvas");cv.width=idata.width;cv.height=idata.height;cv.getContext("2d").putImageData(idata,0,0);return cv}
/* Draw an image rotated into a plain (unfiltered) canvas at a max dimension (0 = full size).
   This canvas is THE readback source for filters, warp and corner
   detection, so its context is created readback-friendly. */
function scanBaseCanvas(img,rot,maxDim){
  const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height; /* Image or ImageBitmap */
  const swap=rot%180!==0;
  let W=swap?ih:iw,H=swap?iw:ih;
  let sc=1;if(maxDim&&Math.max(W,H)>maxDim)sc=maxDim/Math.max(W,H);
  const cv=document.createElement("canvas");cv.width=Math.max(1,Math.round(W*sc));cv.height=Math.max(1,Math.round(H*sc));
  const cx=readCtx(cv);cx.imageSmoothingEnabled=true;try{cx.imageSmoothingQuality="high"}catch(e){}
  cx.translate(cv.width/2,cv.height/2);cx.rotate(rot*Math.PI/180);cx.scale(sc,sc);
  cx.drawImage(img,-iw/2,-ih/2);
  return cv;
}
function cropCanvas(cv,crop){
  const W=cv.width,H=cv.height;
  const cl=Math.round(W*(crop.l||0)/100),cr=Math.round(W*(crop.r||0)/100),ct=Math.round(H*(crop.t||0)/100),cb=Math.round(H*(crop.b||0)/100);
  if(!cl&&!cr&&!ct&&!cb)return cv;
  const out=document.createElement("canvas");out.width=Math.max(1,W-cl-cr);out.height=Math.max(1,H-ct-cb);
  out.getContext("2d").drawImage(cv,cl,ct,out.width,out.height,0,0,out.width,out.height);
  return out;
}
/* Adaptive Sauvola threshold — each pixel is judged against its local mean and
   spread, so shadows stay white while thin/faint strokes still turn black.
   (Fixed-offset thresholds either blotch in shadow or erase thin strokes.) */
function adaptiveBW(idata,w,h){
  const d=idata.data;const gray=new Float32Array(w*h);
  for(let i=0,p=0;i<d.length;i+=4,p++)gray[p]=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];
  const W=w+1;
  const integ=new Float64Array(W*(h+1)),integSq=new Float64Array(W*(h+1));
  for(let y=0;y<h;y++){let row=0,rowSq=0;for(let x=0;x<w;x++){const g=gray[y*w+x];row+=g;rowSq+=g*g;integ[(y+1)*W+x+1]=integ[y*W+x+1]+row;integSq[(y+1)*W+x+1]=integSq[y*W+x+1]+rowSq}}
  const rad=Math.max(16,Math.min(90,Math.round(Math.min(w,h)/22)));
  const K=0.18,R=128; /* K tuned on synthetic pages: 0.22 erased faint pencil/stamp strokes, 0.18 keeps them and still whites out soft shadow blobs */
  for(let y=0;y<h;y++){
    const y0=Math.max(0,y-rad),y1=Math.min(h-1,y+rad);
    for(let x=0;x<w;x++){
      const x0=Math.max(0,x-rad),x1=Math.min(w-1,x+rad);
      const cnt=(x1-x0+1)*(y1-y0+1);
      const sum=integ[(y1+1)*W+x1+1]-integ[y0*W+x1+1]-integ[(y1+1)*W+x0]+integ[y0*W+x0];
      const sumSq=integSq[(y1+1)*W+x1+1]-integSq[y0*W+x1+1]-integSq[(y1+1)*W+x0]+integSq[y0*W+x0];
      const mean=sum/cnt;
      let variance=sumSq/cnt-mean*mean;if(variance<0)variance=0;
      const std=Math.sqrt(variance);
      let thr=mean*(1+K*((std/R)-1));
      if(std<4)thr=mean-10; /* flat paper area: keep it white */
      const v=gray[y*w+x]>thr?255:0;
      const i=(y*w+x)*4;d[i]=d[i+1]=d[i+2]=v;
    }
  }
}
/* Pure ImageData sharpen — shared by the main thread and the preview worker. */
function sharpenImageData(src,amount){
  const w=src.width,h=src.height;
  if(amount<=0||w<3||h<3)return src;
  const out=new ImageData(w,h);
  const sd=src.data,od=out.data;const a=Math.min(1,amount/100)*0.55; /* gentle: strong unsharp halos around text */
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4;
    if(x===0||y===0||x===w-1||y===h-1){od[i]=sd[i];od[i+1]=sd[i+1];od[i+2]=sd[i+2];od[i+3]=sd[i+3];continue}
    /* Sharpen luminance only — per-channel sharpening fringes colour around letters. */
    const lum=(j)=>0.299*sd[j]+0.587*sd[j+1]+0.114*sd[j+2];
    const centre=lum(i);
    const blur=(lum(i-4)+lum(i+4)+lum(i-w*4)+lum(i+w*4))/4;
    let delta=(centre-blur)*a*2;
    if(delta>24)delta=24;if(delta<-24)delta=-24; /* clamp overshoot so edges stay clean, no white halo */
    od[i]=Math.max(0,Math.min(255,sd[i]+delta));
    od[i+1]=Math.max(0,Math.min(255,sd[i+1]+delta));
    od[i+2]=Math.max(0,Math.min(255,sd[i+2]+delta));
    od[i+3]=sd[i+3];
  }
  return out;
}
function sharpenCanvas(cv,amount){
  if(amount<=0)return;
  const ctx=readCtx(cv);
  ctx.putImageData(sharpenImageData(ctx.getImageData(0,0,cv.width,cv.height),amount),0,0);
}
/* Pure ImageData filter core (preset + user sliders) — shared by the main
   thread and the preview worker, so both paths produce identical pixels. */
function applyFilterImageData(srcData,settings){
  const preset=SCAN_FILTERMAP[settings.filter]||SCAN_FILTERS[0];
  const bright=(preset.b||0)+(settings.bright||0);
  const contrast=(preset.c||0)+(settings.contrast||0);
  const sat=(preset.s||0)+(settings.sat||0);
  const white=preset.white||0,gamma=preset.gamma||1,lift=preset.lift||0;
  const idata=new ImageData(new Uint8ClampedArray(srcData.data),srcData.width,srcData.height),d=idata.data;
  /* Paper-white / ink-black stretch: sample the luminance histogram and map the
     paper level (99th percentile) towards white and the ink level (2nd percentile)
     towards black, blended by the preset's white strength. This cleans grey/yellow
     paper and deepens text without the blotchiness of a hard threshold, and faint
     stamps survive because the white point sits above the paper, not at pure white. */
  let wp=255,bp=0;
  if(white>0){
    const hist=new Float64Array(256);let sampled=0;
    const step=Math.max(4,Math.floor(d.length/4/400000))*4;
    for(let i=0;i<d.length;i+=step){const lum=Math.round(0.299*d[i]+0.587*d[i+1]+0.114*d[i+2]);hist[Math.max(0,Math.min(255,lum))]++;sampled++}
    if(sampled>100){
      let acc=0,lo=null,hi=null;
      for(let v=0;v<256;v++){acc+=hist[v];if(lo===null&&acc>=sampled*0.02)lo=v;if(hi===null&&acc>=sampled*0.99)hi=v}
      if(lo!==null&&hi!==null&&hi-lo>40){bp=lo;wp=hi}
    }
  }
  const stretch=255/Math.max(1,wp-bp);
  const cAdj=Math.max(-100,Math.min(100,contrast));
  const lvl=cAdj*1.27; // map -100..100 slider range to -127..127 contrast level
  const cf=(259*(lvl+255))/(255*(259-lvl)); // standard contrast factor
  const bAdd=bright*1.6+lift;
  const sF=1+sat/100;
  const doGray=preset.gray||preset.bw;
  for(let i=0;i<d.length;i+=4){
    let r=d[i],g=d[i+1],b=d[i+2];
    if(gamma!==1){r=255*Math.pow(r/255,gamma);g=255*Math.pow(g/255,gamma);b=255*Math.pow(b/255,gamma)}
    r=cf*(r-128)+128+bAdd;g=cf*(g-128)+128+bAdd;b=cf*(b-128)+128+bAdd;
    if(white>0){
      const k=white*0.85;
      r+=( (r-bp)*stretch - r )*k; g+=( (g-bp)*stretch - g )*k; b+=( (b-bp)*stretch - b )*k;
      const lum=0.299*r+0.587*g+0.114*b;
      if(lum>170){const f=white*Math.min(1,(lum-170)/85)*0.4;r+=(255-r)*f;g+=(255-g)*f;b+=(255-b)*f;
        /* neutralise yellow/grey cast on near-white paper only */
        const avg=(r+g+b)/3;r+=(avg-r)*white*0.3;g+=(avg-g)*white*0.3;b+=(avg-b)*white*0.3;}
    }
    if(sF!==1){const lum=0.299*r+0.587*g+0.114*b;r=lum+(r-lum)*sF;g=lum+(g-lum)*sF;b=lum+(b-lum)*sF}
    if(doGray){const lum=0.299*r+0.587*g+0.114*b;r=g=b=lum}
    d[i]=r<0?0:r>255?255:r;d[i+1]=g<0?0:g>255?255:g;d[i+2]=b<0?0:b>255?255:b;
  }
  if(preset.bw)adaptiveBW(idata,idata.width,idata.height);
  return sharpenImageData(idata,(preset.sharp||0)+(settings.sharp||0));
}
/* Apply a filter preset + user sliders to a base canvas; returns a new canvas.
   Exactly one readback of the base per call — callers that need several
   filtered variants of the same pixels (filter chips) read once and call
   applyFilterImageData() directly instead. */
function applyScanFilter(base,settings){
  return canvasFromPixels(applyFilterImageData(readPixels(base),settings));
}
/* Solve the 8x8 homography mapping dst points -> src points (arrays of 4 {x,y}). */
function homography(dst,src){
  const A=[],b=[];
  for(let i=0;i<4;i++){const x=dst[i].x,y=dst[i].y,X=src[i].x,Y=src[i].y;
    A.push([x,y,1,0,0,0,-x*X,-y*X]);b.push(X);
    A.push([0,0,0,x,y,1,-x*Y,-y*Y]);b.push(Y);}
  const n=8;
  for(let col=0,row=0;col<n&&row<n;col++,row++){
    let piv=row;for(let r=row+1;r<n;r++)if(Math.abs(A[r][col])>Math.abs(A[piv][col]))piv=r;
    if(Math.abs(A[piv][col])<1e-10)return null;
    if(piv!==row){const t=A[row];A[row]=A[piv];A[piv]=t;const tb=b[row];b[row]=b[piv];b[piv]=tb}
    for(let r=0;r<n;r++){if(r===row)continue;const f=A[r][col]/A[row][col];if(!f)continue;for(let c=col;c<n;c++)A[r][c]-=f*A[row][c];b[r]-=f*b[row]}
  }
  return A.map((row,i)=>b[i]/row[i]);
}
/* Pure ImageData perspective warp — shared by the main thread and the worker.
   Returns null when the homography cannot be solved. */
function warpImageData(srcData,quad){
  const sw=srcData.width,sh=srcData.height;
  const q=quad.map(p=>({x:p.x*sw,y:p.y*sh}));
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  let W=Math.max(2,Math.round(Math.max(dist(q[0],q[1]),dist(q[3],q[2]))));
  let H=Math.max(2,Math.round(Math.max(dist(q[0],q[3]),dist(q[1],q[2]))));
  const cap=4200,sc=Math.min(1,cap/Math.max(W,H)); /* keep full-res pages: 4200px ≈ A4 at ~360 DPI */
  W=Math.max(2,Math.round(W*sc));H=Math.max(2,Math.round(H*sc));
  const dst=[{x:0,y:0},{x:W-1,y:0},{x:W-1,y:H-1},{x:0,y:H-1}];
  const hm=homography(dst,q);if(!hm)return null;
  const sd=srcData.data;
  const oid=new ImageData(W,H),od=oid.data;
  const a=hm[0],b=hm[1],c=hm[2],d=hm[3],e=hm[4],f=hm[5],g=hm[6],hh=hm[7];
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const den=g*x+hh*y+1,sx=(a*x+b*y+c)/den,sy=(d*x+e*y+f)/den;
    const oi=(y*W+x)*4;
    if(sx<0||sy<0||sx>sw-1||sy>sh-1){od[oi]=0;od[oi+1]=0;od[oi+2]=0;od[oi+3]=255;continue}
    const x0=Math.floor(sx),y0=Math.floor(sy),x1=Math.min(sw-1,x0+1),y1=Math.min(sh-1,y0+1),fx=sx-x0,fy=sy-y0;
    for(let ch=0;ch<4;ch++){
      const v00=sd[(y0*sw+x0)*4+ch],v10=sd[(y0*sw+x1)*4+ch],v01=sd[(y1*sw+x0)*4+ch],v11=sd[(y1*sw+x1)*4+ch];
      od[oi+ch]=(v00*(1-fx)+v10*fx)*(1-fy)+(v01*(1-fx)+v11*fx)*fy;
    }
  }
  return oid;
}
/* Perspective-warp the quadrilateral (fractions of the source, TL,TR,BR,BL) into a rectangle, sampling the full source. */
function warpCanvas(src,quad){
  const res=warpImageData(readPixels(src),quad);
  if(!res)return src;
  return canvasFromPixels(res);
}
/* Lightweight document corner detection on a downscaled copy: blur, Otsu threshold,
   then the mask's diagonal extremes give the four corners. Returns fractions or null. */
function detectCornersFromPixels(d,w,h){
  if(w<24||h<24)return null;
  let gray=new Float32Array(w*h);
  for(let i=0,p=0;i<d.length;i+=4,p++)gray[p]=0.299*d[i]+0.587*d[i+1]+0.114*d[i+2];
  const bl=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){let s=0,n=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=w||yy>=h)continue;s+=gray[yy*w+xx];n++}bl[y*w+x]=s/n}
  gray=bl;
  const hist=new Float64Array(256);
  for(let i=0;i<gray.length;i++)hist[Math.max(0,Math.min(255,Math.round(gray[i])))]++;
  const total=w*h;let sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];
  let sumB=0,wB=0,best=-1,thr=127;
  for(let i=0;i<256;i++){wB+=hist[i];if(!wB)continue;const wF=total-wB;if(!wF)break;sumB+=i*hist[i];const mB=sumB/wB,mF=(sum-sumB)/wF,between=wB*wF*(mB-mF)*(mB-mF);if(between>best){best=between;thr=i}}
  function tryMask(invert){
    /* Fill each row between its leftmost and rightmost mask pixel first:
       text and print inside the page are holes in the mask, and without
       filling, a text-heavy page's mask fills too little of its own quad
       and detection is wrongly rejected. */
    const filled=new Uint8Array(w*h);
    for(let y=0;y<h;y++){
      let mn=-1,mx=-1;
      for(let x=0;x<w;x++){const on=invert?gray[y*w+x]<=thr:gray[y*w+x]>thr;if(on){if(mn<0)mn=x;mx=x}}
      if(mn>=0)for(let x=mn;x<=mx;x++)filled[y*w+x]=1;
    }
    let cnt=0;const pts=[];
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){if(filled[y*w+x]){cnt++;pts.push(x,y)}}
    const frac=cnt/total;if(frac<0.10||frac>0.92)return null;
    let tl=null,tr=null,br=null,blq=null,sMin=Infinity,sMax=-Infinity,dMin=Infinity,dMax=-Infinity;
    for(let i=0;i<pts.length;i+=2){const x=pts[i],y=pts[i+1],s=x+y,df=x-y;
      if(s<sMin){sMin=s;tl=[x,y]}if(s>sMax){sMax=s;br=[x,y]}if(df>dMax){dMax=df;tr=[x,y]}if(df<dMin){dMin=df;blq=[x,y]}}
    if(!tl||!tr||!br||!blq)return null;
    const quad=[tl,tr,br,blq].map(pt=>({x:pt[0]/(w-1),y:pt[1]/(h-1)}));
    let area=0;for(let i=0;i<4;i++){const pa=quad[i],pb=quad[(i+1)%4];area+=pa.x*pb.y-pb.x*pa.y}
    area=Math.abs(area)/2;
    if(area<0.10||area>0.995)return null;
    if(frac/area<0.68)return null;
    for(let i=0;i<4;i++){const pa=quad[i],pb=quad[(i+1)%4];if(Math.hypot(pa.x-pb.x,pa.y-pb.y)<0.18)return null}
    const frame=[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
    if(quad.every((qq,i)=>Math.abs(qq.x-frame[i].x)<0.025&&Math.abs(qq.y-frame[i].y)<0.025))return null;
    return quad;
  }
  return tryMask(false)||tryMask(true);
}
/* Main-thread corner detection: downscale to 320px, read the pixels once,
   then run the SAME pure algorithm the worker runs — identical thresholds
   and identical results on both paths. */
function detectCorners(img,rot){
  const base=scanBaseCanvas(img,rot,320);const w=base.width,h=base.height;
  if(w<24||h<24){releaseCanvas(base);return null}
  const d=readPixels(base).data;
  releaseCanvas(base); /* getImageData returned a copy — the temp canvas is free to go */
  return detectCornersFromPixels(d,w,h);
}
/* Inline preview worker: the heavy per-pixel work (perspective warp, adaptive
   B&W threshold, shadow removal / paper-white stretch, sharpening) runs off the
   main thread. The worker code is assembled from the SAME pure functions the
   main thread uses (via Function.prototype.toString) plus the filter table, and
   loaded from a Blob URL — no external script, no network, works offline and
   on GitHub Pages. If Worker/Blob is unavailable or the worker fails, the
   editor transparently falls back to the identical main-thread functions. */
let _scanWorkerSrc=null;
function scanWorkerSource(){
  if(_scanWorkerSrc)return _scanWorkerSrc;
  _scanWorkerSrc="const SCAN_FILTERS="+JSON.stringify(SCAN_FILTERS)+";\n"
    +"const SCAN_FILTERMAP={};SCAN_FILTERS.forEach(function(f){SCAN_FILTERMAP[f.id]=f});\n"
    +adaptiveBW.toString()+"\n"
    +sharpenImageData.toString()+"\n"
    +applyFilterImageData.toString()+"\n"
    +homography.toString()+"\n"
    +warpImageData.toString()+"\n"
    +detectCornersFromPixels.toString()+"\n"
    +"onmessage=function(e){var m=e.data;if(m.kind==='corners'){var r=null;try{r=detectCornersFromPixels(m.data.data,m.data.width,m.data.height)}catch(err){}postMessage({id:m.id,kind:'corners',ok:true,corners:r});return;}try{var d=m.data;if(m.corners)d=warpImageData(d,m.corners);if(!d)throw new Error('warp failed');d=applyFilterImageData(d,m.settings);postMessage({id:m.id,ok:true,data:d},[d.data.buffer]);}catch(err){postMessage({id:m.id,ok:false,error:String(err&&err.message||err)});}};";
  return _scanWorkerSrc;
}

function scanEditor(root,withCamera){
  root.innerHTML='<div class="panel scanpanel">'
    +'<div class="steps" data-steps><div class="step on" data-step="1"><b>1</b><span>Add</span></div><div class="step" data-step="2"><b>2</b><span>Adjust</span></div><div class="step" data-step="3"><b>3</b><span>Create</span></div></div>'
    +'<div class="draftbox hidden" data-draftbox><p data-draftinfo></p><div class="row"><button type="button" class="btn primary" data-draftrestore>Restore unfinished scan</button><button type="button" class="btn danger" data-draftdiscard>Discard draft</button></div></div>'
    +(withCamera?'<label class="f">Scan quality</label><div class="seg quality" role="group" aria-label="Scan quality" data-scanq style="margin-bottom:6px"><button type="button" data-scanq-set="fast" aria-pressed="false">Fast<small>720p</small></button><button type="button" data-scanq-set="balanced" aria-pressed="false">Balanced<small>1080p</small></button><button type="button" data-scanq-set="ultra" aria-pressed="false">Ultra<small>4K</small></button></div>'
      +'<p class="kbd-note" data-scanq-note style="margin:0 0 10px"></p>'
      +'<details class="help" style="margin:0 0 10px"><summary>About scan quality</summary><p style="margin:6px 0 0">Fast is lightest on memory — fine for quick notes and forms. Balanced is sharp for documents and light on memory. Ultra is sharpest, but each page uses much more memory while scanning. Previews stay small, whatever you pick.</p></details>'
      +'<div class="row"><button class="btn primary" data-cam>Open camera</button><button class="btn" data-addphotos>Add photos</button><button type="button" class="btn" data-addfiles>Choose from Files app</button></div>'
      +'<div data-camwrap class="hidden" style="margin-top:12px"><div class="camstage"><video class="cam" data-video playsinline muted></video><button type="button" class="torchbtn" data-torch aria-pressed="false" aria-label="Flashlight is off. Turn flashlight on" title="Flashlight" disabled><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2h8v4H8z"/><path d="M8 6h8l-1 13a2 2 0 0 1-2 1.7h-2A2 2 0 0 1 9 19z"/><path d="M11 11h2"/><line class="torchline" x1="3.5" y1="3.5" x2="20.5" y2="20.5"/></svg><span class="sr-only">Flashlight</span></button></div><div class="row" style="margin-top:10px"><button class="btn primary" data-capture>Capture page</button><button class="btn" data-camstop>Close camera</button></div></div><div class="status" data-camstatus></div>'
      :'<div class="filepick" data-addphotos-pick tabindex="0" role="button"><div class="fname">Tap to add photos</div><div class="fmeta">JPG / PNG / WebP · add as many pages as you like</div></div>'
      +'<div class="row" style="margin-top:6px"><button type="button" class="btn" data-addfiles>Choose from Files app</button></div>')
    +'<p class="kbd-note" data-importhint style="margin:8px 0 0">Select multiple photos to add pages.</p>'
    +'<details class="help" style="margin:0 0 10px"><summary>Adding photos</summary><p style="margin:6px 0 0">Long-press one photo, then tap the others to select many at once. Tapping Add photos again adds more pages — existing pages are never replaced. If your gallery only sends one photo, choose it through the Files app instead.</p></details>'
    +'<label class="checkline"><input type="checkbox" data-draft-toggle> <span><strong>Save scan draft</strong><br><span class="kbd-note">Resume unfinished scans on this device.</span></span></label>'
    +'<label class="checkline hidden" data-draft-autoclear-wrap hidden><input type="checkbox" data-draft-autoclear> Delete draft after export</label>'
    +'<details class="help" style="margin:0 0 10px"><summary>About scan drafts</summary><p style="margin:6px 0 0">With saving on, pages are kept on this device (in this browser) as you work, so you can restore them after a refresh or if the browser closes. Drafts are never uploaded. Turning saving off stops new drafts; a draft already saved stays until you discard it here or clear it in Settings → Privacy &amp; data. “Delete draft after export” removes the saved draft automatically once the PDF is created.</p></details>'
    +'<input type="file" class="hidden" data-filefm accept="image/*" multiple aria-label="Choose images from the Files app">'
    +'<input type="file" class="hidden" data-file accept="image/*" multiple aria-label="Choose images from gallery">'
    +'<div data-pages></div>'
    +'<div data-editor class="hidden">'
    +'<div class="previewbox"><div class="pvlabel" data-pvlabel>Preview</div><div class="cropstage" data-cropstage><canvas data-preview width="600" height="400"></canvas><svg class="quadsvg hidden" data-quadsvg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path data-quadshade fill-rule="evenodd" fill="rgba(18,16,10,.45)" d=""/><polygon data-quadpoly points="" fill="rgba(12,107,88,.10)" stroke="var(--brand)" stroke-width="2" vector-effect="non-scaling-stroke"/></svg><div class="croplayer hidden" data-cornerlayer></div><div class="croplayer hidden" data-croplayer><div class="croprect" data-croprect></div></div></div></div>'
    +'<div class="editbar hidden" data-editbar></div>'
    +'<div class="pagerow"><button type="button" class="pagenav" data-prevpage aria-label="Previous page">‹</button><div class="strip" data-strip aria-label="Pages"></div><button type="button" class="pagenav" data-nextpage aria-label="Next page">›</button></div>'
    +'<div class="rotbar" data-rotbar><button type="button" class="btn" data-rotl aria-label="Rotate selected page 90 degrees left"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>Rotate left</button><button type="button" class="btn" data-rotr aria-label="Rotate selected page 90 degrees right"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>Rotate right</button></div>'
    +'<div class="edtabs" role="tablist" aria-label="Editing tools"><button type="button" class="edtab" data-tab="filters" role="tab" id="edtab-filters" aria-controls="edpanel-filters" aria-selected="true">Filters</button><button type="button" class="edtab" data-tab="adjust" role="tab" id="edtab-adjust" aria-controls="edpanel-adjust" aria-selected="false" tabindex="-1">Adjust</button><button type="button" class="edtab" data-tab="crop" role="tab" id="edtab-crop" aria-controls="edpanel-crop" aria-selected="false" tabindex="-1">Crop</button><button type="button" class="edtab" data-tab="pages" role="tab" id="edtab-pages" aria-controls="edpanel-pages" aria-selected="false" tabindex="-1">Pages</button><button type="button" class="edtab" data-tab="output" role="tab" id="edtab-output" aria-controls="edpanel-output" aria-selected="false" tabindex="-1">Output</button></div>'
    +'<div class="status" data-applystatus></div>'
    +'<div class="edpanel" data-panel="filters" id="edpanel-filters" role="tabpanel" aria-labelledby="edtab-filters" tabindex="0"><h3>Filter — tap a look for the selected page</h3>'
    +'<div class="filterrow" data-filters></div>'
    +'<div style="margin-top:4px"><button class="btn primary block" data-applyall>Apply filter to all pages</button></div>'
    +'<label class="checkline"><input type="checkbox" data-applyall-toggle/> Apply to all pages automatically — changes and new pages use this filter</label></div>'
    +'<div class="edpanel hidden" data-panel="adjust" id="edpanel-adjust" role="tabpanel" aria-labelledby="edtab-adjust" tabindex="0"><div class="adjustcard"><div class="sliders">'
    +'<div><label class="f">Brightness <span data-bv>0</span></label><input type="range" data-bright min="-60" max="60" value="0"></div>'
    +'<div><label class="f">Contrast <span data-cv>0</span></label><input type="range" data-contrast min="-60" max="60" value="0"></div>'
    +'<div><label class="f">Saturation <span data-sv>0</span></label><input type="range" data-sat min="-60" max="60" value="0"></div>'
    +'<div><label class="f">Sharpness <span data-shv>0</span></label><input type="range" data-sharp min="0" max="100" value="0"></div>'
    +'</div>'
    +'<p class="kbd-note" style="margin-top:10px">Sliders fine-tune the selected page on top of its filter look.</p></div></div>'
    +'<div class="edpanel hidden" data-panel="crop" id="edpanel-crop" role="tabpanel" aria-labelledby="edtab-crop" tabindex="0"><h3>Crop & document corners</h3>'
    +'<div class="row"><button class="btn" data-cropmode aria-pressed="false">Crop visually</button><button class="btn" data-cornermode aria-pressed="false">Adjust corners</button></div>'
    +'<div class="row" style="margin-top:8px"><button class="btn" data-detect>Auto-detect corners</button><button class="btn" data-fullpage>Full page</button><button class="btn" data-cropreset>Reset crop</button><button class="btn" data-applycrop>Apply crop to all pages</button></div>'
    +'<p class="kbd-note">Corners are auto-detected when a page is added, and the page is straightened (perspective-corrected) in the preview and the PDF. While you crop or drag corners, the Done button stays in the bar right under the preview.</p>'
    +'<details class="precise"><summary>Precise crop values</summary><div class="row"><div><label class="f">Crop top %</label><input type="number" data-ct min="0" max="45" value="0"></div><div><label class="f">Crop bottom %</label><input type="number" data-cb min="0" max="45" value="0"></div><div><label class="f">Crop left %</label><input type="number" data-cl min="0" max="45" value="0"></div><div><label class="f">Crop right %</label><input type="number" data-cr min="0" max="45" value="0"></div></div>'
    +'<p class="kbd-note">Filters and sliders apply per page unless “Apply filter to all pages” is used. Crop and rotation stay per page unless you use “Apply crop to all pages”.</p></details></div>'
    +'<div class="edpanel hidden" data-panel="pages" id="edpanel-pages" role="tabpanel" aria-labelledby="edtab-pages" tabindex="0"><div data-pagelist></div><p class="kbd-note">Tap a row to edit that page. Arrows reorder it, the curved arrow rotates it, × deletes it.</p></div>'
    +'<div class="edpanel hidden" data-panel="output" id="edpanel-output" role="tabpanel" aria-labelledby="edtab-output" tabindex="0"><label class="f">PDF quality</label><select data-quality><option value="high" selected>High · 300 DPI</option><option value="balanced">Balanced · 200 DPI</option><option value="small">Small file · 150 DPI</option></select>'
    +'<p class="kbd-note">High is sharpest (JPEG 95%) and keeps every pixel from your photo or capture — pages are never downscaled. Balanced uses JPEG 88%; Small file uses JPEG 75% and caps pages at 2000 px. Document B&W pages are stored losslessly (PNG) in High and Balanced.</p>'
    +outNameRow(withCamera?"Scanned_Document":"Photos","pdf")
    +'</div></div>'
    +'<div class="status" data-status></div>'
    +'<div class="stickybar"><div class="stickybar-in"><span class="sbcount" data-pagecount>No pages yet</span><button class="btn primary big" data-go disabled>Create PDF</button></div></div></div>';
  const s=root.querySelector("[data-status]");
  const cs=root.querySelector("[data-camstatus]");
  const camStatus=(type,html)=>statusBox(cs||s,type,html);
  const bar=root.querySelector(".stickybar");
  const pages=[];let sel=0,stream=null,editMode=null,exporting=false;
  /* Scan quality state: the saved choice wins; otherwise Balanced (1080p)
     on every device. The note names the selected mode only; the
     memory/use guidance lives in the About scan quality details. */
  let scanQ=getScanQuality();
  const qBtns=root.querySelectorAll("[data-scanq-set]");
  const qNote=root.querySelector("[data-scanq-note]");
  const QNOTES={fast:"Fast · 720p",balanced:"Balanced · 1080p",ultra:"Ultra · 4K"};
  function paintScanQ(){qBtns.forEach(b=>b.setAttribute("aria-pressed",b.dataset.scanqSet===scanQ?"true":"false"));if(qNote)qNote.textContent=QNOTES[scanQ]||""}
  qBtns.forEach(b=>b.addEventListener("click",()=>{scanQ=b.dataset.scanqSet;setScanQuality(scanQ);paintScanQ()}));
  paintScanQ();
  /* ---- Optional draft recovery (Stage 5) ----
     Saving is debounced (900 ms after the last change) and serialised:
     one write at a time, and a change made mid-write simply marks the
     draft dirty so it is written once more afterwards. The record holds
     references to the pages' existing Blobs — no pixel copies, no
     Base64 — so saving never duplicates full-resolution images in RAM
     and does not touch the capture/preview path at all. */
  const draftToolId=withCamera?"scanner":"photo-pdf";
  let draftTimer=null,draftSaving=false,draftDirty=false,draftQuotaOff=false,restoringDraft=false;
  const draftToggle=root.querySelector("[data-draft-toggle]");
  const draftAutoToggle=root.querySelector("[data-draft-autoclear]");
  const draftAutoWrap=root.querySelector("[data-draft-autoclear-wrap]");
  const draftStatusEl=root.querySelector("[data-draftstatus]");
  /* The auto-delete option only applies when draft saving is on, so it
     is shown only then (hidden otherwise). Uses the .hidden class, not
     the hidden attribute: .checkline sets display:flex, which overrides
     the UA stylesheet's [hidden] rule, so the attribute alone does not
     hide the label. */
  function syncDraftAutoWrap(){if(draftAutoWrap){draftAutoWrap.classList.toggle('hidden',!getDraftPref());draftAutoWrap.hidden=!getDraftPref();}}
  const draftBox=root.querySelector("[data-draftbox]");
  const draftInfoEl=root.querySelector("[data-draftinfo]");
  function draftEnabled(){return getDraftPref()&&!draftQuotaOff&&("indexedDB" in window)}
  async function refreshDraftIndicator(){
    if(!draftStatusEl)return;
    if(!("indexedDB" in window)){draftStatusEl.textContent="Draft recovery isn't available in this browser (no IndexedDB).";return}
    const m=await draftGetMeta(draftToolId);
    if(m&&m.count)draftStatusEl.textContent="Draft on this device: "+m.count+" page"+(m.count===1?"":"s")+" · about "+fmtBytes(m.bytes)+(m.updatedAt?" · saved "+fmtDraftWhen(m.updatedAt):"")+". Stored only in this browser — clear it any time in Settings → Privacy & data.";
    else draftStatusEl.textContent=getDraftPref()?"Draft recovery is on — pages you add are kept on this device as you work.":"Draft recovery is off — nothing from this scan is kept after you leave.";
  }
  function scheduleDraftSave(){
    if(!draftEnabled())return;
    draftDirty=true;
    if(draftTimer)clearTimeout(draftTimer);
    draftTimer=setTimeout(()=>{draftTimer=null;saveDraftNow()},900);
  }
  async function saveDraftNow(){
    if(draftTimer){clearTimeout(draftTimer);draftTimer=null}
    if(!draftEnabled())return;
    if(draftSaving){draftDirty=true;return}
    if(!pages.length){draftDirty=false;await draftDelete(draftToolId);refreshDraftIndicator();return}
    draftSaving=true;draftDirty=false;
    try{
      const rec={id:draftToolId,updatedAt:Date.now(),quality:withCamera?scanQ:null,pages:[]};
      let bytes=0;
      for(const p of pages){
        let blob=p.blob||null;
        if(!blob&&p.url){try{blob=await (await fetch(p.url)).blob()}catch(e){blob=null}}
        if(!blob&&p.img&&p.img.toBlob){try{blob=await new Promise(r=>p.img.toBlob(r,"image/jpeg",0.92))}catch(e){blob=null}}
        if(blob)bytes+=blob.size||0;
        rec.pages.push({blob:blob,rot:p.rot,crop:{t:p.crop.t,b:p.crop.b,l:p.crop.l,r:p.crop.r},corners:p.corners?p.corners.map(c=>({x:c.x,y:c.y})):null,filter:p.filter,bright:p.bright,contrast:p.contrast,sat:p.sat,sharp:p.sharp,srcW:p.srcW||0,srcH:p.srcH||0});
      }
      rec.bytes=bytes;
      await draftPut(rec);
    }catch(e){
      if(e&&(e.name==="QuotaExceededError"||/quota/i.test(String(e.message||e.name||"")))){
        draftQuotaOff=true;
        statusBox(s,"err","Draft could not be saved — this device's storage is full. Draft saving is paused for this session, but your pages here are unaffected and you can still create the PDF.");
      }
    }
    draftSaving=false;
    refreshDraftIndicator();
    if(draftDirty)scheduleDraftSave();
  }
  async function checkDraftBanner(){
    if(!("indexedDB" in window))return;
    const m=await draftGetMeta(draftToolId);
    if(m&&m.count&&draftBox&&draftInfoEl){
      draftInfoEl.innerHTML="<b>Unfinished scan found</b> — "+m.count+" page"+(m.count===1?"":"s")+" (about "+fmtBytes(m.bytes)+")"+(m.updatedAt?" saved "+esc(fmtDraftWhen(m.updatedAt)):"")+". Restore it to keep working on those pages, or discard it.";
      draftBox.classList.remove("hidden");
    }
    refreshDraftIndicator();
  }
  async function restoreDraft(){
    const rec=await draftRead(draftToolId);
    if(!rec||!rec.pages||!rec.pages.length){statusBox(s,"info","That draft could not be read — it may have been cleared. Your current pages are unchanged.");return}
    restoringDraft=true;
    let added=0,skipped=0;
    try{
      for(const dp of rec.pages){
        if(!dp.blob){skipped++;continue}
        const url=URL.createObjectURL(dp.blob);const img=new Image();
        try{await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src=url})}
        catch(e){URL.revokeObjectURL(url);skipped++;continue}
        addImage(img,url,dp.blob,true);
        const pg=pages[pages.length-1];
        if(pg){
          pg.rot=dp.rot||0;
          pg.crop=dp.crop?{t:dp.crop.t||0,b:dp.crop.b||0,l:dp.crop.l||0,r:dp.crop.r||0}:{t:0,b:0,l:0,r:0};
          pg.corners=dp.corners?dp.corners.map(c=>({x:c.x,y:c.y})):null;
          pg.filter=dp.filter||"original";pg.bright=dp.bright||0;pg.contrast=dp.contrast||0;pg.sat=dp.sat||0;pg.sharp=dp.sharp||0;
          if(lowMemEffective()){
            const mx=Math.max(img.naturalWidth||0,img.naturalHeight||0);
            if(mx>2560){const sc=2560/mx;const cv=document.createElement("canvas");cv.width=Math.max(1,Math.round(img.naturalWidth*sc));cv.height=Math.max(1,Math.round(img.naturalHeight*sc));cv.getContext("2d").drawImage(img,0,0,cv.width,cv.height);pg.img=cv}
          }
        }
        added++;
        await uiYield(); /* one page at a time: restore stays sequential and light */
      }
    }finally{restoringDraft=false}
    if(draftBox)draftBox.classList.add("hidden");
    if(added){sel=pages.length-1;renderPages();syncEditor();if(rec.quality&&withCamera&&SCAN_QUALITY[rec.quality]){scanQ=rec.quality;setScanQuality(scanQ);paintScanQ()}}
    statusBox(s,added?"ok":"err",added?("Restored <b>"+added+" page"+(added===1?"":"s")+"</b> from your saved draft"+(skipped?" — "+skipped+" page(s) could not be read and were skipped":"")+". Check the pages, then create the PDF."):"None of the draft's pages could be read — your current pages are unchanged.");
    if(added)scheduleDraftSave();
    refreshDraftIndicator();
  }
  if(draftToggle){
    draftToggle.checked=getDraftPref();
    syncDraftAutoWrap();
    draftToggle.addEventListener("change",()=>{
      setDraftPref(draftToggle.checked);
      syncDraftAutoWrap();
      if(draftToggle.checked){draftQuotaOff=false;scheduleDraftSave();statusBox(s,"ok","Draft recovery on — this scan's pages will be kept on this device as you work, so you can restore them after a refresh or if the browser closes.")}
      else statusBox(s,"info","Draft recovery off — no new draft will be saved. A draft already saved stays until you discard it here or clear it in Settings.");
      refreshDraftIndicator();
    });
  }
  if(draftAutoToggle){
    draftAutoToggle.checked=getDraftAutoClear();
    draftAutoToggle.addEventListener("change",()=>{setDraftAutoClear(draftAutoToggle.checked);statusBox(s,"info",draftAutoToggle.checked?"Saved drafts will now be deleted automatically after a successful PDF export.":"Saved drafts will be kept after PDF export until you discard them.")});
  }
  const _drb=root.querySelector("[data-draftrestore]");if(_drb)_drb.addEventListener("click",restoreDraft);
  const _ddb2=root.querySelector("[data-draftdiscard]");if(_ddb2)_ddb2.addEventListener("click",async()=>{await draftDelete(draftToolId);if(draftBox)draftBox.classList.add("hidden");statusBox(s,"info","Saved draft discarded — it was deleted from this device. Pages currently open here are not affected.");refreshDraftIndicator()});
  checkDraftBanner();
  const frameCorners=()=>[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
  const fileInp=root.querySelector("[data-file]");
  const defaultSettings=()=>({filter:"original",bright:0,contrast:0,sat:0,sharp:0});
  function settingsOf(p){return{filter:p.filter,bright:p.bright,contrast:p.contrast,sat:p.sat,sharp:p.sharp}}
  function copySettings(from,to){to.filter=from.filter;to.bright=from.bright;to.contrast=from.contrast;to.sat=from.sat;to.sharp=from.sharp}
  function addImage(img,url,blob,quiet){
    const pg={img,blob:blob||null,url:url||null,rot:0,crop:{t:0,b:0,l:0,r:0},corners:null,...defaultSettings()};
    pg.srcW=img.naturalWidth;pg.srcH=img.naturalHeight;
    if(root.querySelector("[data-applyall-toggle]").checked&&pages.length)copySettings(settingsOf(pages[sel]),pg);
    pages.push(pg);sel=pages.length-1;if(!quiet){renderPages();syncEditor()}
    if(!restoringDraft)scheduleDraftSave();
    /* Detection runs in the worker; the page is editable immediately and
       the corners + straightened preview land when detection returns.
       A stale result (page deleted, rotated, or corners set by hand in the
       meantime) is dropped instead of overwriting the user's state. */
    const reqRot=pg.rot;
    detectCornersAsync(pg.img,reqRot).then(det=>{
      if(!det||pages.indexOf(pg)<0||pg.rot!==reqRot||pg.corners)return;
      pg.corners=det;const i=pages.indexOf(pg);refreshThumb(i);if(i===sel)renderPreview();
    });
    const longest=Math.max(pg.srcW||0,pg.srcH||0);
    if(!quiet&&longest&&longest<2000)camStatus("info","Heads-up: this photo is <b>"+pg.srcW+"×"+pg.srcH+"</b> — for sharper scans use the camera or a higher-resolution photo. The PDF will still be created at this full resolution.");
  }
  let importing=false;
  async function loadFiles(fileList){
    /* ROOT CAUSE of the old "only the first photo imports" bug: callers
       passed the input's LIVE FileList and then immediately reset
       input.value="" — on Android Chrome/WebView that empties the live
       list while this async loop is still decoding image 1, so every
       later file vanished. Callers snapshot Array.from(files) first
       and reset the input only after this import settles (v1.2.3 —
       the reset itself can revoke the picked Files on Android), and
       this function only ever sees a plain array.
       Import is strictly sequential: one image is decoded at a time
       (never all at once), the original File is kept as a Blob, and in
       low-memory mode the working copy is capped at 2560px — full
       resolution is re-decoded from the Blob, one page at a time, only
       during export. Pages are always APPENDED, never replaced, and a
       corrupted/unsupported file is skipped and reported by name instead
       of cancelling the batch. Progress is real (decoded/total) with
       elapsed time and a Cancel that stops between images. Thumbnails
       stay on the existing batched idle queue (lightweight, cached).
       v1.3.5 (audit #1 Issue 2): WINDOWED EARLY SNAPSHOTS — the
       snapshot for the NEXT file starts while the current file decodes,
       so file 52 is read seconds after selection, not minutes later
       after Android has withdrawn access to it. Failures are classified
       (not-readable / HEIC / corrupt / not-an-image), listed in full
       with reasons, and retryable. */
    const files=Array.from(fileList||[]);
    if(!files.length)return;
    if(importing){statusBox(s,"info","An import is already running — wait for it to finish, then add more photos.");return}
    const oldRetry=root.querySelector("[data-retry-import]");if(oldRetry)oldRetry.remove();
    const totalBytes=files.reduce((a,f)=>a+(f.size||0),0);
    const pre=await preflightSheet(workloadLimits("scanner-import",{count:files.length,totalBytes:totalBytes}),"Importing "+files.length+" photo(s)");
    if(pre==="cancel"){statusBox(s,"info","Import cancelled before it started — nothing was added.");return}
    const safeMode=pre==="safe";
    importing=true;
    const total=files.length,failed=[],failedFiles=[];let done=0,added=0,cancelled=false,notReadable=0;
    const prog=createProgress(s);
    prog.start({total:total,unit:"images",stage:"Importing "+total+" selected image"+(total===1?"":"s")+"…",cancellable:true});
    statusBox(s,"info","Importing <b>"+total+" selected image"+(total===1?"":"s")+"</b> — one at a time to keep memory low. New pages are added after your existing "+pages.length+" page(s); nothing is replaced.");
    /* One-ahead snapshot window: pendingSnap holds the snapshot (or its
       error) for files[pendingIdx], started while the previous file was
       decoding. */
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
        /* v1.2.1: snapshot this file's bytes into a memory-backed File
           BEFORE decoding. The page keeps the blob for draft saving
           and, in Low Memory Mode, a full-resolution re-decode at
           export time — both are LATER reads that Android can refuse
           on the original picker File (NotReadableError). Snapshotting
           inside this sequential loop keeps only one extra copy in
           flight at a time; if the snapshot read itself fails, the
           original file is used and the decode below reports the file
           by name exactly as before. */
        let src=f,snapNR=false;
        if(snap&&snap.ok)src=snap.file;
        else if(snap&&!snap.ok){snapNR=!!(snap.error&&snap.error.name==="NotReadableError")}
        else{try{src=await snapshotFile(f)}catch(e){snapNR=!!(e&&e.name==="NotReadableError")}}
        /* HEIC/HEIF check on the first bytes: name it instead of
           calling the photo corrupt. */
        try{
          const head=new Uint8Array(await src.slice(0,16).arrayBuffer());
          const kind=sniffKind(head);
          if(kind==="heic"||kind==="heif"){failed.push({name:f.name,reason:"HEIC/HEIF photo — this browser can't open it. Convert it to JPG first (your gallery app can usually do this when sharing)."});failedFiles.push(f);done++;prog.update(done,"Importing images…");continue}
        }catch(e){/* unreadable header: the decode below reports it */}
        const url=URL.createObjectURL(src);const img=new Image();
        try{await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src=url})}
        catch(e){URL.revokeObjectURL(url);failed.push({name:f.name,reason:snapNR?"your phone withdrew access before it could be read — pick it again, or choose it through the Files app instead of the gallery":classifyImportError(e)});failedFiles.push(f);if(snapNR)notReadable++;done++;prog.update(done,"Importing images…");continue}
        addImage(img,url,src,total>1);
        added++;
        const pg=pages[pages.length-1];
        if(pg&&(lowMemEffective()||safeMode)){
          const mx=Math.max(img.naturalWidth||0,img.naturalHeight||0);
          if(mx>2560){const sc=2560/mx;const cv=document.createElement("canvas");cv.width=Math.max(1,Math.round(img.naturalWidth*sc));cv.height=Math.max(1,Math.round(img.naturalHeight*sc));cv.getContext("2d").drawImage(img,0,0,cv.width,cv.height);pg.img=cv}
        }
        done++;prog.update(done,"Importing images — "+added+" added so far");
        if(done%10===0){renderPages();syncEditor()}
        await uiYield(); /* keep the progress bar + Cancel responsive between images */
      }
    }finally{
      importing=false;
      renderPages();syncEditor();
      if(pages.length)scheduleDraftSave();
      if(cancelled){prog.fail();statusBox(s,"info","Import cancelled — <b>"+added+" of "+total+"</b> image(s) were added before you stopped. The rest were not imported.")}
      else{
        prog.done();
        let msg="Added <b>"+added+" of "+total+"</b> selected image(s) — "+pages.length+" page(s) total now.";
        if(failed.length)msg+=" <b>"+failed.length+" skipped</b>: <details style=\"margin-top:6px\"><summary>See which files and why ("+failed.length+")</summary><ul style=\"margin:6px 0 0;padding-left:18px\">"+failed.map(x=>"<li>"+esc(x.name)+" — "+esc(x.reason)+"</li>").join("")+"</ul></details> The rest imported fine.";
        if(notReadable)msg+=" Your phone withdrew access to "+(notReadable===1?"one of the picked files":"some picked files")+" before it could be read — pick it again, or choose it through the Files app instead of the gallery.";
        if(total>1&&added===1)msg+=" If your gallery app only sent one photo, long-press a photo in the gallery to select several, or use <b>Choose from Files app</b> and tap Add photos again — new photos are always appended.";
        statusBox(s,failed.length?"info":"ok",msg);
        if(failedFiles.length){
          const rb=document.createElement("button");rb.className="btn small";rb.setAttribute("data-retry-import","");rb.textContent="Retry failed ("+failedFiles.length+")";
          rb.addEventListener("click",()=>{rb.remove();loadFiles(failedFiles)});
          s.insertAdjacentElement("afterend",rb);
        }
      }
    }
  }
  /* Snapshot the FileList into a plain array FIRST — but (v1.2.3,
     AUD-001 remainder) do NOT reset the input yet. Earlier handlers
     reset value="" immediately, before loadFiles' asynchronous loop
     had read a single file: the array copy fixed the emptied live
     FileList, but on Android the reset itself can revoke access to
     the picked Files before their per-file snapshot read runs
     (NotReadableError). The input is now reset only after the import
     settles — the same pattern wirePick adopted in v1.2.1 — which
     still preserves same-file reselection, because picking the same
     photos again after the reset fires change as usual. */
  function pickHandler(inp){return ()=>{
    const fs=Array.from(inp.files||[]);
    const reset=()=>{try{inp.value=""}catch(e){}};
    if(!fs.length){reset();return}
    let r;try{r=loadFiles(fs)}catch(e){reset();return}
    if(r&&typeof r.then==="function")r.then(reset,reset);else reset();
  }}
  fileInp.addEventListener("change",pickHandler(fileInp));
  const fmInp=root.querySelector("[data-filefm]");
  if(fmInp)fmInp.addEventListener("change",pickHandler(fmInp));
  const fmBtn=root.querySelector("[data-addfiles]");
  if(fmBtn&&fmInp)fmBtn.addEventListener("click",()=>fmInp.click());
  /* Drag & drop (desktop / file managers): dropped images go through
     the same sequential import; non-images are skipped and reported. */
  const scanPanel=root.querySelector(".scanpanel");
  if(scanPanel){
    scanPanel.addEventListener("dragover",e=>{e.preventDefault()});
    scanPanel.addEventListener("drop",e=>{e.preventDefault();const fs=Array.from((e.dataTransfer&&e.dataTransfer.files)||[]);if(fs.length)loadFiles(fs)});
  }
  const addBtn=root.querySelector("[data-addphotos]");if(addBtn)addBtn.addEventListener("click",()=>fileInp.click());
  const pickEl=root.querySelector("[data-addphotos-pick]");if(pickEl)pickEl.addEventListener("click",()=>fileInp.click());
  pickKeys(pickEl,()=>fileInp.click());
  if(withCamera){
    const video=root.querySelector("[data-video]"),wrap=root.querySelector("[data-camwrap]");
    /* Capture state: `capturing` blocks overlapping captures (a second tap
       is ignored, never queued into a second full-resolution job);
       `captureSeq` is bumped by Close camera so a capture whose still
       arrives after the camera closed is dropped as stale; `camCaps`
       caches the stream's track + ImageCapture + photo capabilities so
       they are queried once per stream, not once per page. */
    let capturing=false,captureSeq=0,camCaps=null;
    const captureBtn=root.querySelector("[data-capture]");
    function setCaptureBusy(on){if(!captureBtn)return;captureBtn.disabled=on;captureBtn.classList.toggle("busy",on);captureBtn.setAttribute("aria-busy",on?"true":"false");captureBtn.textContent=on?"Capturing…":"Capture page"}
    /* ---- Torch (flashlight) ----
       OFF by default on every new stream. Support is detected ONCE per
       stream from the video track's getCapabilities().torch and cached
       with the track in camCaps, so captures never re-query it. Toggling
       uses applyConstraints({advanced:[{torch}]}) on the EXISTING track
       — the stream is never restarted and the preview/capture
       constraints are untouched. `torchPending` serialises hardware
       calls so rapid taps cannot race; a failed call reverts the UI.
       The capture handler never touches the torch, so it stays on
       between consecutive pages. Pure getUserMedia APIs — works fully
       offline, no dependency. */
    let torchOn=false,torchSupported=false,torchPending=false,camOpen=false,camLockHeld=false;
    const torchBtn=root.querySelector("[data-torch]");
    function paintTorch(){
      if(!torchBtn)return;
      torchBtn.setAttribute("aria-pressed",torchOn?"true":"false");
      torchBtn.disabled=!torchSupported||torchPending||!camOpen;
      torchBtn.setAttribute("aria-label",!torchSupported?"Flashlight not available on this device or camera":(torchOn?"Flashlight is on. Turn flashlight off":"Flashlight is off. Turn flashlight on"));
      torchBtn.title=!torchSupported?"Flashlight is not available on this device or camera":(torchOn?"Flashlight on — tap to turn off":"Flashlight off — tap to turn on");
    }
    async function setTorch(on,announce){
      const track=stream&&stream.getVideoTracks()[0];
      if(!track||!torchSupported||torchPending)return false;
      if(torchOn===on){paintTorch();return true}
      torchPending=true;paintTorch(); /* button disabled while the hardware call is in flight */
      try{
        await track.applyConstraints({advanced:[{torch:on}]});
        torchOn=on;torchPending=false;paintTorch();
        if(announce)camStatus("ok",on?"Flashlight <b>on</b> — it stays on between captures until you turn it off, close the camera or leave the scanner.":"Flashlight off.");
        return true;
      }catch(e){
        torchPending=false;paintTorch(); /* revert: torchOn keeps its previous value */
        if(announce)camStatus("err","The flashlight could not be turned "+(on?"on":"off")+" on this device ("+esc(e.name||"error")+"). Nothing else changed — you can keep scanning without it.");
        return false;
      }
    }
    /* Ask the hardware for torch-off BEFORE stopping tracks (stopping a
       track also kills its torch, but asking first covers devices that
       lag on track.stop()). Used by Close camera and backgrounding. */
    async function stopCamera(){
      captureSeq++;camCaps=null;camOpen=false;
      if(camLockHeld){camLockHeld=false;WakeLock.release()}
      const track=stream&&stream.getVideoTracks()[0];
      if(track&&torchOn){try{await track.applyConstraints({advanced:[{torch:false}]})}catch(e){}}
      torchOn=false;torchPending=false;torchSupported=false;
      if(stream){try{stream.getTracks().forEach(t=>t.stop())}catch(e){}stream=null}
      try{video.srcObject=null}catch(e){}
      wrap.classList.add("hidden");if(bar)bar.classList.remove("hidden");
      paintTorch();
    }
    /* Synchronous variant for pagehide / leaving the tool, where an
       awaited call may never finish: fire the torch-off request, then
       stop the tracks immediately (which releases the camera + LED). */
    function shutdownCameraSync(){
      captureSeq++;camCaps=null;camOpen=false;
      if(camLockHeld){camLockHeld=false;WakeLock.release()}
      const track=stream&&stream.getVideoTracks()[0];
      if(track&&torchOn){try{track.applyConstraints({advanced:[{torch:false}]})}catch(e){}}
      torchOn=false;torchPending=false;torchSupported=false;
      if(stream){try{stream.getTracks().forEach(t=>t.stop())}catch(e){}stream=null}
      try{video.srcObject=null}catch(e){}
      wrap.classList.add("hidden");if(bar)bar.classList.remove("hidden");
      paintTorch();
    }
    function onVisChange(){if(document.hidden&&camOpen)stopCamera()}
    function onPageHide(){if(camOpen)shutdownCameraSync()}
    document.addEventListener("visibilitychange",onVisChange);
    window.addEventListener("pagehide",onPageHide);
    onToolCleanup(()=>{document.removeEventListener("visibilitychange",onVisChange);window.removeEventListener("pagehide",onPageHide);if(camOpen)shutdownCameraSync()});
    if(torchBtn)torchBtn.addEventListener("click",()=>{if(torchPending||!torchSupported||!camOpen)return;setTorch(!torchOn,true)});
    paintTorch();
    root.querySelector("[data-cam]").addEventListener("click",async()=>{
      /* The live preview is ALWAYS requested small (720p), whatever the
         scan quality: preview pixels are thrown away, so keeping them
         small is what saves RAM on a 2 GB phone. The selected quality is
         applied to still captures (ImageCapture / capture-time raise),
         never to the preview stream. */
      if(stream)await stopCamera(); /* reopening = a fresh stream: old tracks (and any lit torch) are released first */
      try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}},audio:false});
        try{const track=stream.getVideoTracks()[0];const caps=track&&track.getCapabilities?track.getCapabilities():{};
          const adv={};if(caps.focusMode&&caps.focusMode.includes("continuous"))adv.focusMode="continuous";
          if(caps.width&&caps.width.max)adv.width=Math.min(1280,caps.width.max);if(caps.height&&caps.height.max)adv.height=Math.min(720,caps.height.max);
          if(Object.keys(adv).length)await track.applyConstraints({advanced:[adv]})}catch(e){/* best effort — ideal constraints already requested */}
        camCaps=null; /* new stream — cached track/capabilities no longer apply */
        /* Torch detection, once for this stream: getCapabilities().torch
           === true is the only reliable support signal. The result is
           cached with the track in camCaps (the capture path reuses that
           same cache entry). The torch always starts OFF. */
        torchOn=false;torchPending=false;torchSupported=false;
        try{const vtrack=stream.getVideoTracks()[0];const vcaps=vtrack&&vtrack.getCapabilities?vtrack.getCapabilities():{};torchSupported=vcaps.torch===true;if(vtrack)camCaps={track:vtrack,torch:torchSupported}}catch(e){torchSupported=false}
        camOpen=true;if(!camLockHeld){camLockHeld=true;WakeLock.acquire()}paintTorch();
        video.srcObject=stream;await video.play();wrap.classList.remove("hidden");
        if(bar)bar.classList.add("hidden"); /* keep the preview and Capture/Close controls fully visible while framing */
        wrap.scrollIntoView({block:"start"});
        camStatus("info","Camera open — preview at "+(video.videoWidth||"?")+"×"+(video.videoHeight||"?")+", capturing at <b>"+(SCAN_QUALITY[scanQ]?SCAN_QUALITY[scanQ].label:scanQ)+"</b>. Hold the page flat in good light; the actual size of each page is shown after you capture it."+(torchSupported?" The <b>flashlight</b> is available on this camera — tap the flashlight button at the top-right of the preview to light the page.":" <b>Flashlight is not available</b> on this device or camera, so its button stays disabled."))}
      catch(e){camOpen=false;paintTorch();camStatus("err","Camera could not be opened here ("+esc(e.name||"error")+"). Use “Add photos” and tap your camera app from the picker.")}
    });
    root.querySelector("[data-camstop]").addEventListener("click",()=>{stopCamera()});
    captureBtn.addEventListener("click",async()=>{
      if(capturing)return; /* one capture at a time — never queue a second */
      capturing=true;setCaptureBusy(true);
      const seq=++captureSeq,n=pages.length+1;
      /* Instant feedback before any async work: flash the preview frame and
         switch the button to its busy state on this very tap. */
      video.style.transition="none";video.style.filter="brightness(2.4)";setTimeout(()=>{video.style.transition="filter .35s ease";video.style.filter=""},70);
      try{
      /* Prefer ImageCapture.takePhoto(): a full-sensor still, usually much higher
         resolution than a video frame. Fall back to the native video frame.
         The still is kept as a Blob (JPEG 0.95 at most) — never a data-URL re-encode. */
      let blob=null,captureNote="";
      try{
        const track=stream&&stream.getVideoTracks()[0];
        if(track&&typeof ImageCapture!=="undefined"){
          /* Always the full-sensor still path, sized to the selected scan
             quality — never a (usually much smaller) video frame when a
             still is possible. Track, ImageCapture and photo capabilities
             come from the per-stream cache (see camCaps above). */
          if(!camCaps||camCaps.track!==track)camCaps={track:track,ic:new ImageCapture(track),pc:undefined};
          const ic=camCaps.ic;let shot=null;
          try{
            if(camCaps.pc===undefined){try{camCaps.pc=await ic.getPhotoCapabilities()}catch(e){camCaps.pc=null}}
            const pc=camCaps.pc,ps={};
            const tq=SCAN_QUALITY[scanQ]||SCAN_QUALITY.balanced;
            if(pc&&pc.imageWidth&&pc.imageWidth.max){const mw=pc.imageWidth.max,mh=(pc.imageHeight&&pc.imageHeight.max)?pc.imageHeight.max:0;
              /* Fit the sensor's largest still inside the selected quality's
                 box (720p / 1080p / 4K), keeping the sensor's aspect ratio.
                 A sensor that cannot reach the box simply gives its best. */
              let sc=1;if(mw>tq.w)sc=Math.min(sc,tq.w/mw);if(mh&&mh>tq.h)sc=Math.min(sc,tq.h/mh);
              ps.imageWidth=Math.max(1,Math.round(mw*sc));if(mh)ps.imageHeight=Math.max(1,Math.round(mh*sc))}
            shot=await ic.takePhoto(Object.keys(ps).length?ps:undefined);
          }catch(e2){shot=await ic.takePhoto()}
          if(shot&&shot.size>0){blob=shot;captureNote="full-resolution photo"}
        }
      }catch(e){blob=null}
      if(!blob){
        /* No still-capture API in this browser: briefly raise the stream to
           the selected quality, grab one frame, then drop back to the small
           preview size so framing stays light on memory. */
        const tq=SCAN_QUALITY[scanQ]||SCAN_QUALITY.balanced;
        const trk=stream&&stream.getVideoTracks()[0];let raised=false;
        if(trk&&(video.videoWidth<tq.w||video.videoHeight<tq.h)){
          try{await trk.applyConstraints({width:{ideal:tq.w},height:{ideal:tq.h}});raised=true;await new Promise(r=>setTimeout(r,400))}catch(e){}
        }
        const cv=document.createElement("canvas");cv.width=video.videoWidth;cv.height=video.videoHeight;
        if(!cv.width||!cv.height){camStatus("err","Camera is not ready yet — wait a moment and tap Capture again.");if(raised)try{await trk.applyConstraints({width:{ideal:1280},height:{ideal:720}})}catch(e){}return}
        cv.getContext("2d").drawImage(video,0,0);
        blob=await new Promise(r=>cv.toBlob(r,"image/jpeg",0.95));
        captureNote="camera frame";
        if(raised){try{await trk.applyConstraints({width:{ideal:1280},height:{ideal:720}})}catch(e){}}
      }
      if(seq!==captureSeq)return; /* camera was closed mid-capture — this result is stale, drop it */
      if(!blob){camStatus("err","Capture failed — please try again.");return}
      const url=URL.createObjectURL(blob);
      const img=new Image();img.onload=()=>{if(seq!==captureSeq){URL.revokeObjectURL(url);return}addImage(img,url,blob);camStatus("ok","Page "+n+" captured at <b>"+img.naturalWidth+"×"+img.naturalHeight+"</b> ("+captureNote+"). Capture more pages or create the PDF.")};img.onerror=()=>{URL.revokeObjectURL(url);camStatus("err","That capture could not be read — please try again.")};img.src=url;
      }finally{capturing=false;setCaptureBusy(false)}
    });
  }
  /* ---- performance: per-page processing caches ----
     Preview work ALWAYS runs on a downscaled bitmap (PREVIEW_MAX px long edge);
     full resolution is touched only once per page during PDF export.
     A page's processed preview/thumbnail is cached under a key built from
     everything that affects its pixels (rotation, filter, sliders, crop,
     corners), so unchanged pages are never re-processed. */
  const PREVIEW_MAX=lowMemEffective()?512:(lowEndDevice()?640:900), THUMB_MAX=168;
  function pageKey(p){return [p.rot,p.filter,p.bright,p.contrast,p.sat,p.sharp,p.crop.t,p.crop.b,p.crop.l,p.crop.r,p.corners?JSON.stringify(p.corners):""].join("|")}
  /* Downscaled base bitmaps are cached per page+rotation+size, so slider drags
     never re-decode/re-scale the source photo. Only preview-sized bases
     (<=1000px) are cached; full-resolution export bases are used once and
     released, so export memory stays flat. */
  function baseCanvasCached(p,maxDim){
    if(maxDim>0&&maxDim<=1000){
      if(!p._bases)p._bases={};
      const key=p.rot+"|"+maxDim;
      if(p._bases[key])return p._bases[key];
      const cv=scanBaseCanvas(p.img,p.rot,maxDim);
      p._bases[key]=cv;
      return cv;
    }
    return scanBaseCanvas(p.img,p.rot,maxDim);
  }
  function processPage(p,maxDim){
    const base=baseCanvasCached(p,maxDim);
    if(p.corners){
      /* Single readback for warp + filter: the old chain read the base,
         built an intermediate canvas, then read THAT back again for the
         filter — two full-frame readbacks per page. warpImageData's
         result feeds applyFilterImageData directly (identical pixels,
         it copies before mutating). Warp failure keeps the old fallback:
         filter the unwarped base, no crop. */
      const warped=warpImageData(readPixels(base),p.corners);
      if(warped)return canvasFromPixels(applyFilterImageData(warped,settingsOf(p)));
      return applyScanFilter(base,settingsOf(p));
    }
    return cropCanvas(applyScanFilter(base,settingsOf(p)),p.crop);
  }
  function processCached(p,maxDim,editPlain){
    if(!p._cache)p._cache={};
    const ck=maxDim+(editPlain?":e":":n");
    const key=pageKey(p)+(editPlain?":edit":"");
    const hit=p._cache[ck];
    if(hit&&hit.key===key)return hit.cv;
    const cv=editPlain?applyScanFilter(baseCanvasCached(p,maxDim),settingsOf(p)):processPage(p,maxDim);
    p._cache[ck]={key,cv};
    return cv;
  }
  function cachePeek(p,maxDim,editPlain){
    if(!p._cache)return null;
    const hit=p._cache[maxDim+(editPlain?":e":":n")];
    return hit&&hit.key===pageKey(p)+(editPlain?":edit":"")?hit.cv:null;
  }
  function thumbURL(p){
    const key=pageKey(p);
    if(p._thumb&&p._thumb.key===key)return p._thumb.url;
    const url=processCached(p,THUMB_MAX).toDataURL("image/jpeg",0.7);
    p._thumb={key,url};
    return url;
  }
  function thumbSrc(p){
    /* The cached thumbnail URL, or "" while the batched idle queue generates
       it — list renders never block the main thread on thumbnail processing,
       and a page whose settings have not changed is never regenerated
       (the cache is keyed by pageKey: rotation, filter, sliders, crop,
       corners). */
    if(p._thumb&&p._thumb.key===pageKey(p))return p._thumb.url;
    queueThumbRefresh();
    return "";
  }
  let thumbOrder=null; /* page refs in current DOM order; null = DOM needs rebuild */
  function refreshThumb(i){
    if(!pages[i])return;
    const url=thumbURL(pages[i]);
    [root.querySelectorAll("[data-strip] .sthumb")[i],root.querySelectorAll("[data-pagelist] .prow")[i]].forEach(node=>{
      if(!node)return;const img=node.querySelector("img");
      if(img&&img.getAttribute("src")!==url)img.src=url;
    });
  }
  let thumbBatchTimer=null;
  function queueThumbRefresh(){
    /* Batched + idle: refresh stale thumbnails 2 per frame so apply-to-all
       and slider drags never block the UI re-rendering every thumbnail. */
    if(thumbBatchTimer)return;
    const run=()=>{
      thumbBatchTimer=null;
      let done=0;
      for(let i=0;i<pages.length&&done<2;i++){
        const p=pages[i];
        if(!p._thumb||p._thumb.key!==pageKey(p)){refreshThumb(i);done++}
      }
      if(pages.some(p=>!p._thumb||p._thumb.key!==pageKey(p)))thumbBatchTimer=requestAnimationFrame(run);
    };
    thumbBatchTimer=requestAnimationFrame(run);
  }
  function updateSteps(){
    const pc=root.querySelector("[data-pagecount]");if(pc)pc.textContent=pages.length?pages.length+(pages.length===1?" page":" pages"):"No pages yet";
    /* Create PDF affordance (v1.3.5 UI round 2): disabled until a page
       exists, so the primary button never promises readiness it doesn't
       have. updateSteps runs on every page change; the exporting flag
       keeps it disabled mid-export even if pages change underneath. */
    const go=root.querySelector("[data-go]");if(go)go.disabled=exporting||!pages.length;
    const st=root.querySelector("[data-steps]");if(!st)return;
    const has=pages.length>0;
    st.querySelector('[data-step="1"]').classList.toggle("on",!has);
    st.querySelector('[data-step="2"]').classList.toggle("on",has);
    st.querySelector('[data-step="3"]').classList.toggle("on",false);
  }
  function renderPages(){
    const box=root.querySelector("[data-pages]");
    const strip=root.querySelector("[data-strip]");
    if(!pages.length){box.innerHTML='<p class="empty-note">No pages yet — add a page above to start.</p>';root.querySelector("[data-editor]").classList.add("hidden");thumbOrder=null;listOrder=null;updateSteps();return}
    box.innerHTML="";
    root.querySelector("[data-editor]").classList.remove("hidden");
    updateSteps();
    const sameOrder=thumbOrder&&thumbOrder.length===pages.length&&thumbOrder.every((p,i)=>p===pages[i])&&strip.querySelector(".sthumb");
    if(sameOrder){
      /* Structure unchanged: only the selection outline moves. */
      strip.querySelectorAll(".sthumb").forEach((n,i)=>n.classList.toggle("selected",i===sel));
    }else{
      strip.innerHTML=pages.map((p,i)=>{const tu=thumbSrc(p);return '<button type="button" class="sthumb'+(i===sel?" selected":"")+'" data-spick="'+i+'" aria-label="Edit page '+(i+1)+'"><img '+(tu?'src="'+tu+'" ':'')+'alt=""><span class="pageno">'+(i+1)+'</span></button>'}).join("");
      thumbOrder=pages.slice();
      strip.querySelectorAll("[data-spick]").forEach(b=>b.addEventListener("click",()=>{sel=+b.dataset.spick;renderPages();syncEditor()}));
    }
    /* Keep the selected thumbnail in view inside the strip — the page itself never scrolls. */
    const selEl=strip.querySelectorAll(".sthumb")[sel];
    if(selEl)strip.scrollLeft=Math.max(0,selEl.offsetLeft-(strip.clientWidth-selEl.offsetWidth)/2);
    const pvB=root.querySelector("[data-prevpage]"),nxB=root.querySelector("[data-nextpage]");
    if(pvB)pvB.disabled=sel<=0;if(nxB)nxB.disabled=sel>=pages.length-1;
    renderPageList();
    if(sameOrder)return;
  }
  let listOrder=null; /* page refs in current Pages-list order; null = list needs rebuild */
  function renderPageList(){
    const list=root.querySelector("[data-pagelist]");if(!list)return;
    const sameOrder=listOrder&&listOrder.length===pages.length&&listOrder.every((p,i)=>p===pages[i])&&list.querySelector(".prow");
    if(sameOrder){list.querySelectorAll(".prow").forEach((n,i)=>n.classList.toggle("selected",i===sel));return}
    list.innerHTML=pages.map((p,i)=>{const tu=thumbSrc(p);return '<div class="prow'+(i===sel?" selected":"")+'" data-prow="'+i+'"><img '+(tu?'src="'+tu+'" ':'')+'alt=""><span class="pn">Page '+(i+1)+' of '+pages.length+'</span>'
        +'<button class="iconbtn" data-mv="-1" data-i="'+i+'" aria-label="Move page earlier" '+(i===0?"disabled":"")+'>‹</button>'
        +'<button class="iconbtn" data-mv="1" data-i="'+i+'" aria-label="Move page later" '+(i===pages.length-1?"disabled":"")+'>›</button>'
        +'<button class="iconbtn" data-rot="'+i+'" aria-label="Rotate page"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M21 12a9 9 0 1 1-2.6-6.3M21 4v5h-5"/></svg></button>'
        +'<button class="iconbtn" data-del="'+i+'" aria-label="Delete page"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>'}).join("");
    listOrder=pages.slice();
    list.querySelectorAll("[data-prow]").forEach(r=>r.addEventListener("click",e=>{if(e.target.closest("button"))return;sel=+r.dataset.prow;renderPages();syncEditor()}));
    list.querySelectorAll("[data-mv]").forEach(b=>b.addEventListener("click",()=>{const i=+b.dataset.i,j=i+ +b.dataset.mv;[pages[i],pages[j]]=[pages[j],pages[i]];sel=j;renderPages();syncEditor();scheduleDraftSave()}));
    list.querySelectorAll("[data-rot]").forEach(b=>b.addEventListener("click",()=>rotatePage(+b.dataset.rot,1)));
    list.querySelectorAll("[data-del]").forEach(b=>b.addEventListener("click",()=>{const removed=pages.splice(+b.dataset.del,1)[0];if(removed){if(removed.url)URL.revokeObjectURL(removed.url);releasePageCaches(removed)}sel=Math.max(0,Math.min(sel,pages.length-1));renderPages();syncEditor();scheduleDraftSave()}));
  }
  /* Rotate page i by one quarter turn (dir +1 = right/clockwise, -1 = left).
     Crop margins are fractions of the rotated frame, so they are remapped to
     keep the same region cropped; corners are reset and re-detected, matching
     the long-standing Pages-tab rotate behaviour. Preview, thumbnail, filter
     chips and the exported PDF all key off p.rot, so they follow at once. */
  function releasePageCaches(p){
    if(p._bases)Object.values(p._bases).forEach(releaseCanvas);
    if(p._cache)Object.values(p._cache).forEach(h=>releaseCanvas(h&&h.cv));
    p._bases=null;p._cache=null;p._thumb=null;
  }
  function rotatePage(i,dir){
    const p=pages[i];if(!p)return;
    p.rot=((p.rot+dir*90)%360+360)%360;
    const c=p.crop;
    p.crop=dir>0?{t:c.l,b:c.r,l:c.b,r:c.t}:{t:c.r,b:c.l,l:c.t,r:c.b};
    p.corners=null;
    refreshThumb(i);renderPages();
    if(i===sel)syncEditor();
    scheduleDraftSave();
    statusBox(root.querySelector("[data-applystatus]"),"info","Page "+(i+1)+" rotated "+(dir>0?"right":"left")+" — now at "+p.rot+"°. Corners reset to the full page and are being re-detected.");
    const reqRot=p.rot;
    detectCornersAsync(p.img,reqRot).then(det=>{
      if(!det||pages.indexOf(p)<0||p.rot!==reqRot||p.corners)return;
      p.corners=det;refreshThumb(i);if(pages[sel]===p)renderPreview();
    });
  }
  /* Corner detection off the main thread: the 320px downscale + pixel copy
     stays here (one cheap drawImage + getImageData), while the Otsu/mask
     scan runs in the preview worker, so adding a page never janks the UI.
     Any failure — no Worker support, a blocked blob worker, a 3 s timeout —
     falls back to the identical main-thread algorithm, so the detected
     corners are the same whichever path runs. */
  function detectCornersAsync(img,rot){
    const base=scanBaseCanvas(img,rot,320);const w=base.width,h=base.height;
    if(w<24||h<24)return Promise.resolve(null);
    if(wkState==="dead")return Promise.resolve(detectCorners(img,rot));
    wkInit();
    if(!wk)return Promise.resolve(detectCorners(img,rot));
    return new Promise(resolve=>{
      const id=++wkMsgId;
      let settled=false;
      const finish=(corners,failed)=>{if(settled)return;settled=true;clearTimeout(timer);delete cornerPending[id];resolve(failed?detectCorners(img,rot):corners)};
      const timer=setTimeout(()=>finish(null,true),3000);
      cornerPending[id]=finish;
      try{
        /* getImageData already returns a fresh buffer, so it is posted
           and transferred directly — the old code cloned the whole frame
           into a second ImageData first (a wasted full-frame copy on the
           main thread). On any worker failure, finish() re-derives the
           corners from the image, so the transferred buffer is never
           needed again here. */
        const srcData=readPixels(base);
        releaseCanvas(base);
        wkArmIdle();
        wk.postMessage({id:id,kind:"corners",data:srcData},[srcData.data.buffer]);
      }catch(e){finish(null,true)}
    });
  }
  /* ---- worker-accelerated preview path (with main-thread fallback) ----
     Every preview request gets a sequence number; a worker result whose
     sequence is no longer current is discarded, so rapid slider/filter
     changes can never be overwritten by a stale, slower job. */
  let wk=null,wkState="idle",wkSeq=0,wkMsgId=0,wkTimer=null,wkIdleTimer=null;const wkPending={};const cornerPending={};
  /* The preview worker exists only while it is useful: after 25 s without a
     preview request it is terminated and its memory returned; the next
     request transparently starts a fresh one. */
  function wkArmIdle(){
    if(wkIdleTimer)clearTimeout(wkIdleTimer);
    wkIdleTimer=setTimeout(()=>{
      wkIdleTimer=null;
      if(wk&&wkState==="on"&&!Object.keys(wkPending).length&&!Object.keys(cornerPending).length){unregisterWorker(wk);try{wk.terminate()}catch(e){}wk=null;wkState="idle";root.dataset.worker="idle"}
    },25000);
  }
  function wkKill(){
    if(wk)unregisterWorker(wk);
    try{wk&&wk.terminate()}catch(e){}
    wk=null;wkState="dead";root.dataset.worker="off";
    Object.keys(wkPending).forEach(k=>delete wkPending[k]);
    /* Pending corner detections fail over to the main-thread algorithm. */
    Object.keys(cornerPending).forEach(k=>{const cp=cornerPending[k];delete cornerPending[k];try{cp(null,true)}catch(e){}});
  }
  function wkInit(){
    if(wk||wkState==="dead"||wkState==="starting"||wkState==="on")return;
    try{
      if(typeof Worker==="undefined")throw new Error("Worker unavailable");
      wk=new Worker(URL.createObjectURL(new Blob([scanWorkerSource()],{type:"text/javascript"})));
      registerWorker(wk);
      wkState="starting";root.dataset.worker="starting";
      wk.onmessage=e=>{
        const m=e.data;
        if(wkState==="starting"){wkState="on";root.dataset.worker="on";if(wkTimer){clearTimeout(wkTimer);wkTimer=null}}
        if(m.kind==="corners"){const cp=cornerPending[m.id];if(cp){delete cornerPending[m.id];cp(m.corners||null,false)}return}
        const pend=wkPending[m.id];if(!pend)return;delete wkPending[m.id];
        if(!m.ok){pend.fail();return}
        if(pend.seq!==wkSeq)return; /* stale job — a newer request owns the preview */
        pend.done(m.data);
      };
      wk.onerror=()=>{wkKill();renderPreview()};
      /* If the worker never answers its first job (blocked blob worker, etc.),
         give up on it and render on the main thread instead of waiting. */
      wkTimer=setTimeout(()=>{if(wkState==="starting"){wkKill();renderPreview()}},4000);
    }catch(e){wkState="dead";root.dataset.worker="off"}
  }
  /* Preview base via createImageBitmap resize where supported (hardware
     decoded + scaled in one step); the bitmap is closed right after use.
     Falls back to the plain canvas downscale, and caches either way. */
  async function getPreviewBase(p){
    if(!p._bases)p._bases={};
    const key=p.rot+"|"+PREVIEW_MAX;
    if(p._bases[key])return p._bases[key];
    let cv=null;
    if(typeof createImageBitmap==="function"){
      try{
        const iw=p.img.naturalWidth||p.img.width,ih=p.img.naturalHeight||p.img.height;
        const sc=Math.min(1,PREVIEW_MAX/Math.max(iw,ih));
        const bmp=await createImageBitmap(p.img,{resizeWidth:Math.max(1,Math.round(iw*sc)),resizeHeight:Math.max(1,Math.round(ih*sc)),resizeQuality:"high"});
        cv=scanBaseCanvas(bmp,p.rot,PREVIEW_MAX);
        if(bmp.close)bmp.close();
      }catch(e){cv=null}
    }
    if(!cv)cv=scanBaseCanvas(p.img,p.rot,PREVIEW_MAX);
    p._bases[key]=cv;
    return cv;
  }
  function drawPreview(cv){
    const pv=root.querySelector("[data-preview]");pv.width=cv.width;pv.height=cv.height;
    pv.getContext("2d").drawImage(cv,0,0);
  }
  async function requestWorkerPreview(p,plain){
    wkArmIdle();
    const seq=++wkSeq;
    const ck=PREVIEW_MAX+(plain?":e":":n"),key=pageKey(p)+(plain?":edit":"");
    try{
      const base=await getPreviewBase(p);
      if(seq!==wkSeq||pages[sel]!==p||!wk)return;
      /* Same direct-transfer as corner detection: no redundant
         full-frame clone before posting to the worker. The cached base
         canvas itself is untouched (readPixels only reads it), so the
         main-thread fallback can still re-read it if the worker fails. */
      const srcData=readPixels(base);
      const id=++wkMsgId;
      wkPending[id]={
        seq:seq,
        done:function(resData){
          let cv=document.createElement("canvas");cv.width=resData.width;cv.height=resData.height;
          cv.getContext("2d").putImageData(resData,0,0);
          if(!plain&&!p.corners)cv=cropCanvas(cv,p.crop); /* warp ran in the worker; crop is a cheap drawImage here */
          if(!p._cache)p._cache={};
          p._cache[ck]={key:key,cv:cv};
          if(pages[sel]===p)drawPreview(cv);
        },
        fail:function(){
          if(seq===wkSeq&&pages[sel]===p)drawPreview(processCached(p,PREVIEW_MAX,plain));
        }
      };
      wk.postMessage({id:id,data:srcData,corners:(!plain&&p.corners)?p.corners:null,settings:settingsOf(p)},[srcData.data.buffer]);
    }catch(e){
      if(seq===wkSeq&&pages[sel]===p)drawPreview(processCached(p,PREVIEW_MAX,plain));
    }
  }
  function renderPreview(){
    const p=pages[sel];if(!p)return;
    const plain=!!editMode;
    root.querySelector("[data-pvlabel]").textContent="Preview — page "+(sel+1)+" of "+pages.length+" · "+(SCAN_FILTERMAP[p.filter]?SCAN_FILTERMAP[p.filter].name:p.filter)
      +(p.srcW?" · source "+p.srcW+"×"+p.srcH:"")
      +(p.corners&&!editMode?" · corners straightened":"")+(editMode==="corners"?" · drag the corners":editMode==="crop"?" · drag to crop":"")
      +" · PDF uses full resolution";
    const hit=cachePeek(p,PREVIEW_MAX,plain);
    if(hit){drawPreview(hit);updateCropOverlay();updateQuadOverlay();return}
    wkInit();
    if(wk){requestWorkerPreview(p,plain);updateCropOverlay();updateQuadOverlay();return}
    drawPreview(processCached(p,PREVIEW_MAX,plain));
    updateCropOverlay();updateQuadOverlay();
  }
  function syncCropInputs(){
    const p=pages[sel];if(!p)return;
    const rnd=v=>Math.round(v*10)/10;
    root.querySelector("[data-ct]").value=rnd(p.crop.t);root.querySelector("[data-cb]").value=rnd(p.crop.b);
    root.querySelector("[data-cl]").value=rnd(p.crop.l);root.querySelector("[data-cr]").value=rnd(p.crop.r);
  }
  function updateCropOverlay(){
    const layer=root.querySelector("[data-croplayer]");const p=pages[sel];
    layer.classList.toggle("hidden",!(editMode==="crop"&&p));
    if(!p)return;
    const l=p.crop.l,t=p.crop.t,r=100-p.crop.r,b=100-p.crop.b;
    const rect=root.querySelector("[data-croprect]");
    rect.style.left=l+"%";rect.style.top=t+"%";rect.style.width=(r-l)+"%";rect.style.height=(b-t)+"%";
    const pos={nw:[l,t],n:[(l+r)/2,t],ne:[r,t],e:[r,(t+b)/2],se:[r,b],s:[(l+r)/2,b],sw:[l,b],w:[l,(t+b)/2]};
    layer.querySelectorAll("[data-handle]").forEach(hd=>{const pt=pos[hd.dataset.handle];if(pt){hd.style.left=pt[0]+"%";hd.style.top=pt[1]+"%"}});
  }
  function updateQuadOverlay(){
    const svg=root.querySelector("[data-quadsvg]"),layer=root.querySelector("[data-cornerlayer]");
    const p=pages[sel];const show=editMode==="corners"&&p&&p.corners;
    svg.classList.toggle("hidden",!show);layer.classList.toggle("hidden",!show);
    if(!show)return;
    const pts=p.corners.map(c=>(c.x*100).toFixed(2)+","+(c.y*100).toFixed(2)).join(" ");
    svg.querySelector("[data-quadpoly]").setAttribute("points",pts);
    svg.querySelector("[data-quadshade]").setAttribute("d","M0 0H100V100H0Z M"+p.corners.map(c=>(c.x*100).toFixed(2)+" "+(c.y*100).toFixed(2)).join("L")+"Z");
    layer.querySelectorAll("[data-corner]").forEach(hd=>{const c=p.corners[+hd.dataset.corner];hd.style.left=(c.x*100)+"%";hd.style.top=(c.y*100)+"%"});
  }
  function setTab(name){
    root.querySelectorAll("[data-tab]").forEach(t=>{const on=t.dataset.tab===name;t.setAttribute("aria-selected",on?"true":"false");t.tabIndex=on?0:-1});
    root.querySelectorAll("[data-panel]").forEach(pn=>pn.classList.toggle("hidden",pn.dataset.panel!==name));
  }
  function setEditMode(m){
    editMode=m;
    const cb=root.querySelector("[data-cropmode]");cb.textContent=m==="crop"?"Done cropping":"Crop visually";cb.setAttribute("aria-pressed",m==="crop"?"true":"false");
    const qb=root.querySelector("[data-cornermode]");qb.textContent=m==="corners"?"Done with corners":"Adjust corners";qb.setAttribute("aria-pressed",m==="corners"?"true":"false");
    /* While cropping, the actions live in a bar directly under the preview,
       so Done is always on screen — no scrolling away from the handles. */
    const bar=root.querySelector("[data-editbar]");
    if(m==="crop")bar.innerHTML='<button type="button" class="btn primary" data-eb="done">Done cropping</button><button type="button" class="btn" data-eb="reset">Reset crop</button><button type="button" class="btn" data-eb="apply">Apply crop to all</button>';
    else if(m==="corners")bar.innerHTML='<button type="button" class="btn primary" data-eb="done">Done with corners</button><button type="button" class="btn" data-eb="detect">Auto-detect</button><button type="button" class="btn" data-eb="full">Full page</button>';
    else bar.innerHTML="";
    bar.classList.toggle("hidden",!m);
    if(m){
      setTab("crop");
      bar.querySelectorAll("[data-eb]").forEach(b=>b.addEventListener("click",()=>{
        const act=b.dataset.eb;
        if(act==="done")setEditMode(null);
        else if(act==="reset")root.querySelector("[data-cropreset]").click();
        else if(act==="apply")root.querySelector("[data-applycrop]").click();
        else if(act==="detect")root.querySelector("[data-detect]").click();
        else if(act==="full")root.querySelector("[data-fullpage]").click();
      }));
    }
    if(m==="corners"&&pages[sel]&&!pages[sel].corners)pages[sel].corners=frameCorners();
    renderPreview();
  }
  function stageFraction(ev){
    const r=root.querySelector("[data-cropstage]").getBoundingClientRect();
    if(!r.width||!r.height)return null;
    return{x:Math.min(1,Math.max(0,(ev.clientX-r.left)/r.width)),y:Math.min(1,Math.max(0,(ev.clientY-r.top)/r.height))};
  }
  function startCropDrag(ev,h){
    ev.preventDefault();const p=pages[sel];if(!p)return;
    const handle=ev.currentTarget;try{handle.setPointerCapture(ev.pointerId)}catch(e){}
    const move=e=>{
      const f=stageFraction(e);if(!f)return;const c=p.crop,MIN=10;
      if(h.includes("w"))c.l=Math.min(45,Math.max(0,Math.min(f.x*100,100-c.r-MIN)));
      if(h.includes("e"))c.r=Math.min(45,Math.max(0,Math.min((1-f.x)*100,100-c.l-MIN)));
      if(h.includes("n"))c.t=Math.min(45,Math.max(0,Math.min(f.y*100,100-c.b-MIN)));
      if(h.includes("s"))c.b=Math.min(45,Math.max(0,Math.min((1-f.y)*100,100-c.t-MIN)));
      updateCropOverlay();syncCropInputs();
    };
    const up=()=>{handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",up);handle.removeEventListener("pointercancel",up);refreshThumb(sel);renderPreview();scheduleDraftSave()};
    handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",up);handle.addEventListener("pointercancel",up);
  }
  function startCornerDrag(ev,idx){
    ev.preventDefault();const p=pages[sel];if(!p||!p.corners)return;
    const handle=ev.currentTarget;try{handle.setPointerCapture(ev.pointerId)}catch(e){}
    const move=e=>{
      const f=stageFraction(e);if(!f)return;
      p.corners[idx]={x:Math.round(f.x*1000)/1000,y:Math.round(f.y*1000)/1000};
      updateQuadOverlay();
    };
    const up=()=>{handle.removeEventListener("pointermove",move);handle.removeEventListener("pointerup",up);handle.removeEventListener("pointercancel",up);refreshThumb(sel);renderPreview();scheduleDraftSave()};
    handle.addEventListener("pointermove",move);handle.addEventListener("pointerup",up);handle.addEventListener("pointercancel",up);
  }
  function buildHandles(){
    const cropLayer=root.querySelector("[data-croplayer]");
    const HN={nw:"top left corner",n:"top edge",ne:"top right corner",e:"right edge",se:"bottom right corner",s:"bottom edge",sw:"bottom left corner",w:"left edge"};
    ["nw","n","ne","e","se","s","sw","w"].forEach(h=>{
      const b=document.createElement("button");b.type="button";b.className="chandle"+(h.length===1?" edge":"");
      b.dataset.handle=h;b.setAttribute("aria-label","Crop handle ("+HN[h]+") — arrow keys nudge it, Shift makes bigger steps");
      b.addEventListener("pointerdown",ev=>startCropDrag(ev,h));
      /* Keyboard nudging mirrors the pointer clamps in startCropDrag, so
         the crop is fully adjustable without a touchscreen or mouse. */
      b.addEventListener("keydown",ev=>{
        const p=pages[sel];if(!p)return;const c=p.crop,MIN=10,st=ev.shiftKey?5:1;let used=true;
        const grow=(k,other)=>{c[k]=Math.max(0,Math.min(45,Math.min(c[k]+st,100-c[other]-MIN)))};
        if(ev.key==="ArrowLeft"){if(h.includes("w"))c.l=Math.max(0,c.l-st);else if(h.includes("e"))grow("r","l");else used=false}
        else if(ev.key==="ArrowRight"){if(h.includes("w"))grow("l","r");else if(h.includes("e"))c.r=Math.max(0,c.r-st);else used=false}
        else if(ev.key==="ArrowUp"){if(h.includes("n"))c.t=Math.max(0,c.t-st);else if(h.includes("s"))grow("b","t");else used=false}
        else if(ev.key==="ArrowDown"){if(h.includes("n"))grow("t","b");else if(h.includes("s"))c.b=Math.max(0,c.b-st);else used=false}
        else used=false;
        if(used){ev.preventDefault();updateCropOverlay();syncCropInputs();refreshThumb(sel);renderPreview()}
      });
      cropLayer.appendChild(b);
    });
    const cornerLayer=root.querySelector("[data-cornerlayer]");
    ["Top left","Top right","Bottom right","Bottom left"].forEach((lbl,i)=>{
      const b=document.createElement("button");b.type="button";b.className="chandle";
      b.dataset.corner=i;b.setAttribute("aria-label","Document corner: "+lbl+" — arrow keys nudge it, Shift makes bigger steps");
      b.addEventListener("pointerdown",ev=>startCornerDrag(ev,i));
      b.addEventListener("keydown",ev=>{
        const p=pages[sel];if(!p||!p.corners)return;const c=p.corners[i],st=ev.shiftKey?0.05:0.01;let used=true;
        if(ev.key==="ArrowLeft")c.x=Math.max(0,c.x-st);
        else if(ev.key==="ArrowRight")c.x=Math.min(1,c.x+st);
        else if(ev.key==="ArrowUp")c.y=Math.max(0,c.y-st);
        else if(ev.key==="ArrowDown")c.y=Math.min(1,c.y+st);
        else used=false;
        if(used){ev.preventDefault();c.x=Math.round(c.x*1000)/1000;c.y=Math.round(c.y*1000)/1000;updateQuadOverlay();refreshThumb(sel);renderPreview();scheduleDraftSave()}
      });
      cornerLayer.appendChild(b);
    });
  }
  let chipsBuiltFor=null,chipsBuiltRot=null;
  function renderFilterChips(){
    const p=pages[sel];const wrap=root.querySelector("[data-filters]");
    if(!p){wrap.innerHTML="";return}
    /* Chip thumbnails depend only on the page + rotation, not on sliders:
       build them once per page/rotation and reuse the DOM afterwards. */
    if(chipsBuiltFor===p&&chipsBuiltRot===p.rot&&wrap.children.length===SCAN_FILTERS.length){markChips();return}
    chipsBuiltFor=p;chipsBuiltRot=p.rot;
    const base=scanBaseCanvas(p.img,p.rot,150);
    /* One readback shared by all six chips: the old code called
       applyScanFilter() per preset, re-reading the same base pixels six
       times. applyFilterImageData() copies the source before mutating,
       so baseData stays intact for every preset. Dimensions match the
       old per-chip canvases (the 150px base), so chip size is unchanged. */
    const baseData=readPixels(base);
    releaseCanvas(base);
    wrap.innerHTML="";
    SCAN_FILTERS.forEach(f=>{
      const btn=document.createElement("button");btn.type="button";btn.className="fchip";btn.setAttribute("aria-pressed",p.filter===f.id?"true":"false");
      const mini=canvasFromPixels(applyFilterImageData(baseData,{filter:f.id,bright:0,contrast:0,sat:0,sharp:0}));
      btn.appendChild(mini);
      const lbl=document.createElement("span");lbl.textContent=f.name;btn.appendChild(lbl);
      btn.addEventListener("click",()=>{applySettingsChange(()=>{pages[sel].filter=f.id});});
      wrap.appendChild(btn);
    });
  }
  let rafPending=false,thumbDebounce=null;
  function refreshAfterChange(){
    scheduleDraftSave(); /* debounced: slider drags collapse into one draft write */
    /* Slider/drag path: preview only, throttled to one frame. Thumbnails are
       refreshed later, debounced, and only for pages whose pixels changed. */
    if(!rafPending){rafPending=true;
      requestAnimationFrame(()=>{rafPending=false;renderPreview();markChips()});
    }
    if(thumbDebounce)clearTimeout(thumbDebounce);
    thumbDebounce=setTimeout(()=>{thumbDebounce=null;queueThumbRefresh()},180);
  }
  function markChips(){
    const p=pages[sel];if(!p)return;
    root.querySelectorAll("[data-filters] .fchip").forEach((chip,i)=>chip.setAttribute("aria-pressed",SCAN_FILTERS[i].id===p.filter?"true":"false"));
  }
  function applySettingsChange(mut){
    if(!pages[sel])return;
    mut();
    if(root.querySelector("[data-applyall-toggle]").checked){
      const src=settingsOf(pages[sel]);pages.forEach(p=>copySettings(src,p));
    }
    refreshAfterChange();
  }
  function syncEditor(){
    const p=pages[sel];if(!p)return;
    root.querySelector("[data-bright]").value=p.bright;root.querySelector("[data-bv]").textContent=p.bright;
    root.querySelector("[data-contrast]").value=p.contrast;root.querySelector("[data-cv]").textContent=p.contrast;
    root.querySelector("[data-sat]").value=p.sat;root.querySelector("[data-sv]").textContent=p.sat;
    root.querySelector("[data-sharp]").value=p.sharp;root.querySelector("[data-shv]").textContent=p.sharp;
    syncCropInputs();
    renderPreview();renderFilterChips();
  }
  [["data-bright","bright","data-bv"],["data-contrast","contrast","data-cv"],["data-sat","sat","data-sv"],["data-sharp","sharp","data-shv"]].forEach(([attr,key,lbl])=>{
    root.querySelector("["+attr+"]").addEventListener("input",e=>{
      root.querySelector("["+lbl+"]").textContent=e.target.value;
      applySettingsChange(()=>{pages[sel][key]=+e.target.value});
    });
  });
  [["ct","t"],["cb","b"],["cl","l"],["cr","r"]].forEach(([a,k])=>root.querySelector("[data-"+a+"]").addEventListener("input",e=>{if(pages[sel]){pages[sel].crop[k]=Math.min(45,Math.max(0,+e.target.value||0));updateCropOverlay();refreshAfterChange()}}));
  root.querySelector("[data-cropmode]").addEventListener("click",()=>setEditMode(editMode==="crop"?null:"crop"));
  root.querySelector("[data-cornermode]").addEventListener("click",()=>setEditMode(editMode==="corners"?null:"corners"));
  root.querySelector("[data-cropreset]").addEventListener("click",()=>{
    const p=pages[sel];if(!p)return;p.crop={t:0,b:0,l:0,r:0};syncCropInputs();renderPreview();refreshThumb(sel);scheduleDraftSave();
    statusBox(root.querySelector("[data-applystatus]"),"ok","Crop reset on page "+(sel+1)+".");
  });
  root.querySelector("[data-applycrop]").addEventListener("click",()=>{
    const src=pages[sel];if(!src)return;
    pages.forEach(pg=>{pg.crop={...src.crop};pg.corners=src.corners?src.corners.map(c=>({...c})):null});
    renderPreview();queueThumbRefresh();scheduleDraftSave();
    statusBox(root.querySelector("[data-applystatus]"),"ok",(src.corners?"Crop and corners":"Crop")+" applied to "+pages.length+" page"+(pages.length===1?"":"s")+".");
  });
  root.querySelector("[data-detect]").addEventListener("click",async()=>{
    const p=pages[sel];if(!p)return;
    const btn=root.querySelector("[data-detect]");btn.disabled=true;
    const det=await detectCornersAsync(p.img,p.rot);
    btn.disabled=false;
    if(det){p.corners=det;setEditMode("corners");statusBox(root.querySelector("[data-applystatus]"),"ok","Corners detected on page "+(sel+1)+" — drag any corner to fine-tune.")}
    else{p.corners=frameCorners();setEditMode("corners");statusBox(root.querySelector("[data-applystatus]"),"info","Corners not detected clearly — drag the corners manually.")}
    refreshThumb(sel);scheduleDraftSave();
  });
  root.querySelector("[data-fullpage]").addEventListener("click",()=>{
    const p=pages[sel];if(!p)return;p.corners=null;
    if(editMode==="corners")setEditMode(null);else renderPreview();
    refreshThumb(sel);scheduleDraftSave();
    statusBox(root.querySelector("[data-applystatus]"),"ok","Page "+(sel+1)+" uses the full photo — no corner straightening.");
  });
  root.querySelector("[data-applyall]").addEventListener("click",()=>{
    if(!pages.length)return;
    const src=settingsOf(pages[sel]);pages.forEach(p=>copySettings(src,p));
    /* State updates instantly; preview re-renders now, thumbnails refresh in
       small batched frames so a many-page document never freezes the UI. */
    renderPreview();markChips();queueThumbRefresh();
    const name=SCAN_FILTERMAP[src.filter]?SCAN_FILTERMAP[src.filter].name:src.filter;
    statusBox(root.querySelector("[data-applystatus]"),"ok","<b>"+esc(name)+"</b> applied to "+pages.length+" page"+(pages.length===1?"":"s")+".");
  });
  function renderFinal(p,maxDim){return processPage(p,maxDim||0)}
  root.querySelector("[data-go]").addEventListener("click",async()=>{
    if(!pages.length){statusBox(s,"err","Add at least one page first.");return}
    /* v1.3.5 (audit #1 Issues 5+6): preflight from the known source
       dimensions. Safe Mode changes nothing here — the export already
       renders one page at a time, yields between pages and releases
       each canvas — the preflight warning itself is the protection. */
    const pre=await preflightSheet(workloadLimits("image-batch",{images:pages.map(p=>({w:p.srcW||0,h:p.srcH||0})),count:pages.length}),"Exporting "+pages.length+" page(s) as PDF");
    if(pre==="cancel"){statusBox(s,"info","Export cancelled before it started — no file was downloaded.");return}
    const hv=beginHeavy("scanner-export");
    if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish before exporting.");return}
    const qSel=(root.querySelector("[data-quality]")||{}).value||"high";
    const QMAP={high:{jpeg:0.95,dpi:300,maxDim:0},balanced:{jpeg:0.88,dpi:200,maxDim:0},small:{jpeg:0.75,dpi:150,maxDim:2000}};
    const Q=QMAP[qSel]||QMAP.high;
    const goBtn=root.querySelector("[data-go]");exporting=true;goBtn.disabled=true;
    const scanProg=createProgress(s);
    scanProg.start({total:pages.length,unit:"pages",stage:"Building PDF at full resolution ("+qSel+") — large photos can take a few seconds per page…",cancellable:true});
    try{
      await libPdfLib();
      const doc=await PDFDocument.create();
      const dims=[];
      for(let i=0;i<pages.length;i++){
        const p=pages[i];
        let fullImg=null;
        if(lowMemEffective()&&p.blob){try{fullImg=await decodeFullImage(p.blob)}catch(e){fullImg=null}}
        const useP=fullImg?Object.assign({},p,{img:fullImg}):p;
        let cv=renderFinal(useP,Q.maxDim); /* full-resolution source — never the preview canvas */
        const isBW=p.filter==="bw";
        let img;
        if(isBW&&qSel!=="small"){
          const blob=await new Promise(r=>cv.toBlob(r,"image/png"));
          img=await doc.embedPng(await blob.arrayBuffer()); /* lossless: crisp black/white text, no JPEG ringing */
        }else{
          const blob=await new Promise(r=>cv.toBlob(r,"image/jpeg",Q.jpeg));
          img=await doc.embedJpg(await blob.arrayBuffer());
        }
        /* Page size from pixel size at the chosen DPI, so the embedded pixels are
           stored 1:1 and print at true document scale (A4 ≈ 2480×3508 px at 300 DPI). */
        const wPt=cv.width/Q.dpi*72,hPt=cv.height/Q.dpi*72;const pg=doc.addPage([wPt,hPt]);
        pg.drawImage(img,{x:0,y:0,width:wPt,height:hPt});
        dims.push(cv.width+"×"+cv.height);
        cv.width=1;cv.height=1;cv=null; /* release the large canvas before the next page */
        if(fullImg&&fullImg.close)fullImg.close();fullImg=null;
        scanProg.update(i+1,"Building PDF — page "+(i+1)+" of "+pages.length+" done ("+dims[i]+" px)");
        if(scanProg.cancelled())throw new Error("__cancelled__");
        await new Promise(r=>setTimeout(r,0)); /* yield so progress paints and the UI stays responsive between full-res pages */
      }
      scanProg.indeterminate("Saving the PDF…");
      const bytes=await doc.save();download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      scanProg.done();
      let draftNote="";
      if(getDraftPref()&&getDraftAutoClear()){try{await draftDelete(draftToolId);draftNote=" Your saved draft was deleted (auto-delete after export is on)."}catch(e){} refreshDraftIndicator()}
      statusBox(s,"ok","PDF ready — "+pages.length+" page(s), "+fmtBytes(bytes.length)+". Page images embedded at full resolution ("+dims.join(", ")+" px) · "+Q.dpi+" DPI · "+(qSel==="small"?"JPEG "+Math.round(Q.jpeg*100)+"%":"High/Balanced quality")+"."+draftNote);
    }catch(e){scanProg.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","PDF export cancelled — no file was downloaded. Your pages are still here; tap Create PDF to try again.");else statusBox(s,"err","Could not build the PDF: "+esc(e.message||e))}
    finally{endHeavy(hv);exporting=false;updateSteps()}
  });
  root.querySelectorAll("[data-tab]").forEach(t=>t.addEventListener("click",()=>setTab(t.dataset.tab)));
  /* Tab-list keyboard pattern: Left/Right move between editor tabs,
     Home/End jump to the ends, and the moved-to tab is activated. */
  const _tablist=root.querySelector(".edtabs");
  if(_tablist)_tablist.addEventListener("keydown",e=>{
    if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key))return;
    const tabs=[...root.querySelectorAll("[data-tab]")];if(!tabs.length)return;
    let i=tabs.indexOf(document.activeElement);if(i<0)i=tabs.findIndex(t=>t.getAttribute("aria-selected")==="true");
    if(e.key==="Home")i=0;else if(e.key==="End")i=tabs.length-1;
    else i=(i+(e.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length;
    e.preventDefault();setTab(tabs[i].dataset.tab);tabs[i].focus();
  });
  root.querySelector("[data-prevpage]").addEventListener("click",()=>{if(sel>0){sel--;renderPages();syncEditor()}});
  root.querySelector("[data-nextpage]").addEventListener("click",()=>{if(sel<pages.length-1){sel++;renderPages();syncEditor()}});
  root.querySelector("[data-rotl]").addEventListener("click",()=>rotatePage(sel,-1));
  root.querySelector("[data-rotr]").addEventListener("click",()=>rotatePage(sel,1));
  buildHandles();
  renderPages();
  /* Leaving the tool: stop the camera, kill the preview worker and release
     every page's object URL so the photos' memory is freed at once. */
  onToolCleanup(()=>{
    /* Flush a pending draft save before the page URLs are revoked below:
       the record stores the pages' Blobs directly, so this is safe. */
    if(draftTimer){clearTimeout(draftTimer);draftTimer=null}
    if(draftEnabled()&&draftDirty)saveDraftNow();
    if(stream){try{stream.getTracks().forEach(t=>t.stop())}catch(e){}stream=null}
    if(wkIdleTimer){clearTimeout(wkIdleTimer);wkIdleTimer=null}
    wkKill();
    pages.forEach(p=>{if(p.url)URL.revokeObjectURL(p.url);releasePageCaches(p)});
  });
  return{loadFiles};
}
RENDER["scanner"]=function(root){const ed=scanEditor(root,true);const hf=takeHandoff("scanner");if(hf)ed.loadFiles([hf])};
RENDER["photo-pdf"]=function(root){const ed=scanEditor(root,false);const hf=takeHandoff("photo-pdf");if(hf)ed.loadFiles([hf])};
