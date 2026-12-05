"use strict";
/* Lazy tool module — PDF N-up. Loaded on demand by openTool().
   Pages are embedded with pdf-lib embedPdf(), so vector graphics and
   selectable text are preserved — nothing is rasterized. */
RENDER["pdf-nup"]=function(root){
  const PAPERS=[["a4","A4 (210 × 297 mm)",595.28,841.89],["a3","A3 (297 × 420 mm)",841.89,1190.55],["letter","Letter (8.5 × 11 in)",612,792],["legal","Legal (8.5 × 14 in)",612,1008],["custom","Custom (mm)…",0,0]];
  root.innerHTML='<div class="panel">'+pickPanelHTML(".pdf,application/pdf","Choose a PDF")
    +'<div data-opts class="hidden">'
    +'<div class="row"><div><label class="f">Pages per sheet</label><select data-layout><option value="2">2</option><option value="4" selected>4</option><option value="6">6</option><option value="8">8</option><option value="9">9</option><option value="16">16</option></select></div>'
    +'<div><label class="f">Paper</label><select data-paper>'+PAPERS.map(p=>'<option value="'+p[0]+'">'+p[1]+'</option>').join("")+'</select></div>'
    +'<div><label class="f">Orientation</label><select data-orient><option value="portrait">Portrait</option><option value="landscape" selected>Landscape</option></select></div></div>'
    +'<div data-customwrap class="hidden"><div class="row"><div><label class="f">Custom width (mm)</label><input type="number" data-cw value="210" min="50"></div><div><label class="f">Custom height (mm)</label><input type="number" data-ch value="297" min="50"></div></div></div>'
    +'<div class="row"><div><label class="f">Margin (pt)</label><input type="number" data-margin value="24" min="0" max="144"></div>'
    +'<div><label class="f">Horizontal spacing (pt)</label><input type="number" data-hgap value="12" min="0" max="144"></div>'
    +'<div><label class="f">Vertical spacing (pt)</label><input type="number" data-vgap value="12" min="0" max="144"></div></div>'
    +'<div class="row"><div><label class="f">Page order</label><select data-order><option value="across">Across, then down</option><option value="down">Down, then across</option></select></div></div>'
    +'<label class="checkline"><input type="checkbox" data-borders> Draw border around each page</label>'
    +'<div class="previewbox"><div class="pvlabel" data-pvlabel>Layout preview</div><canvas data-preview width="520" height="360" style="max-width:100%;border:1px solid var(--line);border-radius:11px;background:#fff" aria-label="N-up layout preview"></canvas></div>'
    +outNameRow("Nup_PDF","pdf")
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Create N-up PDF</button></div></div>'
    +'<div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");const g=a=>root.querySelector("[data-"+a+"]");
  let buf=null,total=0;
  onToolCleanup(()=>{const cv=g("preview");if(cv)releaseCanvas(cv)});
  function grid(){
    const n=Number(g("layout").value);let cols,rows;
    if(n===2){cols=2;rows=1}else if(n===4){cols=2;rows=2}else if(n===6){cols=3;rows=2}else if(n===8){cols=4;rows=2}else if(n===9){cols=3;rows=3}else{cols=4;rows=4}
    if(g("orient").value==="portrait"&&(n===2||n===6||n===8)){const t=cols;cols=rows;rows=t}
    return{cols:cols,rows:rows,n:cols*rows};
  }
  function sheetSize(){
    const p=PAPERS.find(x=>x[0]===g("paper").value);let w,h;
    if(p[0]==="custom"){w=(Number(g("cw").value)||210)*72/25.4;h=(Number(g("ch").value)||297)*72/25.4}
    else{w=p[2];h=p[3]}
    if(g("orient").value==="landscape"&&w<h){const t=w;w=h;h=t}
    if(g("orient").value==="portrait"&&h<w){const t=w;w=h;h=t}
    return{w:w,h:h};
  }
  function cellOrder(gr){
    const cells=[];
    if(g("order").value==="down"){for(let c=0;c<gr.cols;c++)for(let r=0;r<gr.rows;r++)cells.push([c,r])}
    else{for(let r=0;r<gr.rows;r++)for(let c=0;c<gr.cols;c++)cells.push([c,r])}
    return cells;
  }
  /* AUD-010: margins and gaps were never validated — large values made
     the cell width/height zero or NEGATIVE, and the build then drew
     pages at negative sizes (broken output or a pdf-lib throw with no
     useful message). One validator, used by both the preview and the
     build, rejects any layout whose cells would be unusably small. */
  function layoutError(sh,gr,margin,hg,vg){
    if(!(margin>=0)||!(hg>=0)||!(vg>=0))return "Margin and spacing must be 0 or more.";
    const cw=(sh.w-margin*2-hg*(gr.cols-1))/gr.cols, ch=(sh.h-margin*2-vg*(gr.rows-1))/gr.rows;
    if(!(cw>=40)||!(ch>=40))return "Margin and spacing are too large for this paper and layout — each page cell would be only "+Math.max(0,Math.round(cw))+" × "+Math.max(0,Math.round(ch))+" pt. Reduce the margin or spacing, or use a bigger paper.";
    return null;
  }
  function drawPreview(){
    const cv=g("preview");if(!cv)return;const ctx=cv.getContext("2d");
    const sh=sheetSize(),gr=grid();const margin=Number(g("margin").value)||0,hg=Number(g("hgap").value)||0,vg=Number(g("vgap").value)||0;
    const lerr=layoutError(sh,gr,margin,hg,vg);
    if(lerr){ctx.fillStyle="#fff";ctx.fillRect(0,0,cv.width,cv.height);g("pvlabel").textContent="Layout preview — "+lerr;return}
    const scale=Math.min(520/sh.w,360/sh.h);cv.width=Math.max(60,Math.round(sh.w*scale));cv.height=Math.max(60,Math.round(sh.h*scale));
    ctx.fillStyle="#fff";ctx.fillRect(0,0,cv.width,cv.height);
    const cw=(sh.w-margin*2-hg*(gr.cols-1))/gr.cols,ch=(sh.h-margin*2-vg*(gr.rows-1))/gr.rows;
    const cells=cellOrder(gr);
    ctx.font="600 13px sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";
    cells.forEach((cell,k)=>{
      const x=(margin+cell[0]*(cw+hg))*scale,y=(margin+cell[1]*(ch+vg))*scale;
      ctx.fillStyle="#f3f3f4";ctx.fillRect(x,y,cw*scale,ch*scale);
      ctx.strokeStyle="#111";ctx.lineWidth=1;ctx.strokeRect(x,y,cw*scale,ch*scale);
      ctx.fillStyle="#111";ctx.fillText(total?String(k+1):"·",x+cw*scale/2,y+ch*scale/2);
    });
    const sheets=total?Math.ceil(total/gr.n):0;
    g("pvlabel").textContent="Layout preview — sheet 1 of "+(sheets||"—")+" · "+gr.cols+" × "+gr.rows+" on "+Math.round(sh.w)+" × "+Math.round(sh.h)+" pt"+(total?" · "+total+" source pages":"");
  }
  const setF=async f=>{try{buf=await readBuf(f);await libPdfLib();total=await pdfPageCount(buf);g("opts").classList.remove("hidden");statusBox(s,"ok","Loaded "+esc(f.name)+" — "+total+" pages. Pages are embedded as vectors, so text stays selectable.");drawPreview()}catch(e){statusBox(s,"err",/doesn't look like a PDF/.test(e.message||"")?esc(e.message):"Could not open this PDF — it may be password-protected. Unlock it first.")}};
  wirePick(root,setF);
  g("paper").addEventListener("change",()=>{g("customwrap").classList.toggle("hidden",g("paper").value!=="custom");drawPreview()});
  ["layout","orient","order","margin","hgap","vgap","cw","ch"].forEach(k=>{const el=g(k);if(el)el.addEventListener("input",drawPreview);if(el)el.addEventListener("change",drawPreview)});
  g("borders").addEventListener("change",drawPreview);
  const prog=createProgress(s);
  g("go").addEventListener("click",async()=>{
    if(!buf){statusBox(s,"err","Choose a PDF first.");return}
    const hv=beginHeavy("pdf-nup");if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    const gr=grid(),sh=sheetSize(),margin=Number(g("margin").value)||0,hg=Number(g("hgap").value)||0,vg=Number(g("vgap").value)||0;
    const lerr=layoutError(sh,gr,margin,hg,vg);
    if(lerr){statusBox(s,"err",lerr);return}
    const sheets=Math.ceil(total/gr.n);
    prog.start({total:sheets,unit:"sheets",stage:"Building N-up sheets…",cancellable:true});
    try{
      const out=await PDFDocument.create();
      const src=await PDFDocument.load(buf,{ignoreEncryption:true});
      const embedded=await out.embedPdf(buf,src.getPageIndices());
      const cells=cellOrder(gr);
      const cw=(sh.w-margin*2-hg*(gr.cols-1))/gr.cols,ch=(sh.h-margin*2-vg*(gr.rows-1))/gr.rows;
      const borderCol=rgb(0.45,0.45,0.48);
      for(let si=0;si<sheets;si++){
        if(prog.cancelled())throw new Error("__cancelled__");
        const sheet=out.addPage([sh.w,sh.h]);
        for(let k=0;k<gr.n;k++){
          const srcIdx=si*gr.n+k;if(srcIdx>=total)break;
          const ep=embedded[srcIdx];const cell=cells[k];
          const cellX=margin+cell[0]*(cw+hg),cellTop=margin+cell[1]*(ch+vg);
          const sc=Math.min(cw/ep.width,ch/ep.height);
          const dw=ep.width*sc,dh=ep.height*sc;
          const x=cellX+(cw-dw)/2,yTop=cellTop+(ch-dh)/2,y=sh.h-yTop-dh;
          sheet.drawPage(ep,{x:x,y:y,width:dw,height:dh});
          if(g("borders").checked)sheet.drawRectangle({x:cellX,y:sh.h-cellTop-ch,width:cw,height:ch,borderColor:borderCol,borderWidth:0.75});
        }
        prog.update(si+1,"Built sheet "+(si+1)+" of "+sheets+"…");await uiYield();
      }
      prog.indeterminate("Saving the N-up PDF…");
      const bytes=await out.save({useObjectStreams:true});prog.done();
      download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Created "+sheets+" sheet(s) with "+gr.n+" pages per sheet. Text and vectors preserved.");
    }catch(e){prog.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Cancelled — no file was downloaded.");else statusBox(s,"err","N-up failed: "+esc(e.message||e))}
    endHeavy(hv);
  });
  const hf=takeHandoff("pdf-nup");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;setF(hf)}
};
