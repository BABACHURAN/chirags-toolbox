"use strict";
/* Lazy tool module — Lab Calculator (Stage 3, Science & Lab).
   Loaded on demand by openTool(). Every calculation shows its formula,
   the substitution with the user's own numbers, and the result. Pure
   maths lives between the LABCALC-CORE markers so it can be unit-tested
   in Node. Nothing is stored and nothing is uploaded. */
/*LABCALC-CORE-START*/
function lcParseNums(str){
  if(str==null)return[];
  return String(str).split(/[\s,;]+/).map(x=>x.trim()).filter(x=>x!=="").map(Number).filter(x=>isFinite(x));
}
function lcFmt(x,d){
  if(x==null||!isFinite(x))return "—";
  if(x===0)return "0";
  const a=Math.abs(x),dg=d==null?6:d;
  if(a>=1e7||a<1e-4)return x.toExponential(dg-1).replace(/(\.\d*?)0+e/,"$1e").replace(/\.e/,"e");
  return String(Number(x.toPrecision(dg)));
}
function lcSci(x){
  if(x===0)return{mantissa:"0",exp:0,text:"0"};
  const e=Math.floor(Math.log10(Math.abs(x)));
  const m=x/Math.pow(10,e);
  return{mantissa:lcFmt(m,6),exp:e,text:lcFmt(m,6)+" × 10^"+e};
}
function lcStats(a){
  const n=a.length;if(!n)return null;
  const sorted=a.slice().sort((x,y)=>x-y);
  const sum=a.reduce((s,v)=>s+v,0);
  const mean=sum/n;
  const median=n%2?sorted[(n-1)/2]:(sorted[n/2-1]+sorted[n/2])/2;
  let ss=0;a.forEach(v=>{ss+=(v-mean)*(v-mean)});
  const varPop=n?ss/n:0,varSamp=n>1?ss/(n-1):0;
  return{n:n,sum:sum,mean:mean,median:median,min:sorted[0],max:sorted[n-1],range:sorted[n-1]-sorted[0],
    varPop:varPop,sdPop:Math.sqrt(varPop),varSamp:varSamp,sdSamp:Math.sqrt(varSamp),
    se:n>1?Math.sqrt(varSamp)/Math.sqrt(n):0};
}
function lcRegression(xs,ys,throughOrigin){
  const n=Math.min(xs.length,ys.length);if(n<2)return null;
  let sx=0,sy=0,sxx=0,sxy=0,syy=0;
  for(let i=0;i<n;i++){sx+=xs[i];sy+=ys[i];sxx+=xs[i]*xs[i];sxy+=xs[i]*ys[i];syy+=ys[i]*ys[i]}
  const mx=sx/n,my=sy/n;
  const den=n*sxx-sx*sx;
  const slope=den!==0?(n*sxy-sx*sy)/den:NaN;
  const intercept=my-slope*mx;
  const cov=n*sxy-sx*sy, vx=n*sxx-sx*sx, vy=n*syy-sy*sy;
  const r=(vx>0&&vy>0)?cov/Math.sqrt(vx*vy):NaN;
  const slopeO=sxx!==0?sxy/sxx:NaN;
  return{n:n,sx:sx,sy:sy,sxx:sxx,sxy:sxy,syy:syy,meanX:mx,meanY:my,slope:slope,intercept:intercept,
    r:r,r2:isFinite(r)?r*r:NaN,slopeOrigin:slopeO,interceptOrigin:0};
}
function lcPropagate(op,a,da,b,db){
  /* returns {value, delta, formula, substitution} — standard first-order
     propagation: independent errors combined in quadrature. */
  da=Math.abs(da||0);db=Math.abs(db||0);
  if(op==="add"){const d=Math.sqrt(da*da+db*db);return{value:a+b,delta:d,formula:"Δz = √(ΔA² + ΔB²)",substitution:"Δz = √("+lcFmt(da)+"² + "+lcFmt(db)+"²) = "+lcFmt(d)}}
  if(op==="sub"){const d=Math.sqrt(da*da+db*db);return{value:a-b,delta:d,formula:"Δz = √(ΔA² + ΔB²)",substitution:"Δz = √("+lcFmt(da)+"² + "+lcFmt(db)+"²) = "+lcFmt(d)}}
  if(op==="mul"){const v=a*b;const rel=Math.sqrt((a!==0?da/a:0)*(a!==0?da/a:0)+(b!==0?db/b:0)*(b!==0?db/b:0));return{value:v,delta:Math.abs(v)*rel,formula:"Δz/|z| = √((ΔA/A)² + (ΔB/B)²)",substitution:"Δz = |"+lcFmt(v)+"| × √("+lcFmt(a!==0?da/a:0)+"² + "+lcFmt(b!==0?db/b:0)+"²) = "+lcFmt(Math.abs(v)*rel)}}
  if(op==="div"){const v=b!==0?a/b:NaN;const rel=Math.sqrt((a!==0?da/a:0)*(a!==0?da/a:0)+(b!==0?db/b:0)*(b!==0?db/b:0));return{value:v,delta:Math.abs(v)*rel,formula:"Δz/|z| = √((ΔA/A)² + (ΔB/B)²)",substitution:"Δz = |"+lcFmt(v)+"| × √("+lcFmt(a!==0?da/a:0)+"² + "+lcFmt(b!==0?db/b:0)+"²) = "+lcFmt(Math.abs(v)*rel)}}
  if(op==="pow"){const n=b;const v=Math.pow(a,n);const rel=Math.abs(n)*(a!==0?da/Math.abs(a):0);return{value:v,delta:Math.abs(v)*rel,formula:"Δz/|z| = |n| × ΔA/|A|  (z = Aⁿ)",substitution:"Δz = |"+lcFmt(v)+"| × "+lcFmt(Math.abs(n))+" × "+lcFmt(a!==0?da/Math.abs(a):0)+" = "+lcFmt(Math.abs(v)*rel)}}
  return null;
}
function lcSigFig(x,sf){
  if(x===0||!isFinite(x))return{rounded:x,text:lcFmt(x)};
  const e=Math.floor(Math.log10(Math.abs(x)));
  const p=Math.pow(10,e-(sf-1));
  const r=Math.round(x/p)*p;
  return{rounded:r,text:r.toFixed(Math.max(0,(sf-1)-e))};
}
function lcZeroCorrect(readings,zeroError){return readings.map(v=>v-(zeroError||0))}
/*LABCALC-CORE-END*/
RENDER["lab-calc"]=function(root){
  const texts={stats:"",error:"",prop:"",sig:"",reg:""};
  function copyText(t,s){
    if(!t){statusBox(s,"info","Nothing to copy yet — run a calculation first.");return}
    const done=()=>statusBox(s,"ok","Copied to clipboard.");
    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(done,()=>fallback())}else fallback();
    function fallback(){const ta=document.createElement("textarea");ta.value=t;ta.setAttribute("aria-hidden","true");document.body.appendChild(ta);ta.select();try{document.execCommand("copy");done()}catch(e){statusBox(s,"err","Copy failed — select the result text manually.")}ta.remove()}
  }
  function resultTable(rows){
    return '<div class="tablewrap"><table class="data"><thead><tr><th>Quantity</th><th>Formula</th><th>Substitution</th><th class="num">Result</th></tr></thead><tbody>'
      +rows.map(r=>'<tr><td><b>'+esc(r[0])+'</b></td><td>'+esc(r[1])+'</td><td>'+esc(r[2])+'</td><td class="num"><b>'+esc(r[3])+'</b></td></tr>').join("")+"</tbody></table></div>";
  }
  function truncList(a,max){const m=max||8;if(a.length<=m)return a.map(v=>lcFmt(v)).join(", ");return a.slice(0,m).map(v=>lcFmt(v)).join(", ")+", … ("+a.length+" values)"}
  root.innerHTML=
  '<div class="panel"><h2>Readings &amp; statistics</h2>'
  +'<label class="f">Readings (type or paste — separated by spaces, commas or new lines)</label>'
  +'<textarea data-lc-data rows="4" placeholder="e.g. 2.10, 2.30, 2.20, 2.40, 2.25" aria-label="Readings"></textarea>'
  +'<div class="row"><div><label class="f">Value of 1 main-scale division</label><input type="number" step="any" data-lc-msd placeholder="e.g. 0.1 (cm)"></div>'
  +'<div><label class="f">Vernier / circular divisions</label><input type="number" step="any" data-lc-vsd placeholder="e.g. 10"></div>'
  +'<div><label class="f">Zero error (with sign)</label><input type="number" step="any" data-lc-zero placeholder="e.g. +0.02 or −0.03"></div></div>'
  +'<label class="checkline"><input type="checkbox" data-lc-applyzero> Apply zero correction to every reading (corrected = observed − zero error)</label>'
  +'<div class="row" style="margin-top:6px"><button type="button" class="btn primary" data-lc-calc>Calculate statistics</button>'
  +'<button type="button" class="btn" data-lc-copystats>Copy results</button></div>'
  +'<div data-lc-statsout></div>'
  +'<h3>Export summary</h3><p class="kbd-note">Exports combine every section you have calculated so far in this visit.</p>'
  +'<div class="row"><button type="button" class="btn" data-lc-txt>Download summary (.txt)</button><button type="button" class="btn" data-lc-pdf>Download summary (PDF)</button></div>'
  +'<div class="status" data-status></div></div>'
  +'<div class="panel"><h2>Error &amp; deviation</h2>'
  +'<div class="row"><div><label class="f">Observed / experimental value</label><input type="number" step="any" data-lc-obs></div>'
  +'<div><label class="f">True / theoretical value</label><input type="number" step="any" data-lc-true></div></div>'
  +'<div class="row" style="margin-top:8px"><button type="button" class="btn primary" data-lc-errcalc>Calculate errors</button><button type="button" class="btn" data-lc-copyerr>Copy results</button></div>'
  +'<div data-lc-errout></div></div>'
  +'<div class="panel"><h2>Propagation of uncertainty</h2>'
  +'<label class="f">Operation</label><select data-lc-op aria-label="Operation"><option value="add">z = A + B</option><option value="sub">z = A − B</option><option value="mul">z = A × B</option><option value="div">z = A ÷ B</option><option value="pow">z = Aⁿ (B is the exponent n)</option></select>'
  +'<div class="row"><div><label class="f">A</label><input type="number" step="any" data-lc-a></div><div><label class="f">ΔA (uncertainty in A)</label><input type="number" step="any" data-lc-da></div>'
  +'<div><label class="f">B / exponent n</label><input type="number" step="any" data-lc-b></div><div><label class="f">ΔB (not used for power)</label><input type="number" step="any" data-lc-db></div></div>'
  +'<div class="row" style="margin-top:8px"><button type="button" class="btn primary" data-lc-propcalc>Propagate uncertainty</button><button type="button" class="btn" data-lc-copyprop>Copy result</button></div>'
  +'<div data-lc-propout></div></div>'
  +'<div class="panel"><h2>Significant figures &amp; scientific notation</h2>'
  +'<div class="row"><div><label class="f">Number</label><input type="number" step="any" data-lc-sigval placeholder="e.g. 0.0045678"></div>'
  +'<div><label class="f">Significant figures</label><input type="number" step="1" min="1" max="10" value="3" data-lc-sf></div></div>'
  +'<div class="row" style="margin-top:8px"><button type="button" class="btn primary" data-lc-sigcalc>Round &amp; convert</button><button type="button" class="btn" data-lc-copysig>Copy result</button></div>'
  +'<div data-lc-sigout></div></div>'
  +'<div class="panel"><h2>Linear regression (X–Y pairs)</h2>'
  +'<div class="row"><div><label class="f">X values</label><textarea data-lc-xs rows="3" placeholder="e.g. 1, 2, 3, 4, 5" aria-label="X values"></textarea></div>'
  +'<div><label class="f">Y values</label><textarea data-lc-ys rows="3" placeholder="e.g. 2.1, 3.9, 6.2, 8.1, 9.8" aria-label="Y values"></textarea></div></div>'
  +'<div class="row" style="margin-top:8px"><button type="button" class="btn primary" data-lc-regcalc>Fit straight line</button><button type="button" class="btn" data-lc-copyreg>Copy results</button></div>'
  +'<div data-lc-regout></div>'
  +'<p class="kbd-note">For graphs with error bars, transforms and best-fit plots, use the Lab Graph Plotter.</p></div>';
  const s=root.querySelector("[data-status]");
  const q=a=>root.querySelector("[data-lc-"+a+"]");
  const num=el=>{const v=parseFloat(el.value);return isFinite(v)?v:null};
  q("calc").addEventListener("click",()=>{
    let data=lcParseNums(q("data").value);
    if(!data.length){statusBox(s,"err","Enter at least one reading first.");return}
    const lines=["READINGS & STATISTICS","Readings: "+data.map(v=>lcFmt(v)).join(", ")];
    const msd=num(q("msd")),vsd=num(q("vsd"));
    const rows=[];
    if(msd!=null&&vsd!=null&&vsd>0){const lc=msd/vsd;rows.push(["Least count","LC = value of 1 main-scale division ÷ number of vernier divisions","LC = "+lcFmt(msd)+" ÷ "+lcFmt(vsd),lcFmt(lc)]);lines.push("Least count = "+lcFmt(msd)+" / "+lcFmt(vsd)+" = "+lcFmt(lc))}
    const ze=num(q("zero"))||0;
    if(q("applyzero").checked&&ze!==0){data=lcZeroCorrect(data,ze);rows.push(["Zero correction","corrected reading = observed − zero error","e.g. "+lcFmt(lcParseNums(q("data").value)[0])+" − ("+lcFmt(ze)+") = "+lcFmt(data[0]),"applied to all "+data.length+" readings"]);lines.push("Zero error = "+lcFmt(ze)+"; corrected readings: "+data.map(v=>lcFmt(v)).join(", "))}
    const st=lcStats(data);if(!st)return;
    rows.push(["Arithmetic mean","x̄ = Σx ÷ n","("+truncList(data)+") ÷ "+st.n,lcFmt(st.mean)]);
    rows.push(["Median","middle value of the sorted readings","sorted: "+truncList(data.slice().sort((a,b)=>a-b)),lcFmt(st.median)]);
    rows.push(["Standard deviation (sample)","s = √( Σ(x − x̄)² ÷ (n − 1) )","√( "+lcFmt(data.reduce((sm,v)=>sm+(v-st.mean)*(v-st.mean),0))+" ÷ "+(st.n-1)+" )",lcFmt(st.sdSamp)]);
    rows.push(["Standard deviation (population)","σ = √( Σ(x − x̄)² ÷ n )","√( "+lcFmt(data.reduce((sm,v)=>sm+(v-st.mean)*(v-st.mean),0))+" ÷ "+st.n+" )",lcFmt(st.sdPop)]);
    rows.push(["Standard error of mean","SE = s ÷ √n",lcFmt(st.sdSamp)+" ÷ √"+st.n,lcFmt(st.se)]);
    rows.push(["Minimum / Maximum / Range","range = max − min",lcFmt(st.min)+" / "+lcFmt(st.max)+" / "+lcFmt(st.max)+" − "+lcFmt(st.min),lcFmt(st.range)]);
    q("statsout").innerHTML=resultTable(rows)+'<p class="kbd-note">Result as mean ± standard error: <b>'+esc(lcFmt(st.mean))+" ± "+esc(lcFmt(st.se))+'</b> (from '+st.n+' readings).</p>';
    lines.push("Mean = "+lcFmt(st.mean),"Median = "+lcFmt(st.median),"SD (sample) = "+lcFmt(st.sdSamp),"SD (population) = "+lcFmt(st.sdPop),"Standard error = "+lcFmt(st.se),"Min = "+lcFmt(st.min)+", Max = "+lcFmt(st.max)+", Range = "+lcFmt(st.range));
    texts.stats=lines.join("\n");
    statusBox(s,"ok","Statistics calculated for "+st.n+" readings.");
  });
  q("errcalc").addEventListener("click",()=>{
    const o=num(q("obs")),t=num(q("true"));
    if(o==null||t==null){statusBox(s,"err","Enter both the observed and the true / theoretical value.");return}
    const absE=Math.abs(o-t),relE=t!==0?absE/Math.abs(t):NaN,pctE=relE*100;
    const rows=[
      ["Absolute error","|observed − true|","|"+lcFmt(o)+" − "+lcFmt(t)+"|",lcFmt(absE)],
      ["Relative error","absolute error ÷ |true|",lcFmt(absE)+" ÷ "+lcFmt(Math.abs(t)),lcFmt(relE)],
      ["Percentage error","relative error × 100",lcFmt(relE)+" × 100",lcFmt(pctE)+" %"],
      ["Percentage deviation from theoretical","|observed − theoretical| ÷ |theoretical| × 100","|"+lcFmt(o)+" − "+lcFmt(t)+"| ÷ "+lcFmt(Math.abs(t))+" × 100",lcFmt(pctE)+" %"]
    ];
    q("errout").innerHTML=resultTable(rows);
    texts.error=["ERROR & DEVIATION","Observed = "+lcFmt(o)+", True/theoretical = "+lcFmt(t),"Absolute error = "+lcFmt(absE),"Relative error = "+lcFmt(relE),"Percentage error = "+lcFmt(pctE)+" %","Percentage deviation = "+lcFmt(pctE)+" %"].join("\n");
    statusBox(s,"ok","Errors calculated.");
  });
  q("propcalc").addEventListener("click",()=>{
    const op=q("op").value,a=num(q("a")),da=num(q("da"))||0,b=num(q("b")),db=num(q("db"))||0;
    if(a==null||b==null){statusBox(s,"err","Enter A and B (or the exponent n) first.");return}
    const r=lcPropagate(op,a,da,b,db);if(!r||!isFinite(r.value)){statusBox(s,"err","Could not propagate — check for division by zero.");return}
    const zname={add:"A + B",sub:"A − B",mul:"A × B",div:"A ÷ B",pow:"Aⁿ"}[op];
    q("propout").innerHTML=resultTable([["Result z = "+zname,"z ± Δz",lcFmt(a)+" ± "+lcFmt(da)+"  and  "+lcFmt(b)+" ± "+lcFmt(db),lcFmt(r.value)+" ± "+lcFmt(r.delta)],["Uncertainty Δz",r.formula,r.substitution,lcFmt(r.delta)]]);
    texts.prop=["PROPAGATION OF UNCERTAINTY","z = "+zname+"; A = "+lcFmt(a)+" ± "+lcFmt(da)+", B = "+lcFmt(b)+" ± "+lcFmt(db),r.formula,r.substitution,"z = "+lcFmt(r.value)+" ± "+lcFmt(r.delta)].join("\n");
    statusBox(s,"ok","Uncertainty propagated.");
  });
  q("sigcalc").addEventListener("click",()=>{
    const v=num(q("sigval")),sf=Math.min(10,Math.max(1,parseInt(q("sf").value,10)||3));
    if(v==null){statusBox(s,"err","Enter a number first.");return}
    const r=lcSigFig(v,sf),sc=lcSci(v);
    q("sigout").innerHTML=resultTable([
      ["Rounded to "+sf+" significant figures","keep the first "+sf+" meaningful digits",lcFmt(v)+" →",r.text],
      ["Scientific notation","mantissa × 10^exponent",lcFmt(v)+" =",sc.text],
      ["Plain decimal of the notation",sc.mantissa+" × 10^"+sc.exp+" =",lcFmt(parseFloat(sc.mantissa)*Math.pow(10,sc.exp))]
    ]);
    texts.sig=["SIGNIFICANT FIGURES & SCIENTIFIC NOTATION",lcFmt(v)+" to "+sf+" s.f. = "+r.text,"Scientific notation: "+sc.text].join("\n");
    statusBox(s,"ok","Rounded and converted.");
  });
  q("regcalc").addEventListener("click",()=>{
    const xs=lcParseNums(q("xs").value),ys=lcParseNums(q("ys").value);
    const r=lcRegression(xs,ys);
    if(!r){statusBox(s,"err","Enter at least two X–Y pairs (same count in both boxes).");return}
    if(xs.length!==ys.length)statusBox(s,"info","Note: X has "+xs.length+" values and Y has "+ys.length+" — the first "+r.n+" pairs were used.");
    const rows=[
      ["Slope m","m = (nΣxy − ΣxΣy) ÷ (nΣx² − (Σx)²)","("+r.n+"×"+lcFmt(r.sxy)+" − "+lcFmt(r.sx)+"×"+lcFmt(r.sy)+") ÷ ("+r.n+"×"+lcFmt(r.sxx)+" − "+lcFmt(r.sx)+"²)",lcFmt(r.slope)],
      ["Intercept c","c = ȳ − m·x̄",lcFmt(r.meanY)+" − "+lcFmt(r.slope)+"×"+lcFmt(r.meanX),lcFmt(r.intercept)],
      ["Best-fit line","y = mx + c","y = "+lcFmt(r.slope)+"x + "+lcFmt(r.intercept),"y = "+lcFmt(r.slope)+"x "+(r.intercept<0?"− "+lcFmt(Math.abs(r.intercept)):"+ "+lcFmt(r.intercept))],
      ["Correlation coefficient r","r = (nΣxy − ΣxΣy) ÷ √( (nΣx² − (Σx)²)(nΣy² − (Σy)²) )","from the sums above",lcFmt(r.r)],
      ["R²","R² = r²",lcFmt(r.r)+"²",lcFmt(r.r2)],
      ["Slope through origin","m₀ = Σxy ÷ Σx²",lcFmt(r.sxy)+" ÷ "+lcFmt(r.sxx),lcFmt(r.slopeOrigin)]
    ];
    q("regout").innerHTML=resultTable(rows);
    texts.reg=["LINEAR REGRESSION","Pairs used: "+r.n,"Σx = "+lcFmt(r.sx)+", Σy = "+lcFmt(r.sy)+", Σxy = "+lcFmt(r.sxy)+", Σx² = "+lcFmt(r.sxx),"Slope m = "+lcFmt(r.slope),"Intercept c = "+lcFmt(r.intercept),"Equation: y = "+lcFmt(r.slope)+"x + "+lcFmt(r.intercept),"Correlation r = "+lcFmt(r.r)+", R² = "+lcFmt(r.r2),"Slope through origin = "+lcFmt(r.slopeOrigin)].join("\n");
    statusBox(s,"ok","Best-fit line calculated from "+r.n+" pairs.");
  });
  function combined(){return ["LAB CALCULATOR — CALCULATION SUMMARY","Generated on-device by Chirag's Toolbox",texts.stats,texts.error,texts.prop,texts.sig,texts.reg].filter(x=>x&&x.trim()).join("\n\n")}
  q("copystats").addEventListener("click",()=>copyText(texts.stats,s));
  q("copyerr").addEventListener("click",()=>copyText(texts.error,s));
  q("copyprop").addEventListener("click",()=>copyText(texts.prop,s));
  q("copysig").addEventListener("click",()=>copyText(texts.sig,s));
  q("copyreg").addEventListener("click",()=>copyText(texts.reg,s));
  q("txt").addEventListener("click",()=>{
    if(!combined().split("\n\n").length||combined().endsWith("Toolbox")){statusBox(s,"err","Run at least one calculation before exporting.");return}
    download(new Blob([combined()],{type:"text/plain"}),smartName("Lab_Calculator_Summary","txt"));
    statusBox(s,"ok","Summary downloaded.");
  });
  async function exportPdf(){
    const hv=beginHeavy("labcalc-pdf");if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    const prog=createProgress(s);prog.start({total:1,unit:"files",stage:"Building the summary PDF…",cancellable:false});
    try{
      await libPdfLib();
      const doc=await PDFDocument.create();
      const f=await doc.embedFont(StandardFonts.Helvetica),fb=await doc.embedFont(StandardFonts.HelveticaBold);
      const PW=595.28,PH=841.89,M=48;let page=doc.addPage([PW,PH]),y=PH-M;
      const wrap=(t,size,font,maxW)=>{const words=String(t).split(/\s+/);const lines=[];let line="";words.forEach(w=>{const tt=line?line+" "+w:w;if(font.widthOfTextAtSize(tt,size)>maxW&&line){lines.push(line);line=w}else line=tt});if(line)lines.push(line);return lines.length?lines:[""]};
      combined().split("\n").forEach(line=>{
        const head=/^[A-Z &—-]+$/.test(line.trim())&&line.trim().length>3;
        const size=head?12:10.5,font=head?fb:f;
        wrap(line||" ",size,font,PW-M*2).forEach(L=>{
          if(y<M){page=doc.addPage([PW,PH]);y=PH-M}
          page.drawText(L,{x:M,y:y-size,size:size,font:font,color:rgb(0.07,0.07,0.07)});y-=size*1.45;
        });
        if(head)y-=3;
      });
      const bytes=await doc.save({useObjectStreams:true});
      prog.done();download(new Blob([bytes],{type:"application/pdf"}),smartName("Lab_Calculator_Summary","pdf"));
      statusBox(s,"ok","Summary PDF downloaded.");
    }catch(e){prog.fail();statusBox(s,"err","PDF export failed: "+esc(e.message||e))}
    endHeavy(hv);
  }
  q("pdf").addEventListener("click",()=>{if(!texts.stats&&!texts.error&&!texts.prop&&!texts.sig&&!texts.reg){statusBox(s,"err","Run at least one calculation before exporting.");return}exportPdf()});
};
