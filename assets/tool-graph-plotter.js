"use strict";
/* Lazy tool module — Graph Plotter (Science & Lab).
   Loaded on demand by openTool(). The graph is drawn as SVG (pure string
   generation between the GRAPH-CORE markers, Node-testable), so exports
   stay crisp: SVG directly, PNG by rasterising the SVG, PDF by embedding
   the PNG. Regression maths is self-contained in this module. */
/*GRAPH-CORE-START*/
function gpParseText(text){
  const rows=[];
  String(text||"").split(/\r?\n/).forEach(line=>{
    const cells=line.split(/\t|,|;/).map(c=>c.trim()).filter(c=>c!=="");
    if(!cells.length)return;
    const nums=cells.map(Number);
    if(nums.some(v=>!isFinite(v)))return; /* skips header rows */
    rows.push(nums);
  });
  return rows;
}
const GP_TRANSFORMS={
  x:{label:"X",fn:v=>v},
  logx:{label:"log₁₀ X",fn:v=>v>0?Math.log10(v):NaN},
  lnx:{label:"ln X",fn:v=>v>0?Math.log(v):NaN},
  x2:{label:"X²",fn:v=>v*v},
  invx:{label:"1/X",fn:v=>v!==0?1/v:NaN}
};
const GP_TRANSFORMS_Y={
  y:{label:"Y",fn:v=>v},
  logy:{label:"log₁₀ Y",fn:v=>v>0?Math.log10(v):NaN},
  lny:{label:"ln Y",fn:v=>v>0?Math.log(v):NaN},
  y2:{label:"Y²",fn:v=>v*v},
  invy:{label:"1/Y",fn:v=>v!==0?1/v:NaN}
};
function gpRegress(pts,throughOrigin){
  const n=pts.length;if(n<2)return null;
  let sx=0,sy=0,sxx=0,sxy=0,syy=0;
  pts.forEach(p=>{sx+=p.x;sy+=p.y;sxx+=p.x*p.x;sxy+=p.x*p.y;syy+=p.y*p.y});
  if(throughOrigin){const m=sxx!==0?sxy/sxx:NaN;let ssr=0,sst=0;const my=sy/n;pts.forEach(p=>{ssr+=(p.y-m*p.x)*(p.y-m*p.x);sst+=(p.y-my)*(p.y-my)});return{n:n,slope:m,intercept:0,r:NaN,r2:sst>0?1-ssr/sst:NaN,origin:true}}
  const den=n*sxx-sx*sx;if(den===0)return null;
  const m=(n*sxy-sx*sy)/den,c=(sy-m*sx)/n;
  const vx=n*sxx-sx*sx,vy=n*syy-sy*sy;
  const r=(vx>0&&vy>0)?(n*sxy-sx*sy)/Math.sqrt(vx*vy):NaN;
  return{n:n,slope:m,intercept:c,r:r,r2:isFinite(r)?r*r:NaN,origin:false};
}
function gpFmt(x){
  if(x==null||!isFinite(x))return"—";
  if(x===0)return"0";
  const a=Math.abs(x);
  if(a>=1e7||a<1e-4)return x.toExponential(3).replace(/(\.\d*?)0+e/,"$1e").replace(/\.e/,"e");
  return String(Number(x.toPrecision(6)));
}
function gpSup(e){const map={"-":"⁻","0":"⁰","1":"¹","2":"²","3":"³","4":"⁴","5":"⁵","6":"⁶","7":"⁷","8":"⁸","9":"⁹"};return String(e).split("").map(ch=>map[ch]||ch).join("")}
function gpNiceTicks(min,max,count){
  if(min===max){min-=1;max+=1}
  const span=max-min,step0=span/(count||5),mag=Math.pow(10,Math.floor(Math.log10(step0)));
  let step=mag;const norm=step0/mag;
  if(norm>=5)step=5*mag;else if(norm>=2)step=2*mag;else if(norm>=1)step=mag;
  const lo=Math.floor(min/step)*step,hi=Math.ceil(max/step)*step;
  const ticks=[];for(let v=lo;v<=hi+step*0.001;v+=step)ticks.push(Number(v.toPrecision(12)));
  return{ticks:ticks,step:step,min:lo,max:hi};
}
function gpSvgEsc(t){return String(t==null?"":t).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
function gpBuildSVG(cfg){
  const W=cfg.w||920,H=cfg.h||640;
  const bw=!!cfg.bw;
  const legendOn=cfg.legend&&cfg.series.length>0;
  const L=66,R=legendOn?132:20,T=46,B=56;
  const pw=W-L-R,ph=H-T-B;
  const logX=cfg.mode==="logx"||cfg.mode==="loglog",logY=cfg.mode==="logy"||cfg.mode==="loglog";
  let dropped=0;
  const allPts=[];
  cfg.series.forEach(sr=>sr.pts.forEach(p=>{if(isFinite(p.x)&&isFinite(p.y))allPts.push(p)}));
  let xMin=Infinity,xMax=-Infinity,yMin=Infinity,yMax=-Infinity;
  allPts.forEach(p=>{
    if(logX&&p.x<=0){dropped++;return}
    if(logY&&p.y<=0){dropped++;return}
    const xv=logX?Math.log10(p.x):p.x,yv=logY?Math.log10(p.y):p.y;
    if(xv<xMin)xMin=xv;if(xv>xMax)xMax=xv;if(yv<yMin)yMin=yv;if(yv>yMax)yMax=yv;
  });
  if(!allPts.length||!isFinite(xMin)){xMin=0;xMax=1;yMin=0;yMax=1}
  /* manual scale is given in data units */
  if(cfg.xMin!=null&&isFinite(cfg.xMin))xMin=logX?Math.log10(cfg.xMin):cfg.xMin;
  if(cfg.xMax!=null&&isFinite(cfg.xMax))xMax=logX?Math.log10(cfg.xMax):cfg.xMax;
  if(cfg.yMin!=null&&isFinite(cfg.yMin))yMin=logY?Math.log10(cfg.yMin):cfg.yMin;
  if(cfg.yMax!=null&&isFinite(cfg.yMax))yMax=logY?Math.log10(cfg.yMax):cfg.yMax;
  let xTicks,yTicks,xMinor=[],yMinor=[],xStep=1,yStep=1;
  if(logX){const lo=Math.floor(xMin),hi=Math.ceil(xMax);xMin=lo;xMax=hi;xTicks=[];for(let e=lo;e<=hi;e++)xTicks.push(e);for(let e=lo;e<hi;e++)for(let m=2;m<=9;m++)xMinor.push(e+Math.log10(m))}
  else{const t=gpNiceTicks(xMin,xMax,6);xTicks=t.ticks;xMin=t.min;xMax=t.max;xStep=t.step;const sub=cfg.graphPaper?10:5;for(let v=xMin+xStep/sub;v<xMax-1e-12;v+=xStep/sub)if(!xTicks.some(t2=>Math.abs(t2-v)<xStep*0.01))xMinor.push(v)}
  if(logY){const lo=Math.floor(yMin),hi=Math.ceil(yMax);yMin=lo;yMax=hi;yTicks=[];for(let e=lo;e<=hi;e++)yTicks.push(e);for(let e=lo;e<hi;e++)for(let m=2;m<=9;m++)yMinor.push(e+Math.log10(m))}
  else{const t=gpNiceTicks(yMin,yMax,6);yTicks=t.ticks;yMin=t.min;yMax=t.max;yStep=t.step;const sub=cfg.graphPaper?10:5;for(let v=yMin+yStep/sub;v<yMax-1e-12;v+=yStep/sub)if(!yTicks.some(t2=>Math.abs(t2-v)<yStep*0.01))yMinor.push(v)}
  if(xMax===xMin)xMax=xMin+1;if(yMax===yMin)yMax=yMin+1;
  const X=v=>L+( ( (logX?Math.log10(v):v) -xMin)/(xMax-xMin))*pw;
  const Y=v=>T+ph-(((logY?Math.log10(v):v)-yMin)/(yMax-yMin))*ph;
  const Xs=v=>L+((v-xMin)/(xMax-xMin))*pw, Ys=v=>T+ph-((v-yMin)/(yMax-yMin))*ph;
  const ink=bw?"#111111":"#1c1c1e",grid=bw?"#b9b9b9":"#cfcfd4",gridMin=cfg.graphPaper?(bw?"#d8d8d8":"#e3e3e8"):(bw?"#e2e2e2":"#ebebef");
  const dashes=["","7 4","2.5 3.5","10 3 2.5 3","5 3"];
  let out=[];
  out.push('<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+" "+H+'" font-family="Arial,Helvetica,sans-serif">');
  out.push('<rect x="0" y="0" width="'+W+'" height="'+H+'" fill="#ffffff"/>');
  out.push('<defs><clipPath id="plotclip"><rect x="'+L+'" y="'+T+'" width="'+pw+'" height="'+ph+'"/></clipPath></defs>');
  if(cfg.minorGrid!==false)xMinor.forEach(v=>out.push('<line x1="'+Xs(v).toFixed(1)+'" y1="'+T+'" x2="'+Xs(v).toFixed(1)+'" y2="'+(T+ph)+'" stroke="'+gridMin+'" stroke-width="0.6"/>'));
  if(cfg.minorGrid!==false)yMinor.forEach(v=>out.push('<line x1="'+L+'" y1="'+Ys(v).toFixed(1)+'" x2="'+(L+pw)+'" y2="'+Ys(v).toFixed(1)+'" stroke="'+gridMin+'" stroke-width="0.6"/>'));
  if(cfg.majorGrid!==false)xTicks.forEach(v=>out.push('<line x1="'+Xs(v).toFixed(1)+'" y1="'+T+'" x2="'+Xs(v).toFixed(1)+'" y2="'+(T+ph)+'" stroke="'+grid+'" stroke-width="0.9"/>'));
  if(cfg.majorGrid!==false)yTicks.forEach(v=>out.push('<line x1="'+L+'" y1="'+Ys(v).toFixed(1)+'" x2="'+(L+pw)+'" y2="'+Ys(v).toFixed(1)+'" stroke="'+grid+'" stroke-width="0.9"/>'));
  out.push('<rect x="'+L+'" y="'+T+'" width="'+pw+'" height="'+ph+'" fill="none" stroke="'+ink+'" stroke-width="1.4"/>');
  xTicks.forEach(v=>{const lbl=logX?("10"+gpSup(v)):gpFmt(v);out.push('<text x="'+Xs(v).toFixed(1)+'" y="'+(T+ph+20)+'" font-size="12.5" fill="'+ink+'" text-anchor="middle">'+gpSvgEsc(lbl)+"</text>")});
  yTicks.forEach(v=>{const lbl=logY?("10"+gpSup(v)):gpFmt(v);out.push('<text x="'+(L-8)+'" y="'+(Ys(v)+4).toFixed(1)+'" font-size="12.5" fill="'+ink+'" text-anchor="end">'+gpSvgEsc(lbl)+"</text>")});
  if(cfg.title)out.push('<text x="'+(L+pw/2)+'" y="28" font-size="17" font-weight="bold" fill="'+ink+'" text-anchor="middle">'+gpSvgEsc(cfg.title)+"</text>");
  if(cfg.xLabel)out.push('<text x="'+(L+pw/2)+'" y="'+(H-8)+'" font-size="13.5" fill="'+ink+'" text-anchor="middle">'+gpSvgEsc(cfg.xLabel)+"</text>");
  if(cfg.yLabel)out.push('<text x="18" y="'+(T+ph/2)+'" font-size="13.5" fill="'+ink+'" text-anchor="middle" transform="rotate(-90 18 '+(T+ph/2)+')">'+gpSvgEsc(cfg.yLabel)+"</text>");
  const seriesColors=["#1c1c1e","#2563eb","#b91c1c","#047857","#7c3aed","#b45309"];
  cfg.series.forEach((sr,si)=>{
    const col=bw?"#111111":(sr.color||seriesColors[si%seriesColors.length]);
    const dash=bw?dashes[si%dashes.length]:(sr.dash||"");
    const g=['<g clip-path="url(#plotclip)">'];
    const pts=sr.pts.filter(p=>isFinite(p.x)&&isFinite(p.y)&&(!logX||p.x>0)&&(!logY||p.y>0));
    if(sr.fit&&sr.fitLine){const f=sr.fitLine;const xa=Math.pow(10,xMin),xb=Math.pow(10,xMax);const x1=logX?xa:xMin,x2=logX?xb:xMax;const y1=f.m*x1+f.c,y2=f.m*x2+f.c;
      if(isFinite(y1)&&isFinite(y2))g.push('<line x1="'+X(x1).toFixed(1)+'" y1="'+Y(y1).toFixed(1)+'" x2="'+X(x2).toFixed(1)+'" y2="'+Y(y2).toFixed(1)+'" stroke="'+col+'" stroke-width="'+(cfg.lineWidth||1.8)+'" stroke-dasharray="8 4" opacity="0.85"/>')}
    if(sr.showLine&&pts.length>1)g.push('<polyline fill="none" stroke="'+col+'" stroke-width="'+(cfg.lineWidth||1.8)+'" '+(dash?'stroke-dasharray="'+dash+'" ':"")+'points="'+pts.map(p=>X(p.x).toFixed(1)+","+Y(p.y).toFixed(1)).join(" ")+'"/>');
    if(sr.errMode&&sr.errMode!=="none")pts.forEach(p=>{const e=sr.errMode==="const"?sr.errVal:(p.ye||0);if(!e||!isFinite(e))return;const yTop=p.y+e,yBot=p.y-e;if(logY&&(yTop<=0||yBot<=0))return;const cx=X(p.x),yt=Y(yTop),yb=Y(yBot);g.push('<line x1="'+cx.toFixed(1)+'" y1="'+yt.toFixed(1)+'" x2="'+cx.toFixed(1)+'" y2="'+yb.toFixed(1)+'" stroke="'+col+'" stroke-width="1.1"/><line x1="'+(cx-4)+'" y1="'+yt.toFixed(1)+'" x2="'+(cx+4)+'" y2="'+yt.toFixed(1)+'" stroke="'+col+'" stroke-width="1.1"/><line x1="'+(cx-4)+'" y1="'+yb.toFixed(1)+'" x2="'+(cx+4)+'" y2="'+yb.toFixed(1)+'" stroke="'+col+'" stroke-width="1.1"/>')});
    if(sr.showPoints!==false){const r=cfg.pointSize||4.5;
      pts.forEach(p=>{const cx=X(p.x),cy=Y(p.y);
        if(sr.style==="square")g.push('<rect x="'+(cx-r*0.85).toFixed(1)+'" y="'+(cy-r*0.85).toFixed(1)+'" width="'+(r*1.7).toFixed(1)+'" height="'+(r*1.7).toFixed(1)+'" fill="'+(bw?"#ffffff":col)+'" stroke="'+col+'" stroke-width="1.4"/>');
        else if(sr.style==="triangle")g.push('<polygon points="'+cx.toFixed(1)+","+(cy-r).toFixed(1)+" "+(cx-r).toFixed(1)+","+(cy+r*0.8).toFixed(1)+" "+(cx+r).toFixed(1)+","+(cy+r*0.8).toFixed(1)+'" fill="'+(bw?"#ffffff":col)+'" stroke="'+col+'" stroke-width="1.4"/>');
        else if(sr.style==="diamond")g.push('<polygon points="'+cx.toFixed(1)+","+(cy-r).toFixed(1)+" "+(cx+r).toFixed(1)+","+cy.toFixed(1)+" "+cx.toFixed(1)+","+(cy+r).toFixed(1)+" "+(cx-r).toFixed(1)+","+cy.toFixed(1)+'" fill="'+(bw?"#ffffff":col)+'" stroke="'+col+'" stroke-width="1.4"/>');
        else if(sr.style==="cross")g.push('<path d="M'+(cx-r).toFixed(1)+" "+cy.toFixed(1)+"H"+(cx+r).toFixed(1)+"M"+cx.toFixed(1)+" "+(cy-r).toFixed(1)+"V"+(cy+r).toFixed(1)+'" stroke="'+col+'" stroke-width="1.8"/>');
        else g.push('<circle cx="'+cx.toFixed(1)+'" cy="'+cy.toFixed(1)+'" r="'+r+'" fill="'+(bw?"#ffffff":col)+'" stroke="'+col+'" stroke-width="1.4"/>');
      });
    }
    g.push("</g>");
    out.push(g.join(""));
  });
  if(cfg.manual&&isFinite(cfg.manual.x1)){
    out.push('<g clip-path="url(#plotclip)"><line x1="'+X(cfg.manual.x1).toFixed(1)+'" y1="'+Y(cfg.manual.y1).toFixed(1)+'" x2="'+X(cfg.manual.x2).toFixed(1)+'" y2="'+Y(cfg.manual.y2).toFixed(1)+'" stroke="'+(bw?"#111111":"#b45309")+'" stroke-width="1.6" stroke-dasharray="3 3"/></g>');
  }
  if(legendOn){
    let ly=T+6;const lx=L+pw+14;
    out.push('<text x="'+lx+'" y="'+(ly+4)+'" font-size="12.5" font-weight="bold" fill="'+ink+'">Legend</text>');ly+=20;
    cfg.series.forEach((sr,si)=>{const col=bw?"#111111":(sr.color||seriesColors[si%seriesColors.length]);
      out.push('<circle cx="'+(lx+6)+'" cy="'+ly+'" r="4.5" fill="'+(bw?"#ffffff":col)+'" stroke="'+col+'" stroke-width="1.4"/><text x="'+(lx+16)+'" y="'+(ly+4)+'" font-size="12.5" fill="'+ink+'">'+gpSvgEsc(sr.name||("Series "+(si+1)))+"</text>");ly+=19;
      if(sr.fit&&sr.fitLine){out.push('<line x1="'+lx+'" y1="'+ly+'" x2="'+(lx+12)+'" y2="'+ly+'" stroke="'+col+'" stroke-width="1.8" stroke-dasharray="8 4"/><text x="'+(lx+16)+'" y="'+(ly+4)+'" font-size="12" fill="'+ink+'">Best fit</text>');ly+=19}
    });
  }
  out.push("</svg>");
  return{svg:out.join(""),dropped:dropped};
}
/*GRAPH-CORE-END*/
RENDER["graph-plotter"]=function(root){
  const MAXPTS=2000, MAXSERIES=5;
  const PALETTE=["#1c1c1e","#2563eb","#b91c1c","#047857","#7c3aed"];
  const SAMPLE=[["1","2.1"],["2","3.9"],["3","6.2"],["4","7.8"],["5","10.1"]];
  let series=[{name:"Series 1",color:PALETTE[0],style:"circle",rows:[["","",""],["","",""],["","",""],["","",""],["","",""]]}];
  let sel=0,showErr=false,lastSVG="",lastStats="",debounce=null;
  root.innerHTML=
  '<div class="panel"><h2>Step 1 · Name your axes</h2>'
  +'<div class="row"><div><label class="f">X-axis name (with unit)</label><input type="text" data-gp-xlab placeholder="e.g. Load (N)"></div>'
  +'<div><label class="f">Y-axis name (with unit)</label><input type="text" data-gp-ylab placeholder="e.g. Extension (mm)"></div></div>'
  +'<div class="status" data-status></div></div>'
  +'<div class="panel"><h2>Step 2 · Enter your readings</h2>'
  +'<div class="tablewrap"><table class="data"><thead><tr><th class="num">#</th><th data-gp-thx>X</th><th data-gp-thy>Y</th><th data-gp-therr class="hidden">Y error ±</th><th></th></tr></thead><tbody data-gp-tbody></tbody></table></div>'
  +'<div class="row" style="margin-top:8px"><button type="button" class="btn small" data-gp-addrow>+ Add row</button><button type="button" class="btn small" data-gp-add5>Add 5 rows</button><button type="button" class="btn small" data-gp-sample>Load sample data</button><button type="button" class="btn small danger" data-gp-clear>Clear all</button></div>'
  +'<h3>Paste or import data</h3>'
  +'<p class="kbd-note">Tip: you can also copy cells in Excel and paste them straight into the table above.</p>'
  +'<label class="f">Paste readings (X and Y per row, copied from Excel or a text file)</label><textarea data-gp-paste rows="3" placeholder="1&#9;2.1&#10;2&#9;3.9&#10;3&#9;6.2" aria-label="Paste readings"></textarea>'
  +'<div class="row" style="margin-top:6px"><button type="button" class="btn small" data-gp-loadpaste>Load pasted data</button><label class="checkline" style="padding:0"><input type="checkbox" data-gp-append> Add to existing readings instead of replacing</label></div>'
  +'<label class="f">Import a CSV or Excel file</label><input type="file" data-gp-import accept=".csv,.txt,.tsv,.xlsx,.xls" aria-label="Import CSV or Excel file">'
  +'</div>'
  +'<div class="panel"><h2>Step 3 · Your graph</h2>'
  +'<label class="checkline"><input type="checkbox" data-gp-fit checked> Draw best-fit line and show slope</label>'
  +'<div data-gp-preview style="margin-top:12px;overflow-x:auto"></div>'
  +'<div data-gp-results style="margin-top:10px"></div>'
  +'<h3>Save your graph</h3>'
  +'<div class="row"><button type="button" class="btn primary" data-gp-png>Download PNG</button><button type="button" class="btn" data-gp-pdf>Download PDF</button><button type="button" class="btn" data-gp-svg>Download SVG</button></div>'
  +'<div class="row" style="margin-top:8px"><button type="button" class="btn small" data-gp-csv>Readings as CSV</button><button type="button" class="btn small" data-gp-sum>Calculation summary (.txt)</button></div>'
  +'<div class="status" data-status2></div></div>'
  +'<div class="panel"><details class="help" style="margin-top:0"><summary>Advanced settings</summary>'
  +'<p class="kbd-note">Extra controls for log scales, error bars, more than one data series, transformed axes, detailed statistics and graph appearance. Most lab graphs do not need these.</p>'
  +'<h3>Graph title &amp; appearance</h3>'
  +'<label class="f">Graph title</label><input type="text" data-gp-title placeholder="e.g. Load vs Extension">'
  +'<div class="row"><div><label class="f">Point size</label><input type="range" data-gp-psize min="2.5" max="8" step="0.5" value="4.5" aria-label="Point size"></div><div><label class="f">Line thickness</label><input type="range" data-gp-lwidth min="1" max="4" step="0.25" value="1.8" aria-label="Line thickness"></div></div>'
  +'<label class="checkline"><input type="checkbox" data-gp-majorgrid checked> Major grid lines</label>'
  +'<label class="checkline"><input type="checkbox" data-gp-minorgrid checked> Minor grid lines</label>'
  +'<label class="checkline"><input type="checkbox" data-gp-paper checked> Graph paper grid (fine 10-division grid)</label>'
  +'<label class="checkline"><input type="checkbox" data-gp-legend> Show legend</label>'
  +'<label class="checkline"><input type="checkbox" data-gp-bw> Black-and-white printing mode</label>'
  +'<h3>Data series</h3>'
  +'<div class="row"><div><label class="f">Series being edited in Step 2</label><select data-gp-seriessel aria-label="Select series"></select></div>'
  +'<div><label class="f">Series name</label><input type="text" data-gp-sname></div>'
  +'<div><label class="f">Colour</label><input type="color" data-gp-scolor value="#1c1c1e" aria-label="Series colour"></div>'
  +'<div><label class="f">Point style</label><select data-gp-sstyle aria-label="Point style"><option value="circle">Circle</option><option value="square">Square</option><option value="triangle">Triangle</option><option value="diamond">Diamond</option><option value="cross">Cross</option></select></div></div>'
  +'<div class="row" style="margin-top:8px"><button type="button" class="btn small" data-gp-addseries>Add series</button><button type="button" class="btn small danger" data-gp-delseries>Delete series</button></div>'
  +'<label class="checkline"><input type="checkbox" data-gp-showerr> Show Y-error column in the readings table</label>'
  +'<h3>Transformed axes</h3>'
  +'<div class="row"><div><label class="f">Plot X as</label><select data-gp-fx aria-label="X transform"><option value="x">X</option><option value="logx">log₁₀ X</option><option value="lnx">ln X</option><option value="x2">X²</option><option value="invx">1/X</option></select></div>'
  +'<div><label class="f">Plot Y as</label><select data-gp-fy aria-label="Y transform"><option value="y">Y</option><option value="logy">log₁₀ Y</option><option value="lny">ln Y</option><option value="y2">Y²</option><option value="invy">1/Y</option></select></div></div>'
  +'<h3>Graph type &amp; axis scale</h3>'
  +'<div class="row"><div><label class="f">Graph type</label><select data-gp-type aria-label="Graph type"><option value="scatter">Scatter (points only)</option><option value="line">Line (join the points)</option><option value="scatter-line">Scatter + line</option></select></div>'
  +'<div><label class="f">Axis scale</label><select data-gp-mode aria-label="Axis scale"><option value="linear">Linear</option><option value="logy">Semi-log (log Y)</option><option value="logx">Semi-log (log X)</option><option value="loglog">Log–log</option></select></div></div>'
  +'<div class="row"><div><label class="f">X min (blank = automatic)</label><input type="number" step="any" inputmode="decimal" data-gp-xmin></div><div><label class="f">X max</label><input type="number" step="any" inputmode="decimal" data-gp-xmax></div><div><label class="f">Y min</label><input type="number" step="any" inputmode="decimal" data-gp-ymin></div><div><label class="f">Y max</label><input type="number" step="any" inputmode="decimal" data-gp-ymax></div></div>'
  +'<h3>Error bars</h3>'
  +'<div class="row"><div><label class="f">Error bars</label><select data-gp-errmode aria-label="Error bars"><option value="none">None</option><option value="const">Same ± for all points</option><option value="column">From Y-error column</option></select></div>'
  +'<div><label class="f">± value (same-for-all mode)</label><input type="number" step="any" inputmode="decimal" data-gp-errval placeholder="e.g. 0.2"></div></div>'
  +'<h3>Fit options &amp; statistics</h3>'
  +'<label class="checkline"><input type="checkbox" data-gp-origin> Fit through origin (0, 0)</label>'
  +'<div class="row"><div><label class="f">Manual slope — two point numbers in the selected series</label><input type="text" data-gp-manual placeholder="e.g. 1 and 4 — leave blank for none"></div></div>'
  +'<div data-gp-advstats style="margin-top:8px"></div>'
  +'</details></div>';
  const s=root.querySelector("[data-status]"),s2=root.querySelector("[data-status2]");
  const q=a=>root.querySelector("[data-gp-"+a+"]");
  const numOrNull=v=>{if(v===""||v==null)return null;const n=parseFloat(v);return isFinite(n)?n:null};
  onToolCleanup(()=>{if(debounce)clearTimeout(debounce)});
  function cur(){return series[sel]}
  function renderSeriesSel(){
    q("seriessel").innerHTML=series.map((sr,i)=>'<option value="'+i+'"'+(i===sel?" selected":"")+'>'+esc(sr.name||("Series "+(i+1)))+'</option>').join("");
    q("sname").value=cur().name;q("scolor").value=cur().color;q("sstyle").value=cur().style;
  }
  function renderTableHeads(){
    q("thx").textContent=q("xlab").value.trim()||"X";
    q("thy").textContent=q("ylab").value.trim()||"Y";
    q("therr").classList.toggle("hidden",!showErr);
  }
  function renderTable(){
    renderTableHeads();
    q("tbody").innerHTML=cur().rows.map((r,i)=>'<tr><td class="num">'+(i+1)+'</td><td><input type="number" step="any" inputmode="decimal" data-gp-x="'+i+'" value="'+esc(r[0])+'" aria-label="X value row '+(i+1)+'"></td><td><input type="number" step="any" inputmode="decimal" data-gp-y="'+i+'" value="'+esc(r[1])+'" aria-label="Y value row '+(i+1)+'"></td>'+(showErr?'<td><input type="number" step="any" inputmode="decimal" data-gp-ye="'+i+'" value="'+esc(r[2])+'" aria-label="Y error row '+(i+1)+'"></td>':"")+'<td><button type="button" class="btn small danger" data-gp-delrow="'+i+'" aria-label="Remove row '+(i+1)+'">✕</button></td></tr>').join("");
    a11yFix(q("tbody"));
  }
  function plottedSeries(){
    const fx=GP_TRANSFORMS[q("fx").value],fy=GP_TRANSFORMS_Y[q("fy").value];
    const type=q("type").value,origin=q("origin").checked,errMode=q("errmode").value,errVal=parseFloat(q("errval").value)||0;
    let total=0,truncated=false,invalid=0;
    const out=series.map(sr=>{
      const pts=[];
      sr.rows.forEach(r=>{
        const x=parseFloat(r[0]),y=parseFloat(r[1]);
        if(!isFinite(x)||!isFinite(y)){if(r[0]!==""||r[1]!=="")invalid++;return}
        const px=fx.fn(x),py=fy.fn(y);
        if(!isFinite(px)||!isFinite(py)){invalid++;return}
        if(total>=MAXPTS){truncated=true;return}
        total++;
        const ye=parseFloat(r[2]);
        pts.push({x:px,y:py,ye:isFinite(ye)?Math.abs(ye):undefined,rawX:x,rawY:y,rawYe:isFinite(ye)?ye:undefined});
      });
      /* error bars in transformed space are approximated from the raw ±
         only for the identity transform; for other transforms use the
         raw error scaled by the local derivative-free fallback: the raw
         value itself when transform is identity, else undefined unless
         constant mode (constant is already in plotted units). */
      pts.forEach(p=>{if(q("fy").value!=="y")p.ye=undefined});
      const wantFit=q("fit").checked;
      const reg=wantFit?gpRegress(pts,origin):null;
      return{name:sr.name,color:sr.color,style:sr.style,pts:pts,
        showLine:type==="line"||type==="scatter-line",
        showPoints:type!=="line",
        fit:wantFit&&!!reg,fitLine:reg?{m:reg.slope,c:reg.intercept}:null,reg:reg,
        errMode:errMode,errVal:errVal};
    });
    return{out: out,truncated:truncated,invalid:invalid,total:total};
  }
  function renderGraph(){
    const P=plottedSeries();
    const manualTxt=q("manual").value;
    let manual=null,manualSlope=null;
    const mm=manualTxt.match(/(\d+)\D+(\d+)/);
    if(mm&&P.out[sel]&&P.out[sel].pts.length){
      const p1=P.out[sel].pts[+mm[1]-1],p2=P.out[sel].pts[+mm[2]-1];
      if(p1&&p2&&p1!==p2){manual={x1:p1.x,y1:p1.y,x2:p2.x,y2:p2.y};if(p2.x!==p1.x)manualSlope=(p2.y-p1.y)/(p2.x-p1.x)}
    }
    const cfg={w:920,h:640,title:q("title").value,xLabel:q("xlab").value,yLabel:q("ylab").value,
      mode:q("mode").value,majorGrid:q("majorgrid").checked,minorGrid:q("minorgrid").checked,graphPaper:q("paper").checked,
      legend:q("legend").checked,bw:q("bw").checked,pointSize:parseFloat(q("psize").value),lineWidth:parseFloat(q("lwidth").value),
      xMin:numOrNull(q("xmin").value),xMax:numOrNull(q("xmax").value),yMin:numOrNull(q("ymin").value),yMax:numOrNull(q("ymax").value),
      series:P.out,manual:manual};
    const res=gpBuildSVG(cfg);
    lastSVG=res.svg;
    q("preview").innerHTML=res.svg.replace('<svg ','<svg style="max-width:100%;height:auto" ');
    const fxL=GP_TRANSFORMS[q("fx").value].label,fyL=GP_TRANSFORMS_Y[q("fy").value].label;
    const fitOn=q("fit").checked;
    let resHtml="",advHtml="",lines=["GRAPH PLOTTER — SUMMARY","Title: "+(cfg.title||"(untitled)"),"Plotted: "+fxL+" vs "+fyL+" · scale: "+cfg.mode];
    P.out.forEach((sr,i)=>{
      lines.push("",sr.name+": "+sr.pts.length+" points");
      if(fitOn){
        if(sr.reg){const r=sr.reg;
          resHtml+='<p style="margin:4px 0"><b>'+esc(sr.name)+'</b> · '+sr.pts.length+' points<br>Slope <b>'+esc(gpFmt(r.slope))+'</b> · Intercept <b>'+esc(gpFmt(r.intercept))+'</b><br><span style="font-size:16.5px">Equation: <b>y = '+esc(gpFmt(r.slope))+"x "+(r.intercept<0?"− "+esc(gpFmt(Math.abs(r.intercept))):"+ "+esc(gpFmt(r.intercept)))+'</b></span></p>';
          advHtml+='<p style="margin:4px 0"><b>'+esc(sr.name)+'</b>: R² <b>'+esc(gpFmt(r.r2))+'</b>'+(isFinite(r.r)?' · correlation r <b>'+esc(gpFmt(r.r))+"</b>":"")+(r.origin?" · (fit through origin)":"")+"</p>";
          lines.push("Slope = "+gpFmt(r.slope)+", Intercept = "+gpFmt(r.intercept)+", Equation: y = "+gpFmt(r.slope)+"x + "+gpFmt(r.intercept)+", R² = "+gpFmt(r.r2)+", r = "+gpFmt(r.r)+(r.origin?" (through origin)":""));
        }else{
          resHtml+='<p style="margin:4px 0"><b>'+esc(sr.name)+'</b> · '+sr.pts.length+' points — add at least 2 readings to get the slope and equation.</p>';
        }
      }else{
        resHtml+='<p style="margin:4px 0"><b>'+esc(sr.name)+'</b> · '+sr.pts.length+' points plotted. Turn on the best-fit line to see the slope and equation.</p>';
      }
    });
    if(!P.total)resHtml='<p class="empty-note">Enter at least two readings in Step 2 and your graph, slope and equation will appear here automatically.</p>';
    if(manualSlope!=null){advHtml+='<p style="margin:4px 0">Manual slope between points '+esc(mm[1])+" and "+esc(mm[2])+': <b>'+esc(gpFmt(manualSlope))+"</b></p>";lines.push("Manual slope (points "+mm[1]+"–"+mm[2]+") = "+gpFmt(manualSlope))}
    if(res.dropped)advHtml+='<p class="kbd-note">'+res.dropped+' point(s) cannot be shown on a log axis (value ≤ 0) and were skipped.</p>';
    if(P.invalid)advHtml+='<p class="kbd-note">'+P.invalid+' row(s) were incomplete or invalid for the chosen transform and were skipped.</p>';
    if(P.truncated)advHtml+='<p class="kbd-note">Point limit reached — only the first '+MAXPTS+' points are plotted, to keep the graph fast on low-memory phones.</p>';
    q("results").innerHTML=resHtml;
    q("advstats").innerHTML=advHtml?("<h4 style=\"margin:6px 0 2px\">Regression statistics</h4>"+advHtml):"";
    lastStats=lines.join("\n");
  }
  function scheduleRender(){if(debounce)clearTimeout(debounce);debounce=setTimeout(renderGraph,250)}
  /* data events */
  q("tbody").addEventListener("input",e=>{
    const t=e.target;const r=cur().rows;
    if(t.hasAttribute("data-gp-x"))r[+t.dataset.gpX][0]=t.value;
    else if(t.hasAttribute("data-gp-y"))r[+t.dataset.gpY][1]=t.value;
    else if(t.hasAttribute("data-gp-ye"))r[+t.dataset.gpYe][2]=t.value;
    else return;
    scheduleRender();
  });
  q("tbody").addEventListener("paste",e=>{
    const cd=e.clipboardData||window.clipboardData;if(!cd)return;
    const text=cd.getData("text")||"";
    if(!/[\t\n]/.test(text))return; /* single value: normal paste */
    const rows=gpParseText(text);
    if(!rows.length)return;
    e.preventDefault();
    const t=e.target;let start=0;
    if(t.hasAttribute("data-gp-x"))start=+t.dataset.gpX;
    else if(t.hasAttribute("data-gp-y"))start=+t.dataset.gpY;
    else if(t.hasAttribute("data-gp-ye"))start=+t.dataset.gpYe;
    const r=cur().rows;
    rows.forEach((nr,i)=>{
      const idx=start+i;
      while(r.length<=idx)r.push(["","",""]);
      r[idx]=[String(nr[0]),String(nr[1]),nr.length>2?String(nr[2]):(r[idx][2]||"")];
    });
    renderTable();renderGraph();
    statusBox(s,"ok",rows.length+" rows pasted into the table.");
  });
  q("tbody").addEventListener("click",e=>{
    const b=e.target.closest("[data-gp-delrow]");if(!b)return;
    cur().rows.splice(+b.dataset.gpDelrow,1);if(!cur().rows.length)cur().rows.push(["","",""]);
    renderTable();renderGraph();
  });
  q("addrow").addEventListener("click",()=>{cur().rows.push(["","",""]);renderTable()});
  q("add5").addEventListener("click",()=>{for(let i=0;i<5;i++)cur().rows.push(["","",""]);renderTable()});
  q("sample").addEventListener("click",()=>{
    cur().rows=SAMPLE.map(r=>[r[0],r[1],""]);
    if(!q("xlab").value)q("xlab").value="Load (N)";
    if(!q("ylab").value)q("ylab").value="Extension (mm)";
    renderTable();renderGraph();
    statusBox(s,"ok","Sample data loaded — change the numbers to see the graph update.");
  });
  q("clear").addEventListener("click",()=>{
    cur().rows=[["","",""],["","",""],["","",""],["","",""],["","",""]];
    q("paste").value="";
    renderTable();renderGraph();
    statusBox(s,"ok","Readings cleared. Your axis names are kept.");
  });
  q("seriessel").addEventListener("change",()=>{sel=+q("seriessel").value;renderSeriesSel();renderTable();renderGraph()});
  q("sname").addEventListener("input",()=>{cur().name=q("sname").value;renderSeriesSel();q("sname").focus();scheduleRender()});
  q("scolor").addEventListener("input",()=>{cur().color=q("scolor").value;scheduleRender()});
  q("sstyle").addEventListener("change",()=>{cur().style=q("sstyle").value;renderGraph()});
  q("showerr").addEventListener("change",()=>{showErr=q("showerr").checked;renderTable()});
  q("addseries").addEventListener("click",()=>{
    if(series.length>=MAXSERIES){statusBox(s,"info","Up to "+MAXSERIES+" series are supported.");return}
    series.push({name:"Series "+(series.length+1),color:PALETTE[series.length%PALETTE.length],style:"circle",rows:[["","",""],["","",""],["","",""]]});
    sel=series.length-1;renderSeriesSel();renderTable();renderGraph();
  });
  q("delseries").addEventListener("click",()=>{
    if(series.length<=1){statusBox(s,"info","At least one series is needed.");return}
    series.splice(sel,1);sel=0;renderSeriesSel();renderTable();renderGraph();
  });
  q("loadpaste").addEventListener("click",()=>{
    const rows=gpParseText(q("paste").value);
    if(!rows.length){statusBox(s,"err","No numeric rows found in the pasted text.");return}
    const mapped=rows.map(r=>[String(r[0]),String(r[1]),r.length>2?String(r[2]):""]);
    if(q("append").checked)cur().rows=cur().rows.filter(r=>r[0]!==""||r[1]!=="").concat(mapped);
    else cur().rows=mapped;
    renderTable();renderGraph();
    statusBox(s,"ok",rows.length+" rows loaded into "+esc(cur().name)+".");
  });
  q("import").addEventListener("change",async()=>{
    const f=q("import").files[0];if(!f)return;
    try{
      let rows=[];
      if(/\.xlsx?$/i.test(f.name)){await libXLSX();const wb=parseWorkbook(await readBuf(f));rows=sheetAOA(wb).map(r=>[numOrNull(cellStr(r[0])),numOrNull(cellStr(r[1])),numOrNull(cellStr(r[2]))]).filter(r=>r[0]!=null&&r[1]!=null)}
      else rows=gpParseText(await f.text());
      if(!rows.length){statusBox(s,"err","No numeric X–Y rows found in that file.");return}
      cur().rows=rows.map(r=>[String(r[0]),String(r[1]),r.length>2&&r[2]!=null?String(r[2]):""]);
      renderTable();renderGraph();
      statusBox(s,"ok","Imported "+rows.length+" rows from "+esc(f.name)+".");
    }catch(e){statusBox(s,"err","Import failed: "+esc(e.message||e))}
    q("import").value="";
  });
  ["fx","fy","errmode","type","mode"].forEach(k=>q(k).addEventListener("change",renderGraph));
  ["errval","title","manual"].forEach(k=>q(k).addEventListener("input",scheduleRender));
  ["xlab","ylab"].forEach(k=>q(k).addEventListener("input",()=>{renderTableHeads();scheduleRender()}));
  ["xmin","xmax","ymin","ymax"].forEach(k=>q(k).addEventListener("input",scheduleRender));
  ["majorgrid","minorgrid","paper","legend","bw","origin","fit"].forEach(k=>q(k).addEventListener("change",renderGraph));
  ["psize","lwidth"].forEach(k=>q(k).addEventListener("input",scheduleRender));
  /* exports */
  function svgPng(scale){
    return new Promise((res,rej)=>{
      const blob=new Blob([lastSVG],{type:"image/svg+xml;charset=utf-8"});
      const url=URL.createObjectURL(blob);const img=new Image();
      img.onload=()=>{const cv=document.createElement("canvas");cv.width=920*scale;cv.height=640*scale;const ctx=cv.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,cv.width,cv.height);ctx.drawImage(img,0,0,cv.width,cv.height);URL.revokeObjectURL(url);const du=cv.toDataURL("image/png");releaseCanvas(cv);res(du)};
      img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error("Could not rasterise the graph"))};
      img.src=url;
    });
  }
  function dataUrlBlob(du){const b64=du.split(",")[1];const bin=atob(b64);const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return new Blob([u],{type:"image/png"})}
  q("svg").addEventListener("click",()=>{download(new Blob([lastSVG],{type:"image/svg+xml"}),smartName("Graph","svg"));statusBox(s2,"ok","SVG downloaded — it stays sharp at any size.")});
  q("png").addEventListener("click",async()=>{try{const du=await svgPng(3);download(dataUrlBlob(du),smartName("Graph","png"));statusBox(s2,"ok","PNG downloaded at 2760 × 1920 px.")}catch(e){statusBox(s2,"err",esc(e.message||e))}});
  q("pdf").addEventListener("click",async()=>{
    const hv=beginHeavy("graph-pdf");if(!hv){statusBox(s2,"info","Another heavy task is already running — wait for it to finish first.");return}
    const prog=createProgress(s2);prog.start({total:1,unit:"files",stage:"Building the graph PDF…",cancellable:false});
    try{
      const du=await svgPng(2);
      await libPdfLib();const doc=await PDFDocument.create();
      const page=doc.addPage([841.89,595.28]); /* A4 landscape */
      const img=await doc.embedPng(await dataUrlBlob(du).arrayBuffer());
      page.drawImage(img,{x:28,y:28,width:841.89-56,height:595.28-56});
      const bytes=await doc.save({useObjectStreams:true});
      prog.done();download(new Blob([bytes],{type:"application/pdf"}),smartName("Graph","pdf"));
      statusBox(s2,"ok","Graph PDF downloaded (A4 landscape).");
    }catch(e){prog.fail();statusBox(s2,"err","PDF export failed: "+esc(e.message||e))}
    endHeavy(hv);
  });
  q("csv").addEventListener("click",()=>{
    const fxL=GP_TRANSFORMS[q("fx").value].label,fyL=GP_TRANSFORMS_Y[q("fy").value].label;
    const rows=[["Series","X","Y","Y error",fxL,fyL]];
    const P=plottedSeries();
    P.out.forEach(sr=>{sr.pts.forEach(p=>{rows.push([sr.name,p.rawX,p.rawY,p.rawYe==null?"":p.rawYe,p.x,p.y])})});
    download(new Blob([aoaToCsv(rows)],{type:"text/csv"}),smartName("Graph_Table","csv"));
    statusBox(s2,"ok","Readings downloaded as CSV (raw values plus the plotted, transformed columns).");
  });
  q("sum").addEventListener("click",()=>{download(new Blob([lastStats],{type:"text/plain"}),smartName("Graph_Summary","txt"));statusBox(s2,"ok","Calculation summary downloaded.")});
  renderSeriesSel();renderTable();renderGraph();
};
