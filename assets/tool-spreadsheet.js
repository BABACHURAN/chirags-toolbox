"use strict";
/* Lazy tool module — Spreadsheet utilities (v1.2.6: extracted verbatim
   from index.html; no behaviour change). Excel / CSV Analyzer,
   Duplicate Row Finder, Missing Value Finder, Compare Two Files,
   Excel to PDF and the TAG_BAG Generator. Loaded on demand by
   openTool() via TOOL_MODULES; shares the app globals (RENDER,
   loadTableUI, loadHandoff, helpers, library loaders) defined by
   index.html. No framework, no build step. */
/* ============ Analyzer ============ */
RENDER["analyzer"]=function(root){
  const {st}=loadTableUI(root);
  const body=root.querySelector("[data-body]");
  st.onLoad=()=>{
    const stats=colStats(st.rows);
    let h='<div class="statgrid"><div class="stat"><b>'+Math.max(0,st.rows.length-1)+'</b><span>data rows</span></div><div class="stat"><b>'+stats.length+'</b><span>columns</span></div><div class="stat"><b>'+stats.reduce((a,s)=>a+s.blanks,0)+'</b><span>blank cells</span></div><div class="stat"><b>'+stats.reduce((a,s)=>a+(s.outliers?s.outliers.length:0),0)+'</b><span>outlier cells</span></div></div>';
    h+='<div class="tablewrap"><table class="data"><thead><tr><th>Column</th><th>Type</th><th class="num">Blanks</th><th class="num">Unique</th><th class="num">Sum</th><th class="num">Average</th><th class="num">Min</th><th class="num">Max</th><th>Outlier rows</th></tr></thead><tbody>';
    stats.forEach(s=>{h+='<tr><td><b>'+esc(s.name)+'</b></td><td>'+s.type+'</td><td class="num">'+s.blanks+'</td><td class="num">'+s.unique+'</td><td class="num">'+fmtNum(s.sum)+'</td><td class="num">'+fmtNum(s.avg)+'</td><td class="num">'+fmtNum(s.min)+'</td><td class="num">'+fmtNum(s.max)+'</td><td>'+(s.outliers&&s.outliers.length?esc(s.outliers.slice(0,15).join(", "))+(s.outliers.length>15?" … ("+s.outliers.length+" total)":""):"—")+'</td></tr>'});
    h+='</tbody></table></div><div style="margin-top:14px"><button class="btn primary" data-dl>Download analysis report (CSV)</button></div>';
    body.innerHTML=h;
    body.querySelector("[data-dl]").addEventListener("click",()=>{
      const rep=[["Column","Type","Blank cells","Unique values","Sum","Average","Min","Max","Outlier rows (sheet row numbers)"]];
      stats.forEach(s=>rep.push([s.name,s.type,s.blanks,s.unique,s.sum??"",s.avg??"",s.min??"",s.max??"",s.outliers?s.outliers.join(" "):""]));
      download(new Blob([aoaToCsv(rep)],{type:"text/csv"}),smartName("Analysis_Report","csv"));
    });
  };
  const hf=takeHandoff("analyzer");if(hf)loadHandoff(root,hf);
};


/* ============ Duplicates ============ */
RENDER["duplicates"]=function(root){
  const {st}=loadTableUI(root);
  const body=root.querySelector("[data-body]");
  st.onLoad=()=>{
    const groups=new Map();
    st.rows.forEach((r,i)=>{const k=JSON.stringify(r.map(cellStr));if(!groups.has(k))groups.set(k,[]);groups.get(k).push(i)});
    const dups=[...groups.values()].filter(g=>g.length>1);
    const dupRows=dups.reduce((a,g)=>a+g.length-1,0);
    let h='<div class="statgrid"><div class="stat"><b>'+dups.length+'</b><span>duplicate groups</span></div><div class="stat"><b>'+dupRows+'</b><span>extra copies</span></div><div class="stat"><b>'+Math.max(0,st.rows.length-1-dupRows)+'</b><span>rows after cleaning</span></div></div>';
    if(dups.length){
      h+='<div class="tablewrap"><table class="data"><thead><tr><th>Copies</th><th>Sheet rows</th><th>Row content</th></tr></thead><tbody>';
      dups.slice(0,60).forEach(g=>{h+='<tr><td class="num">'+g.length+'</td><td>'+g.map(i=>i+1).join(", ")+'</td><td>'+esc(st.rows[g[0]].map(cellStr).join(" · ").slice(0,220))+'</td></tr>'});
      h+='</tbody></table></div>';if(dups.length>60)h+='<p class="kbd-note">Showing first 60 groups — the downloads contain everything.</p>';
    } else h+='<p class="empty-note">No exact duplicate rows found.</p>';
    h+='<div class="row" style="margin-top:14px"><button class="btn primary" data-clean>Download cleaned file (.xlsx)</button><button class="btn" data-rep>Download duplicates report (CSV)</button></div>';
    body.innerHTML=h;
    body.querySelector("[data-clean]").addEventListener("click",()=>{
      const seen=new Set();const cleaned=st.rows.filter(r=>{const k=JSON.stringify(r.map(cellStr));if(seen.has(k))return false;seen.add(k);return true});
      download(xlsxBlobFromAOA(cleaned,"Cleaned"),smartName("Cleaned_No_Duplicates","xlsx"));
    });
    body.querySelector("[data-rep]").addEventListener("click",()=>{
      const rep=[["Copies","Sheet rows","Row content"]];dups.forEach(g=>rep.push([g.length,g.map(i=>i+1).join(" "),st.rows[g[0]].map(cellStr).join(" | ")]));
      download(new Blob([aoaToCsv(rep)],{type:"text/csv"}),smartName("Duplicates_Report","csv"));
    });
  };
  const hf=takeHandoff("duplicates");if(hf)loadHandoff(root,hf);
};

/* ============ Missing values ============ */
RENDER["missing"]=function(root){
  const {st}=loadTableUI(root);
  const body=root.querySelector("[data-body]");
  st.onLoad=()=>{
    /* AUD-010: an empty sheet has no header row — st.rows[0] is undefined
       and the old code crashed on .map (and row counts elsewhere went
       negative). Show an honest empty state instead. */
    if(!st.rows||!st.rows.length){body.innerHTML='<p class="empty-note">This sheet is empty — there are no rows to check.</p>';return}
    const head=st.rows[0].map((h,i)=>isBlank(h)?"Column "+(i+1):String(h));
    const perCol=head.map(()=>0);const badRows=[];
    for(let r=1;r<st.rows.length;r++){const miss=[];for(let c=0;c<head.length;c++){if(isBlank(st.rows[r][c])){perCol[c]++;miss.push(head[c])}}if(miss.length)badRows.push({row:r+1,miss})}
    let h='<div class="statgrid"><div class="stat"><b>'+perCol.reduce((a,b)=>a+b,0)+'</b><span>blank cells</span></div><div class="stat"><b>'+badRows.length+'</b><span>rows with blanks</span></div><div class="stat"><b>'+Math.max(0,st.rows.length-1-badRows.length)+'</b><span>complete rows</span></div></div>';
    h+='<div class="tablewrap"><table class="data"><thead><tr><th>Column</th><th class="num">Blank cells</th></tr></thead><tbody>';
    head.forEach((n,i)=>{h+='<tr><td>'+esc(n)+'</td><td class="num">'+(perCol[i]?'<span class="badge miss">'+perCol[i]+'</span>':"0")+'</td></tr>'});
    h+='</tbody></table></div>';
    if(badRows.length){h+='<h3>Rows with blanks</h3><div class="tablewrap" style="max-height:300px;overflow:auto"><table class="data"><thead><tr><th>Sheet row</th><th>Missing columns</th></tr></thead><tbody>';
      badRows.slice(0,200).forEach(b=>{h+='<tr><td class="num">'+b.row+'</td><td>'+esc(b.miss.join(", "))+'</td></tr>'});
      h+='</tbody></table></div>';if(badRows.length>200)h+='<p class="kbd-note">Showing first 200 — the report contains all rows.</p>'}
    h+='<div class="row" style="margin-top:14px"><button class="btn primary" data-clean>Download complete rows only (.xlsx)</button><button class="btn" data-rep>Download missing-value report (CSV)</button></div>';
    body.innerHTML=h;
    body.querySelector("[data-clean]").addEventListener("click",()=>{
      const bad=new Set(badRows.map(b=>b.row-1));const cleaned=st.rows.filter((r,i)=>i===0||!bad.has(i));
      download(xlsxBlobFromAOA(cleaned,"Complete rows"),smartName("Complete_Rows_Only","xlsx"));
    });
    body.querySelector("[data-rep]").addEventListener("click",()=>{
      const rep=[["Sheet row","Missing columns"]];badRows.forEach(b=>rep.push([b.row,b.miss.join("; ")]));
      download(new Blob([aoaToCsv(rep)],{type:"text/csv"}),smartName("Missing_Values_Report","csv"));
    });
  };
  const hf=takeHandoff("missing");if(hf)loadHandoff(root,hf);
};

/* ============ Compare ============ */
RENDER["compare"]=function(root){
  root.innerHTML='<div class="panel"><h2>File A (older)</h2>'+pickPanelHTML(".xlsx,.xls,.csv,.txt","Choose file A")
    +'<h2 style="margin-top:20px">File B (newer)</h2><div data-pick2>'+pickPanelHTML(".xlsx,.xls,.csv,.txt","Choose file B")+'</div>'
    +'<div style="margin-top:16px"><button class="btn primary block" data-go disabled>Compare files</button></div><div class="status" data-status></div><div data-body></div></div>';
  let A=null,B=null;const s=root.querySelector("[data-status]"),go=root.querySelector("[data-go]");
  const upd=()=>{go.disabled=!(A&&B)};
  /* AUD-001: the files are only READ when Compare is tapped — a deferred
     read of the original picker Files, which Android can refuse with
     NotReadableError once the picker is gone. Snapshot each file's bytes
     into memory at selection time (the v1.2.1 pattern); the comparison
     then always reads the snapshot. */
  wirePick(root,async f=>{A=await snapshotFile(f).catch(()=>f);upd()});
  const p2=root.querySelector("[data-pick2]");wirePick(p2,async f=>{B=await snapshotFile(f).catch(()=>f);upd()});
  async function toRows(f){
    if(/\.(txt)$/i.test(f.name)){const t=await f.text();return t.split(/\r?\n/).map(l=>[l])}
    await libXLSX();const wb=parseWorkbook(await readBuf(f));return sheetAOA(wb);
  }
  go.addEventListener("click",async()=>{
    try{
      const ra=await toRows(A),rb=await toRows(B);
      const maxR=Math.max(ra.length,rb.length),maxC=Math.max(ra[0]?ra[0].length:0,rb[0]?rb[0].length:0);
      let same=0,changed=[],added=[],removed=[];
      for(let r=0;r<maxR;r++){
        const a=ra[r],b=rb[r];
        if(a&&!b){removed.push(r);continue} if(!a&&b){added.push(r);continue}
        const diffs=[];for(let c=0;c<maxC;c++){const av=cellStr(a[c]),bv=cellStr(b[c]);if(av!==bv)diffs.push({c,av,bv})}
        if(diffs.length)changed.push({r,diffs});else same++;
      }
      const head=ra[0]||rb[0]||[];
      let h='<div class="statgrid"><div class="stat"><b>'+same+'</b><span>identical rows</span></div><div class="stat"><b>'+changed.length+'</b><span>changed rows</span></div><div class="stat"><b>'+added.length+'</b><span>rows only in B</span></div><div class="stat"><b>'+removed.length+'</b><span>rows only in A</span></div></div>';
      h+='<div class="tablewrap" style="max-height:380px;overflow:auto"><table class="data"><thead><tr><th>Row</th><th>Status</th><th>Details</th></tr></thead><tbody>';
      const detailRows=[];
      changed.slice(0,200).forEach(ch=>{const d=ch.diffs.map(x=>esc(cellStr(head[x.c])||("Col "+(x.c+1)))+": “"+esc(x.av)+"” → “"+esc(x.bv)+"”").join("<br>");h+='<tr><td class="num">'+(ch.r+1)+'</td><td><span class="badge miss">Changed</span></td><td>'+d+'</td></tr>';detailRows.push([ch.r+1,"Changed",ch.diffs.map(x=>(cellStr(head[x.c])||("Col "+(x.c+1)))+": "+x.av+" -> "+x.bv).join("; ")])});
      added.slice(0,200).forEach(r=>{h+='<tr><td class="num">'+(r+1)+'</td><td><span class="badge okb">Only in B</span></td><td>'+esc(rb[r].map(cellStr).join(" · ").slice(0,200))+'</td></tr>';detailRows.push([r+1,"Only in B",rb[r].map(cellStr).join(" | ")])});
      removed.slice(0,200).forEach(r=>{h+='<tr><td class="num">'+(r+1)+'</td><td><span class="badge miss">Only in A</span></td><td>'+esc(ra[r].map(cellStr).join(" · ").slice(0,200))+'</td></tr>';detailRows.push([r+1,"Only in A",ra[r].map(cellStr).join(" | ")])});
      h+='</tbody></table></div><div style="margin-top:14px"><button class="btn primary" data-dl>Download full diff report (CSV)</button></div>';
      root.querySelector("[data-body]").innerHTML=h;
      root.querySelector("[data-dl]").addEventListener("click",()=>{
        const rep=[["Row","Status","Details"]];changed.forEach(ch=>rep.push([ch.r+1,"Changed",ch.diffs.map(x=>(cellStr(head[x.c])||("Col "+(x.c+1)))+": "+x.av+" -> "+x.bv).join("; ")]));
        added.forEach(r=>rep.push([r+1,"Only in B",rb[r].map(cellStr).join(" | ")]));removed.forEach(r=>rep.push([r+1,"Only in A",ra[r].map(cellStr).join(" | ")]));
        download(new Blob([aoaToCsv(rep)],{type:"text/csv"}),smartName("Compare_Report","csv"));
      });
      statusBox(s,"ok","Comparison complete — rows are matched by position (row 1 of A against row 1 of B, and so on).");
    }catch(e){statusBox(s,"err","Compare failed: "+esc(e.message||e))}
  });
  const hf=takeHandoff("compare");if(hf){A=hf;root.querySelector("[data-pick-name]").textContent=hf.name;upd()}
};

/* ============ Excel to PDF ============ */
RENDER["excel-pdf"]=function(root){
  const {st}=loadTableUI(root);
  const body=root.querySelector("[data-body]");
  st.onLoad=()=>{
    let h='<label class="f">Sheets to include</label><div data-sheets>'
      +st.wb.SheetNames.map((n,i)=>'<label class="checkline"><input type="checkbox" data-sh value="'+esc(n)+'" '+(i===0?"checked":"")+'/> '+esc(n)+'</label>').join("")+'</div>'
      +'<div class="row"><div><label class="f">Orientation</label><select data-orient><option value="portrait">Portrait</option><option value="landscape" selected>Landscape</option></select></div>'
      +'<div><label class="f">Paper</label><select data-paper><option value="a4" selected>A4</option><option value="a3">A3</option><option value="letter">Letter</option><option value="legal">Legal</option></select></div></div>'
      +'<label class="checkline"><input type="checkbox" data-fit checked/> Fit columns to page width</label>'
      +'<label class="checkline"><input type="checkbox" data-pgnum checked/> Page numbers</label>'
      +'<p class="kbd-note">The first row of each sheet is repeated as the header on every page. Values and basic layout are preserved; charts, images and macros in the workbook cannot be reproduced.</p>'
      +outNameRow("Spreadsheet","pdf")
      +'<div style="margin-top:14px"><button class="btn primary block" data-go>Create PDF</button></div><div class="status" data-st2></div>';
    body.innerHTML=h;
    const xlProg=createProgress(body.querySelector("[data-st2]"));
    body.querySelector("[data-go]").addEventListener("click",async()=>{
      const s2=body.querySelector("[data-st2]");
      const sheets=[...body.querySelectorAll("[data-sh]:checked")].map(x=>x.value);
      if(!sheets.length){statusBox(s2,"err","Select at least one sheet.");return}
      xlProg.start({total:sheets.length,unit:"sheets",stage:"Building PDF…",cancellable:true});
      try{
        await libJsPDF();
        const {jsPDF}=window.jspdf;
        const doc=new jsPDF({orientation:body.querySelector("[data-orient]").value,unit:"mm",format:body.querySelector("[data-paper]").value});
        let builtPages=0;
        for(let idx=0;idx<sheets.length;idx++){
          if(xlProg.cancelled())throw new Error("__cancelled__");
          const name=sheets[idx];
          const rows=sheetAOA(st.wb,name).filter(r=>r.some(c=>!isBlank(c)));
          if(rows.length){
            /* AUD-010: key the extra page off pages actually BUILT, not
               the sheet index — when the first sheet was empty, idx>0
               added a page for the second sheet anyway, leaving a blank
               first page in the PDF. */
            if(builtPages>0)doc.addPage(body.querySelector("[data-paper]").value,body.querySelector("[data-orient]").value);
            builtPages++;
            doc.setFontSize(13);doc.text(name,14,14);
            doc.autoTable({head:[rows[0].map(cellStr)],body:rows.slice(1).map(r=>r.map(cellStr)),startY:19,
              styles:{fontSize:7.5,cellPadding:1.6,overflow:"linebreak"},headStyles:{fillColor:[12,107,88]},
              margin:{left:10,right:10},tableWidth:body.querySelector("[data-fit]").checked?"auto":undefined});
          }
          xlProg.update(idx+1,"Building PDF — sheet “"+esc(name)+"” done");
          await uiYield();
        }
        if(!builtPages)throw new Error("All the selected sheets are empty, so there is nothing to put in the PDF.");
        if(body.querySelector("[data-pgnum]").checked){const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(120);doc.text("Page "+i+" of "+n,doc.internal.pageSize.getWidth()/2,doc.internal.pageSize.getHeight()-6,{align:"center"})}}
        xlProg.indeterminate("Saving the PDF…");
        const blob=doc.output("blob");download(blob,outName(body,"pdf"));
        xlProg.done();
        statusBox(s2,"ok","PDF ready — "+fmtBytes(blob.size)+".");
      }catch(e){xlProg.fail();if(e&&e.message==="__cancelled__")statusBox(s2,"info","PDF creation cancelled — no file was downloaded.");else statusBox(s2,"err","Could not create the PDF: "+esc(e.message||e))}
    });
  };
  const hf=takeHandoff("excel-pdf");if(hf)loadHandoff(root,hf);
};
/* ============ TAG_BAG Generator ============ */
RENDER["tagbag"]=function(root){
  root.innerHTML='<div class="panel"><h2>1 · Audit file</h2>'+pickPanelHTML(".csv,.xlsx,.xls","Choose the audit CSV / Excel")
    +'<div class="status" data-status></div><div data-extract></div></div>'
    +'<div class="panel hidden" data-step2><h2>2 · Import weights (optional)</h2>'
    +'<p class="kbd-note">Already have a TAG_BAG.xlsx? Import it and weights are matched by Tag No. Or paste pairs below — one per line: <i>785360&nbsp;&nbsp;25.5</i> (tab, comma or space separated).</p>'
    +pickPanelHTML(".xlsx,.xls,.csv","Choose an existing TAG_BAG file")
    +'<label class="f">Paste tag–weight pairs</label><textarea data-paste rows="3" placeholder="785360, 25.5&#10;785361, 31.0"></textarea>'
    +'<div style="margin-top:10px"><button class="btn" data-apply-paste>Apply pasted weights</button></div>'
    +'<div class="status" data-status2></div></div>'
    +'<div class="panel hidden" data-step3><h2>3 · Physical weights</h2><div data-summary></div><div data-table></div>'
    +outNameRow("TAG_BAG","xlsx")
    +'<div class="row" style="margin-top:14px"><button class="btn primary" data-export>Download TAG_BAG.xlsx</button><button class="btn" data-share>Share file</button></div>'
    +'<div class="status" data-status3></div>'
    +'<details class="help"><summary>How tags are extracted</summary><p>Each unique non-blank Tag/Bag is taken once, sorted in ascending numeric order. Type comes from the Tea/Non-Tea column; split entries with a blank type inherit it from the most recent main entry above them. The exported workbook keeps the exact sample format — one “Audit Tags” sheet, Tag No. | Type | Weight (kg), blank separator column, and the Tea / Non-Tea / Total summary with live COUNTIF / SUMIF / COUNTIFS formulas. Nothing else is added.</p></details></div>';
  const s1=root.querySelector("[data-status]"),s2=root.querySelector("[data-status2]"),s3=root.querySelector("[data-status3]");
  let tags=[]; // {tag:number, type:'Tea'|'Non-Tea', weight:string}
  function findCol(head,names){for(let i=0;i<head.length;i++){const h=String(head[i]).trim().toLowerCase();if(names.some(n=>h===n))return i}return -1}
  function normType(v){const t=String(v||"").trim().toLowerCase();if(!t)return"";if(t.includes("non"))return"Non-Tea";if(t==="tea")return"Tea";return""}
  async function extract(f){
    try{
      await libXLSX();const wb=parseWorkbook(await readBuf(f));const rows=sheetAOA(wb);
      if(!rows.length)throw new Error("The file appears empty.");
      const head=rows[0];
      const tagC=findCol(head,["tag/bag","tag","bag","tag no.","tag no"]);
      const typeC=findCol(head,["tea/non-tea","tea / non-tea","type"]);
      if(tagC<0)throw new Error("No “Tag/Bag” column found in the first row.");
      const map=new Map();let cur="";
      for(let r=1;r<rows.length;r++){
        const t=typeC>=0?normType(rows[r][typeC]):"";if(t)cur=t;
        const raw=rows[r][tagC];if(isBlank(raw))continue;
        const tagNum=Number(String(raw).replace(/[^\d.]/g,""));
        if(!isFinite(tagNum))continue;
        if(!map.has(tagNum))map.set(tagNum,{tag:tagNum,type:cur||"Non-Tea",weight:""});
        else if(t)map.get(tagNum).type=t;
      }
      tags=[...map.values()].sort((a,b)=>a.tag-b.tag);
      if(!tags.length)throw new Error("No tags found in the Tag/Bag column.");
      const tea=tags.filter(x=>x.type==="Tea").length;
      statusBox(s1,"ok","Extracted <b>"+tags.length+" unique tags</b> — "+tea+" Tea, "+(tags.length-tea)+" Non-Tea, sorted by tag number. Now enter the physical weights below.");
      root.querySelector("[data-step2]").classList.remove("hidden");
      root.querySelector("[data-step3]").classList.remove("hidden");
      renderTable();
    }catch(e){statusBox(s1,"err","Extraction failed: "+esc(e.message||e))}
  }
  function summary(){
    let teaN=0,teaW=0,nonN=0,nonW=0,missing=0;
    tags.forEach(t=>{const w=numOrNull(t.weight);if(w==null){missing++}if(t.type==="Tea"){teaN++;teaW+=w||0}else{nonN++;nonW+=w||0}});
    return{teaN,teaW,nonN,nonW,missing,totalW:teaW+nonW};
  }
  function renderTable(){
    const sm=summary();
    root.querySelector("[data-summary]").innerHTML='<div class="statgrid">'
      +'<div class="stat"><b>'+sm.teaN+'</b><span>Tea bags · '+fmtNum(sm.teaW)+' kg</span></div>'
      +'<div class="stat"><b>'+sm.nonN+'</b><span>Non-Tea bags · '+fmtNum(sm.nonW)+' kg</span></div>'
      +'<div class="stat"><b>'+tags.length+'</b><span>Total bags · '+fmtNum(sm.totalW)+' kg</span></div>'
      +'<div class="stat"><b>'+sm.missing+'</b><span>weights missing</span></div></div>';
    let h='<div class="tablewrap" style="max-height:430px;overflow:auto"><table class="data"><thead><tr><th class="num">#</th><th class="num">Tag No.</th><th>Type</th><th style="min-width:130px">Weight (kg)</th></tr></thead><tbody>';
    tags.forEach((t,i)=>{h+='<tr><td class="num">'+(i+1)+'</td><td class="num"><b>'+esc(t.tag)+'</b></td><td><span class="badge '+(t.type==="Tea"?"tea":"nontea")+'">'+esc(t.type)+'</span></td><td><input type="number" class="weight" data-w="'+i+'" step="0.01" min="0" inputmode="decimal" placeholder="—" value="'+esc(t.weight)+'" aria-label="Weight for tag '+esc(t.tag)+'"></td></tr>'});
    h+='</tbody></table></div>';
    const tw=root.querySelector("[data-table]");tw.innerHTML=h;
    tw.querySelectorAll("[data-w]").forEach(inp=>inp.addEventListener("input",()=>{
      const t=tags[Number(inp.dataset.w)];t.weight=inp.value;
      const n=numOrNull(inp.value);inp.classList.toggle("bad",inp.value.trim()!==""&&(n==null||n<0));
      renderSummaryOnly();
    }));
  }
  function renderSummaryOnly(){
    const sm=summary();
    root.querySelector("[data-summary]").innerHTML='<div class="statgrid">'
      +'<div class="stat"><b>'+sm.teaN+'</b><span>Tea bags · '+fmtNum(sm.teaW)+' kg</span></div>'
      +'<div class="stat"><b>'+sm.nonN+'</b><span>Non-Tea bags · '+fmtNum(sm.nonW)+' kg</span></div>'
      +'<div class="stat"><b>'+tags.length+'</b><span>Total bags · '+fmtNum(sm.totalW)+' kg</span></div>'
      +'<div class="stat"><b>'+sm.missing+'</b><span>weights missing</span></div></div>';
  }
  const picks=root.querySelectorAll("[data-pick]");
  wirePick(root,extract);
  wirePick(root.querySelector("[data-step2]"),async f=>{
    try{
      await libXLSX();const wb=parseWorkbook(await readBuf(f));const rows=sheetAOA(wb);
      let applied=0;const byTag=new Map(tags.map(t=>[t.tag,t]));
      for(let r=1;r<rows.length;r++){const tg=Number(String(rows[r][0]).replace(/[^\d.]/g,""));const w=rows[r][2];
        if(byTag.has(tg)&&!isBlank(w)){byTag.get(tg).weight=String(w);applied++}}
      renderTable();statusBox(s2,"ok","Imported weights for "+applied+" tags from "+esc(f.name)+".");
    }catch(e){statusBox(s2,"err","Import failed: "+esc(e.message||e))}
  });
  root.querySelector("[data-apply-paste]").addEventListener("click",()=>{
    const txt=root.querySelector("[data-paste]").value;let applied=0;const byTag=new Map(tags.map(t=>[t.tag,t]));
    txt.split(/\r?\n/).forEach(line=>{const m=line.trim().match(/(\d{3,})\D+([\d.]+)\s*$/);if(m){const t=byTag.get(Number(m[1]));if(t){t.weight=m[2];applied++}}});
    renderTable();statusBox(s2,applied?"ok":"info",applied?("Applied "+applied+" pasted weights."):"No matching tag–weight pairs found in the pasted text.");
  });
  /* TAG_BAG workbook writer (v1.1.2): ExcelJS was removed — it has
     unpatched advisories and only ever wrote this one file. The exact
     TAG_BAG format is now produced by a minimal OpenXML writer on top
     of the app's own MiniZip: one “Audit Tags” sheet, the same column
     widths, Arial 11 throughout, A1:C1 bold white on #5B21B6 centred,
     E1:H1 bold, data centred, C formatted 0.0#, column D blank, the
     Tea / Non-Tea / Total summary with live COUNTIF / SUMIF /
     COUNTIFS / SUM formulas over the actual last row, top row frozen.
     Nothing else is added. All text is XML-escaped. */
  function xmlEsc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
  async function buildWorkbook(){
    const L=tags.length+1; /* last data row */
    const SS=["Tag No.","Type","Weight (kg)","Bags","Weight missing","Tea","Non-Tea","Total"];
    const sIdx=s=>SS.indexOf(s);
    const sc=(ref,style,str)=>'<c r="'+ref+'" s="'+style+'" t="s"><v>'+sIdx(str)+'</v></c>';
    const nc=(ref,style,val)=>'<c r="'+ref+'" s="'+style+'"><v>'+val+'</v></c>';
    const fc=(ref,style,f)=>'<c r="'+ref+'" s="'+style+'"><f>'+xmlEsc(f)+'</f></c>';
    /* Cells are collected per row and emitted as ONE <row> element each:
       the summary block (E:H, rows 2–4) shares its rows with the first
       three data rows, exactly as in the sample file. */
    const rowCells={};
    const put=(r,xml)=>{rowCells[r]=(rowCells[r]||"")+xml};
    put(1,sc("A1",1,"Tag No.")+sc("B1",1,"Type")+sc("C1",1,"Weight (kg)")
      +sc("E1",2,"Type")+sc("F1",2,"Bags")+sc("G1",2,"Weight (kg)")+sc("H1",2,"Weight missing"));
    tags.forEach((t,i)=>{
      const r=i+2,w=numOrNull(t.weight);
      put(r,nc("A"+r,3,t.tag)+sc("B"+r,3,t.type)
        +(w!=null?nc("C"+r,4,w):'<c r="C'+r+'" s="4"/>'));
    });
    const sumCells=(r,label,ref)=>sc("E"+r,0,label)
      +fc("F"+r,0,'COUNTIF($B$2:$B$'+L+','+ref+')')
      +fc("G"+r,0,'SUMIF($B$2:$B$'+L+','+ref+',$C$2:$C$'+L+')')
      +fc("H"+r,0,'COUNTIFS($B$2:$B$'+L+','+ref+',$C$2:$C$'+L+',"")');
    put(2,sumCells(2,"Tea","E2"));
    put(3,sumCells(3,"Non-Tea","E3"));
    put(4,sc("E4",0,"Total")+fc("F4",0,"SUM(F2:F3)")+fc("G4",0,"SUM(G2:G3)")+fc("H4",0,"SUM(H2:H3)"));
    let rowsXml="";
    for(let r=1;r<=Math.max(L,4);r++){if(rowCells[r])rowsXml+='<row r="'+r+'">'+rowCells[r]+'</row>'}
    const widths=[14,13,13,12,13,13,16,13];
    const sheetXml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      +'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      +'<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>'
      +'<sheetFormatPr defaultRowHeight="15"/>'
      +'<cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("")+'</cols>'
      +'<sheetData>'+rowsXml+'</sheetData></worksheet>';
    const stylesXml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      +'<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      +'<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0#"/></numFmts>'
      +'<fonts count="3">'
      +'<font><sz val="11"/><name val="Arial"/></font>'
      +'<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>'
      +'<font><b/><sz val="11"/><name val="Arial"/></font>'
      +'</fonts>'
      +'<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
      +'<fill><patternFill patternType="solid"><fgColor rgb="FF5B21B6"/><bgColor rgb="FF5B21B6"/></patternFill></fill></fills>'
      +'<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
      +'<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      +'<cellXfs count="5">'
      +'<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
      +'<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center"/></xf>'
      +'<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
      +'<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center"/></xf>'
      +'<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="center"/></xf>'
      +'</cellXfs>'
      +'<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
      +'</styleSheet>';
    const sstXml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      +'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="'+(10+tags.length)+'" uniqueCount="'+SS.length+'">'
      +SS.map(s=>'<si><t>'+xmlEsc(s)+'</t></si>').join("")+'</sst>';
    const wbXml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      +'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      +'<sheets><sheet name="Audit Tags" sheetId="1" r:id="rId1"/></sheets><calcPr fullCalcOnLoad="1"/></workbook>';
    const wbRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      +'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      +'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
      +'<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
      +'<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
      +'</Relationships>';
    const rootRels='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      +'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      +'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
      +'</Relationships>';
    const contentTypes='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      +'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      +'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      +'<Default Extension="xml" ContentType="application/xml"/>'
      +'<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      +'<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      +'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      +'<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
      +'</Types>';
    const zip=new MiniZip();
    zip.file("[Content_Types].xml",contentTypes);
    zip.file("_rels/.rels",rootRels);
    zip.file("xl/workbook.xml",wbXml);
    zip.file("xl/_rels/workbook.xml.rels",wbRels);
    zip.file("xl/worksheets/sheet1.xml",sheetXml);
    zip.file("xl/styles.xml",stylesXml);
    zip.file("xl/sharedStrings.xml",sstXml);
    const blob=await zip.generateAsync();
    return new Blob([await blob.arrayBuffer()],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  }
  function validate(){
    const bad=tags.filter(t=>t.weight.trim()!==""&&(numOrNull(t.weight)==null||numOrNull(t.weight)<0));
    const sm=summary();
    if(bad.length)return"Fix "+bad.length+" invalid weight(s) (negative or not a number) before exporting.";
    if(sm.missing>0)return{warn:sm.missing+" tag(s) still have no weight. Export anyway? The summary’s “Weight missing” column will count them."};
    return null;
  }
  let warnedOnce=false;
  async function exportFlow(share){
    const hv=beginHeavy("tagbag-export");
    if(!hv){statusBox(s3,"info","Another heavy task is already running — wait for it to finish first.");return}
    try{await exportFlowInner(share)}finally{endHeavy(hv)}
  }
  async function exportFlowInner(share){
    const v=validate();
    if(typeof v==="string"){statusBox(s3,"err",v);return}
    if(v&&v.warn&&!warnedOnce){warnedOnce=true;statusBox(s3,"info",esc(v.warn)+" Tap the same button again to continue.");return}
    warnedOnce=false;
    const tbProg=createProgress(s3);
    tbProg.start({stage:"Building workbook — "+tags.length+" tags…"});tbProg.indeterminate("Building workbook — "+tags.length+" tags, exact TAG_BAG format…");
    try{const blob=await buildWorkbook();
      tbProg.done();
      if(share){await shareOrDownload(blob,outName(root,"xlsx"));statusBox(s3,"ok","Ready to share.")}
      else{download(blob,outName(root,"xlsx"));statusBox(s3,"ok","TAG_BAG.xlsx downloaded — exact sample format, "+tags.length+" tags.")}
    }catch(e){tbProg.fail();statusBox(s3,"err","Export failed: "+esc(e.message||e))}
  }
  root.querySelector("[data-export]").addEventListener("click",()=>exportFlow(false));
  root.querySelector("[data-share]").addEventListener("click",()=>exportFlow(true));
  const hf=takeHandoff("tagbag");if(hf){root.querySelector("[data-pick-name]").textContent=hf.name;extract(hf)}
};
