"use strict";
/* Lazy tool module — Question Paper Maker (Stage 2).
   Loaded on demand by openTool(). Sections + questions with 9 types,
   automatic numbering and totals, internal (OR) choices, per-question
   images, a maths-symbol palette, answer-key generation, an opt-in local
   question bank, .txt/.csv/.xlsx import and A4 PDF export via pdf-lib.

   Hindi / Devanagari: the standard PDF fonts cannot embed Devanagari, so
   when any paper text needs it, pages are rendered with the device's own
   fonts on canvas and embedded as high-resolution page images — the
   paper still exports correctly and fully offline. Pure-English papers
   keep selectable vector text. Institution profiles, logos and the
   question bank are stored locally ONLY behind explicit opt-in boxes. */
RENDER["question-paper"]=function(root){
  const TYPES={
    mcq:{name:"Multiple choice",marks:1,space:0},
    tf:{name:"True or false",marks:1,space:0},
    fill:{name:"Fill in the blanks",marks:1,space:0},
    vshort:{name:"Very short answer",marks:2,space:2},
    short:{name:"Short answer",marks:3,space:4},
    long:{name:"Long answer",marks:5,space:8},
    numerical:{name:"Numerical problem",marks:3,space:5},
    case:{name:"Case-based",marks:4,space:4},
    assertion:{name:"Assertion and reason",marks:1,space:0}
  };
  const SYMBOLS=["√","π","θ","²","³","÷","×","≤","≥","∫","Σ","Δ","λ","Ω","α","β","γ","μ","°","∞","±","∝","∠","⊥","∥","→","½","¼","¾"];
  let qSeq=0;
  function newQ(type){const t=TYPES[type]||TYPES.vshort;return{id:++qSeq,type:type,text:"",marks:t.marks,options:["","","",""],answer:"",choice:"",passage:"",assertion:"",reason:"",space:t.space,img:null}}
  const state={header:{inst:"",exam:"",cls:"",subject:"",date:"",duration:"",maxMarks:"",instructions:"All questions are compulsory. Write neat and labelled diagrams wherever necessary."},logo:null,logoType:"",
    sections:[{name:"Section A",note:"",questions:[newQ("mcq"),newQ("vshort")]}]};
  const HFIELDS=[["inst","School / college / tuition centre name","e.g. Lalit Tuition Centre"],["exam","Examination name","e.g. Unit Test — December 2026"],["cls","Class","e.g. Class 12"],["subject","Subject","e.g. Physics"],["date","Date",""],["duration","Time duration","e.g. 3 Hours"],["maxMarks","Maximum marks","e.g. 80"],["instructions","General instructions",""]];
  /* ---------- HTML skeleton ---------- */
  root.innerHTML='<div class="panel"><h2>Paper header</h2>'
    +HFIELDS.map(f=>f[0]==="instructions"
      ?'<label class="f" for="qp-instructions">General instructions</label><textarea id="qp-instructions" name="qp-instructions" data-qp-h="instructions" rows="3">'+esc(state.header.instructions)+'</textarea>'
      :'<label class="f" for="qp-'+f[0]+'">'+f[1]+'</label><input type="'+(f[0]==="date"?"date":"text")+'" id="qp-'+f[0]+'" name="qp-'+f[0]+'" data-qp-h="'+f[0]+'" placeholder="'+esc(f[2])+'">').join("")
    +'<label class="f">Institution logo (optional)</label><input type="file" data-qp-logo accept="image/*" aria-label="Choose institution logo">'
    +'<div data-qp-logoprev></div>'
    +'<h3>Institution profile</h3><label class="checkline"><input type="checkbox" data-qp-profoptin> Save institution profile &amp; logo on this device (local only)</label>'
    +'<div class="row"><button type="button" class="btn small" data-qp-profsave>Save profile</button><button type="button" class="btn small" data-qp-profload>Load profile</button><button type="button" class="btn small danger" data-qp-profdel>Delete profile</button></div>'
    +'</div>'
    +'<div class="panel"><h2>Sections &amp; questions</h2><div data-qp-totals class="status info show" role="status"></div>'
    +'<p class="kbd-note">Maths symbols — tap to insert into the question box you last tapped: </p><div class="chips" data-qp-symbols>'+SYMBOLS.map(x=>'<button type="button" class="chip" data-qp-sym="'+esc(x)+'" aria-label="Insert symbol '+esc(x)+'">'+esc(x)+'</button>').join("")+'</div>'
    +'<div data-qp-sections></div>'
    +'<div style="margin-top:12px"><button type="button" class="btn" data-qp-addsec>Add section</button></div></div>'
    +'<div class="panel"><h2>Import questions</h2>'
    +'<p class="kbd-note"><b>Text file (.txt):</b> one question per line. Optional parts after the question, separated by | — e.g.<br><code>Q: What is 2 + 2? | type: mcq | marks: 1 | options: 3; 4; 5; 6 | answer: 4</code><br>A line <code>SECTION: Section B</code> starts a new section. Plain numbered lines are imported as very-short-answer questions.<br><b>Spreadsheet (.csv / .xlsx):</b> columns — question, type, marks, answer, options (; separated), section. A header row with those names is detected automatically.</p>'
    +'<input type="file" data-qp-import accept=".txt,.csv,.xlsx,.xls" aria-label="Import questions file">'
    +'<h3>Question bank</h3><label class="checkline"><input type="checkbox" data-qp-bankoptin> Keep a reusable question bank on this device (local only)</label>'
    +'<div data-qp-banklist></div></div>'
    +'<div class="panel"><h2>A4 preview</h2><div data-qp-preview style="background:#fff;color:#111;border:1px solid var(--line);padding:5.5%;font-family:Georgia,\'Times New Roman\',serif;max-width:640px;margin:0 auto"></div>'
    +outNameRow("Question_Paper","pdf")
    +'<div class="row" style="margin-top:14px"><button type="button" class="btn primary" data-qp-export>Download question paper PDF</button><button type="button" class="btn" data-qp-exportkey>Download answer key PDF</button></div>'
    +'<p class="kbd-note">Hindi / Devanagari text is rendered with your device fonts and embedded as high-resolution page images (standard PDF fonts cannot embed Devanagari); English papers keep selectable vector text.</p>'
    +'<div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");
  const g=a=>root.querySelector("[data-qp-"+a+"]");
  const prog=createProgress(s);
  onToolCleanup(()=>{state.logo=null;state.sections.forEach(sec=>sec.questions.forEach(q=>q.img=null))});
  /* ---------- derived data ---------- */
  function allQuestions(){const out=[];state.sections.forEach((sec,si)=>sec.questions.forEach((q,qi)=>out.push({q,si,qi})));return out}
  function totalMarks(){return allQuestions().reduce((a,x)=>a+(Number(x.q.marks)||0),0)}
  function needsCanvas(){
    const parts=[Object.values(state.header).join(" ")];
    state.sections.forEach(sec=>{parts.push(sec.name,sec.note);sec.questions.forEach(q=>parts.push(q.text,q.answer,q.choice,q.passage,q.assertion,q.reason,q.options.join(" ")))});
    const all=parts.join(" ");const extra=new Set([0x2013,0x2014,0x2018,0x2019,0x201C,0x201D,0x2022,0x2026,0x20AC,0x2122]);
    for(const ch of all){const c=ch.codePointAt(0);if(c>255&&!extra.has(c))return true}
    return /[ऀ-ॿ]/.test(all);
  }
  /* ---------- rendering: editor ---------- */
  function qCard(si,qi,q){
    const K=si+","+qi;let h='<div class="subcard" data-qcard="'+K+'">'
      +'<div class="row"><div style="flex:2 1 220px"><label class="f">Q<span data-qnum="'+K+'"></span> · '+esc(TYPES[q.type].name)+'</label>'
      +'<textarea data-qp-qtext="'+K+'" rows="2" placeholder="Type the question…" aria-label="Question text">'+esc(q.text)+'</textarea></div>'
      +'<div style="flex:0 1 110px"><label class="f">Marks</label><input type="number" data-qp-qmarks="'+K+'" min="0" step="any" value="'+esc(q.marks)+'" aria-label="Marks"></div>'
      +'<div style="flex:0 1 130px"><label class="f">Answer space</label><select data-qp-qspace="'+K+'" aria-label="Answer space lines">'+[0,2,4,6,8,10,12].map(n=>'<option value="'+n+'"'+(q.space===n?" selected":"")+'>'+(n?n+" lines":"None")+'</option>').join("")+'</select></div></div>';
    if(q.type==="mcq")h+='<div class="row">'+q.options.map((o,oi)=>'<div><label class="f">Option ('+"abcd"[oi]+')</label><input type="text" data-qp-qopt="'+K+","+oi+'" value="'+esc(o)+'" aria-label="Option '+'abcd'[oi]+'"></div>').join("")+'</div>';
    if(q.type==="tf")h+='<p class="kbd-note">Printed as: statement + “(True / False)”.</p>';
    if(q.type==="case")h+='<label class="f">Case / passage</label><textarea data-qp-qpassage="'+K+'" rows="3" placeholder="Paste the passage…" aria-label="Case passage">'+esc(q.passage)+'</textarea>';
    if(q.type==="assertion")h+='<label class="f">Assertion (A)</label><input type="text" data-qp-qassert="'+K+'" value="'+esc(q.assertion)+'" aria-label="Assertion"><label class="f">Reason (R)</label><input type="text" data-qp-qreason="'+K+'" value="'+esc(q.reason)+'" aria-label="Reason">';
    h+='<label class="f">Answer (for the answer key)</label><input type="text" data-qp-qans="'+K+'" value="'+esc(q.answer)+'" placeholder="e.g. (b) 4  ·  True  ·  42 m/s" aria-label="Answer for answer key">'
      +'<label class="f">Internal choice — OR alternative (optional)</label><textarea data-qp-qchoice="'+K+'" rows="2" placeholder="Alternative question printed after OR…" aria-label="OR alternative question">'+esc(q.choice)+'</textarea>'
      +'<label class="f">Diagram / image (optional)</label><input type="file" data-qp-qimg="'+K+'" accept="image/*" aria-label="Question image">'
      +(q.img?'<p class="kbd-note">Image attached ('+Math.round(q.img.w)+'×'+Math.round(q.img.h)+' px). <button type="button" class="btn small danger" data-qp-qimgdel="'+K+'">Remove image</button></p>':"")
      +'<div class="row" style="margin-top:8px"><button type="button" class="btn small" data-qp-qup="'+K+'" aria-label="Move question up">↑ Up</button><button type="button" class="btn small" data-qp-qdown="'+K+'" aria-label="Move question down">↓ Down</button><button type="button" class="btn small" data-qp-qdup="'+K+'">Duplicate</button><button type="button" class="btn small" data-qp-bankadd="'+K+'">Save to bank</button><button type="button" class="btn small danger" data-qp-qdel="'+K+'">Delete</button></div>'
      +'</div>';
    return h;
  }
  function renderSections(){
    const box=g("sections");let n=0;
    box.innerHTML=state.sections.map((sec,si)=>{
      let h='<div class="subcard"><div class="row"><div style="flex:2 1 200px"><label class="f">Section '+(si+1)+' name</label><input type="text" data-qp-secname="'+si+'" value="'+esc(sec.name)+'" aria-label="Section name"></div>'
        +'<div style="flex:1 1 160px"><label class="f">Section note (optional)</label><input type="text" data-qp-secnote="'+si+'" value="'+esc(sec.note)+'" placeholder="e.g. Attempt any 5" aria-label="Section note"></div></div>'
        +'<div class="row" style="margin-top:6px"><button type="button" class="btn small" data-qp-secup="'+si+'" aria-label="Move section up">↑ Section</button><button type="button" class="btn small" data-qp-secdown="'+si+'" aria-label="Move section down">↓ Section</button><button type="button" class="btn small danger" data-qp-secdel="'+si+'">Delete section</button></div>';
      sec.questions.forEach((q,qi)=>{n++;h+=qCard(si,qi,q)});
      h+='<div class="row" style="margin-top:10px"><div style="flex:1 1 180px"><label class="f">New question type</label><select data-qp-newtype="'+si+'" aria-label="New question type">'+Object.keys(TYPES).map(k=>'<option value="'+k+'">'+TYPES[k].name+'</option>').join("")+'</select></div><div style="flex:0 0 auto;align-self:end"><button type="button" class="btn" data-qp-addq="'+si+'">Add question</button></div></div></div>';
      return h;
    }).join("");
    /* fill visible question numbers */
    let c=0;allQuestions().forEach(({si,qi})=>{c++;const el=box.querySelector('[data-qnum="'+si+","+qi+'"]');if(el)el.textContent=c});
    a11yFix(box);updateTotals();renderPreview();
  }
  function updateTotals(){
    const el=g("totals");if(!el)return;const tot=totalMarks(),mx=Number(state.header.maxMarks)||0;const n=allQuestions().length;
    let msg="<b>"+n+"</b> question"+(n===1?"":"s")+" · Total marks: <b>"+tot+"</b>";
    if(mx)msg+= tot===mx?" · Matches the maximum marks ("+mx+"). ✓":" · <b>Warning:</b> maximum marks is set to "+mx+" — the questions add up to "+tot+".";
    else msg+=" · Set Maximum marks in the header to check the total against it.";
    el.innerHTML=msg;
  }
  /* ---------- rendering: A4 preview ---------- */
  let pvTimer=null;
  function renderPreview(){clearTimeout(pvTimer);pvTimer=setTimeout(()=>{
    const pv=g("preview");if(!pv)return;const hd=state.header;let n=0;
    let h="";
    if(state.logo)h+='<div style="text-align:center"><img alt="" src="'+state.logo+'" style="max-height:64px;max-width:180px"></div>';
    if(hd.inst)h+='<div style="text-align:center;font-weight:700;font-size:20px">'+esc(hd.inst)+'</div>';
    if(hd.exam)h+='<div style="text-align:center;font-size:14px;margin-top:2px">'+esc(hd.exam)+'</div>';
    h+='<div style="border-top:2px solid #111;margin:8px 0"></div>'
      +'<div style="display:flex;justify-content:space-between;font-size:12.5px;gap:10px;flex-wrap:wrap"><span><b>Class:</b> '+esc(hd.cls)+'</span><span><b>Subject:</b> '+esc(hd.subject)+'</span><span><b>Date:</b> '+esc(hd.date)+'</span></div>'
      +'<div style="display:flex;justify-content:space-between;font-size:12.5px;gap:10px;flex-wrap:wrap"><span><b>Time:</b> '+esc(hd.duration)+'</span><span><b>Max. Marks:</b> '+esc(hd.maxMarks)+'</span><span><b>Total (questions):</b> '+totalMarks()+'</span></div>';
    if(hd.instructions)h+='<div style="font-size:12px;font-style:italic;margin-top:6px"><b>General Instructions:</b> '+esc(hd.instructions)+'</div>';
    h+='<div style="border-top:1px solid #111;margin:8px 0"></div>';
    state.sections.forEach(sec=>{
      h+='<div style="text-align:center;font-weight:700;font-size:14.5px;margin-top:10px">'+esc(sec.name)+'</div>';
      if(sec.note)h+='<div style="text-align:center;font-size:12px;font-style:italic">'+esc(sec.note)+'</div>';
      sec.questions.forEach(q=>{n++;h+=previewQ(q,n)});
    });
    pv.innerHTML=h||'<p style="font-size:13px;color:#555">Your paper preview appears here.</p>';
  },140)}
  function previewQ(q,n){
    let h='<div style="margin-top:10px;font-size:13px"><b>Q'+n+'.</b> ';
    if(q.type==="case"&&q.passage)h+='<span style="font-style:italic">'+esc(q.passage)+'</span><br><b>Q'+n+'.</b> ';
    if(q.type==="assertion")h+='<br><b>Assertion (A):</b> '+esc(q.assertion)+'<br><b>Reason (R):</b> '+esc(q.reason);
    else h+=esc(q.text);
    if(q.type==="tf")h+=' <b>(True / False)</b>';
    h+=' <span style="float:right"><b>['+esc(q.marks)+']</b></span></div>';
    if(q.type==="mcq"){const opts=q.options.filter(o=>o.trim());if(opts.length)h+='<div style="display:grid;grid-template-columns:1fr 1fr;gap:2px 18px;font-size:12.5px;margin:3px 0 0 22px">'+opts.map((o,i)=>'<span>('+'abcd'[i]+') '+esc(o)+'</span>').join("")+'</div>'}
    if(q.img)h+='<div style="text-align:center;margin-top:5px"><img alt="Question diagram" src="'+q.img.dataUrl+'" style="max-width:60%;max-height:170px"></div>';
    if(q.choice)h+='<div style="text-align:center;font-weight:700;font-size:12.5px;margin-top:5px">OR</div><div style="font-size:13px;margin-left:22px">'+esc(q.choice)+'</div>';
    if(q.space>0)h+='<div style="margin:4px 0 0 22px">'+Array.from({length:q.space},()=>'<div style="border-bottom:1px solid #bbb;height:17px"></div>').join("")+'</div>';
    return h;
  }
  /* ---------- editor events ---------- */
  let lastTa=null;
  root.addEventListener("focusin",e=>{if(e.target.tagName==="TEXTAREA")lastTa=e.target});
  function pair(v){const p=String(v||"").split(",");return[Number(p[0]),Number(p[1])]}
  root.addEventListener("input",e=>{
    const t=e.target,d=t.dataset;
    if(d.qpH!==undefined)state.header[d.qpH]=t.value;
    else if(d.qpSecname!==undefined)state.sections[Number(d.qpSecname)].name=t.value;
    else if(d.qpSecnote!==undefined)state.sections[Number(d.qpSecnote)].note=t.value;
    else if(d.qpQtext!==undefined){const[a,b]=pair(d.qpQtext);state.sections[a].questions[b].text=t.value}
    else if(d.qpQmarks!==undefined){const[a,b]=pair(d.qpQmarks);state.sections[a].questions[b].marks=t.value;updateTotals()}
    else if(d.qpQans!==undefined){const[a,b]=pair(d.qpQans);state.sections[a].questions[b].answer=t.value}
    else if(d.qpQchoice!==undefined){const[a,b]=pair(d.qpQchoice);state.sections[a].questions[b].choice=t.value}
    else if(d.qpQpassage!==undefined){const[a,b]=pair(d.qpQpassage);state.sections[a].questions[b].passage=t.value}
    else if(d.qpQassert!==undefined){const[a,b]=pair(d.qpQassert);state.sections[a].questions[b].assertion=t.value}
    else if(d.qpQreason!==undefined){const[a,b]=pair(d.qpQreason);state.sections[a].questions[b].reason=t.value}
    else if(d.qpQopt!==undefined){const p=String(d.qpQopt).split(",").map(Number);state.sections[p[0]].questions[p[1]].options[p[2]]=t.value}
    renderPreview();
  });
  root.addEventListener("change",e=>{
    const t=e.target,d=t.dataset;
    if(d.qpH!==undefined)state.header[d.qpH]=t.value;
    if(d.qpQspace!==undefined){const[a,b]=pair(d.qpQspace);state.sections[a].questions[b].space=Number(t.value);renderPreview()}
    if(d.qpQimg!==undefined){const[a,b]=pair(d.qpQimg);const f=t.files[0];t.value="";if(f)attachImage(state.sections[a].questions[b],f)}
  });
  async function attachImage(q,f){
    try{
      const bmp=await decodeFullImage(f);
      const sc=Math.min(1,1100/Math.max(bmp.width,bmp.height));
      const cv=document.createElement("canvas");cv.width=Math.round(bmp.width*sc);cv.height=Math.round(bmp.height*sc);
      cv.getContext("2d").drawImage(bmp,0,0,cv.width,cv.height);
      const isPng=f.type==="image/png";
      const dataUrl=cv.toDataURL(isPng?"image/png":"image/jpeg",0.87);
      q.img={dataUrl:dataUrl,type:isPng?"image/png":"image/jpeg",w:cv.width,h:cv.height};
      releaseCanvas(cv);if(bmp.close)bmp.close();
      renderSections();statusBox(s,"ok","Image attached to the question.");
    }catch(e){statusBox(s,"err","Could not read that image.")}
  }
  function swap(arr,i,j){if(j<0||j>=arr.length)return;const t=arr[i];arr[i]=arr[j];arr[j]=t}
  root.addEventListener("click",e=>{
    const t=e.target.closest("[data-qp-addsec],[data-qp-secdel],[data-qp-secup],[data-qp-secdown],[data-qp-addq],[data-qp-qdel],[data-qp-qdup],[data-qp-qup],[data-qp-qdown],[data-qp-sym],[data-qp-bankadd],[data-qp-qimgdel],[data-qp-bankuse],[data-qp-bankdel]");if(!t)return;
    const d=t.dataset;
    if(d.qpSym!==undefined){const ta=(lastTa&&root.contains(lastTa))?lastTa:root.querySelector("[data-qp-qtext]");if(ta){const st=ta.selectionStart||ta.value.length;ta.value=ta.value.slice(0,st)+d.qpSym+ta.value.slice(ta.selectionEnd||st);ta.dispatchEvent(new Event("input",{bubbles:true}));ta.focus();try{ta.selectionStart=ta.selectionEnd=st+d.qpSym.length}catch(err){}}return}
    if(d.qpAddsec!==undefined){state.sections.push({name:"Section "+String.fromCharCode(65+state.sections.length),note:"",questions:[newQ("vshort")]});renderSections();return}
    if(d.qpSecdel!==undefined){state.sections.splice(Number(d.qpSecdel),1);if(!state.sections.length)state.sections.push({name:"Section A",note:"",questions:[]});renderSections();return}
    if(d.qpSecup!==undefined){swap(state.sections,Number(d.qpSecup),Number(d.qpSecup)-1);renderSections();return}
    if(d.qpSecdown!==undefined){swap(state.sections,Number(d.qpSecdown),Number(d.qpSecdown)+1);renderSections();return}
    if(d.qpAddq!==undefined){const si=Number(d.qpAddq);const sel=root.querySelector('[data-qp-newtype="'+si+'"]');state.sections[si].questions.push(newQ(sel?sel.value:"vshort"));renderSections();return}
    if(d.qpQdel!==undefined){const[a,b]=pair(d.qpQdel);state.sections[a].questions.splice(b,1);renderSections();return}
    if(d.qpQdup!==undefined){const[a,b]=pair(d.qpQdup);const c=JSON.parse(JSON.stringify(state.sections[a].questions[b]));c.id=++qSeq;state.sections[a].questions.splice(b+1,0,c);renderSections();return}
    if(d.qpQup!==undefined){const[a,b]=pair(d.qpQup);swap(state.sections[a].questions,b,b-1);renderSections();return}
    if(d.qpQdown!==undefined){const[a,b]=pair(d.qpQdown);swap(state.sections[a].questions,b,b+1);renderSections();return}
    if(d.qpQimgdel!==undefined){const[a,b]=pair(d.qpQimgdel);state.sections[a].questions[b].img=null;renderSections();return}
    if(d.qpBankadd!==undefined){const[a,b]=pair(d.qpBankadd);bankAdd(state.sections[a].questions[b]);return}
    if(d.qpBankuse!==undefined){bankUse(Number(d.qpBankuse));return}
    if(d.qpBankdel!==undefined){bankDel(Number(d.qpBankdel));return}
  });
  /* logo */
  g("logo").addEventListener("change",()=>{
    const f=g("logo").files[0];g("logo").value="";if(!f)return;
    const rd=new FileReader();rd.onload=()=>{state.logo=rd.result;state.logoType=f.type;g("logoprev").innerHTML='<p class="kbd-note">Logo added ('+fmtBytes(f.size)+'). Kept in memory unless saved in the institution profile.</p>';renderPreview()};rd.readAsDataURL(f);
  });
  /* ---------- institution profile (opt-in) ---------- */
  const PKEY="ptb-qp-profile";
  g("profsave").addEventListener("click",()=>{
    if(!root.querySelector("[data-qp-profoptin]").checked){statusBox(s,"err","Tick the institution-profile box first — nothing is saved without your permission.");return}
    const p={header:Object.assign({},state.header),logo:(state.logo&&state.logo.length<350000)?state.logo:null,logoType:state.logoType};
    try{localStorage.setItem(PKEY,JSON.stringify(p));statusBox(s,"ok","Institution profile saved on this device.")}catch(e){statusBox(s,"err","Could not save — device storage is full or blocked.")}
  });
  g("profload").addEventListener("click",()=>{
    if(!root.querySelector("[data-qp-profoptin]").checked){statusBox(s,"err","Tick the institution-profile box first.");return}
    try{const p=JSON.parse(localStorage.getItem(PKEY)||"null");if(!p){statusBox(s,"err","No institution profile saved yet.");return}
      Object.assign(state.header,p.header||{});state.logo=p.logo||null;state.logoType=p.logoType||"";
      HFIELDS.forEach(f=>{const el=root.querySelector('[data-qp-h="'+f[0]+'"]');if(el)el.value=state.header[f[0]]||""});
      updateTotals();renderPreview();statusBox(s,"ok","Institution profile loaded.")}catch(e){statusBox(s,"err","Could not load the profile.")}
  });
  g("profdel").addEventListener("click",()=>{try{localStorage.removeItem(PKEY)}catch(e){}statusBox(s,"ok","Institution profile deleted from this device.")});
  /* ---------- question bank (opt-in) ---------- */
  const BKEY="ptb-qp-bank";
  function bankRead(){try{return JSON.parse(localStorage.getItem(BKEY)||"[]")}catch(e){return[]}}
  function bankOn(){return root.querySelector("[data-qp-bankoptin]").checked}
  function renderBank(){
    const box=g("banklist");if(!bankOn()){box.innerHTML='<p class="kbd-note">Tick the box above to view and use the bank. Questions you save from any paper appear here for reuse.</p>';return}
    const bank=bankRead();
    box.innerHTML=bank.length?bank.map((q,i)=>'<div class="prow"><span class="pn">'+esc((q.text||q.assertion||"(question)").slice(0,80))+' <span class="kbd-note">· '+esc(TYPES[q.type]?TYPES[q.type].name:q.type)+' · '+esc(q.marks)+' marks</span></span><button type="button" class="btn small" data-qp-bankuse="'+i+'">Add to paper</button><button type="button" class="btn small danger" data-qp-bankdel="'+i+'" aria-label="Delete bank question '+(i+1)+'">Delete</button></div>').join(""):'<p class="kbd-note">Bank is empty — use “Save to bank” on any question.</p>';
    a11yFix(box);
  }
  function bankAdd(q){
    if(!bankOn()){statusBox(s,"err","Tick the question-bank box first — the bank is never written without your permission.");return}
    if(!q.text.trim()&&!q.assertion.trim()){statusBox(s,"err","Write the question first, then save it to the bank.");return}
    const bank=bankRead();const c=JSON.parse(JSON.stringify(q));delete c.id;if(c.img&&c.img.dataUrl.length>250000)c.img=null;
    bank.push(c);try{localStorage.setItem(BKEY,JSON.stringify(bank));renderBank();statusBox(s,"ok","Question saved to the bank on this device.")}catch(e){statusBox(s,"err","Could not save — device storage is full or blocked.")}
  }
  function bankUse(i){const bank=bankRead();const q=bank[i];if(!q)return;const c=JSON.parse(JSON.stringify(q));c.id=++qSeq;if(!Array.isArray(c.options))c.options=["","","",""];state.sections[state.sections.length-1].questions.push(c);renderSections();statusBox(s,"ok","Question added to the last section.")}
  function bankDel(i){const bank=bankRead();bank.splice(i,1);try{localStorage.setItem(BKEY,JSON.stringify(bank))}catch(e){}renderBank()}
  root.querySelector("[data-qp-bankoptin]").addEventListener("change",renderBank);
  renderBank();
  /* ---------- import ---------- */
  function typeAlias(v){v=String(v||"").trim().toLowerCase();const map={mcq:"mcq","multiple choice":"mcq",multiplechoice:"mcq",tf:"tf","true or false":"tf","true/false":"tf",fill:"fill","fill in the blanks":"fill",fillups:"fill",vshort:"vshort","very short":"vshort","very short answer":"vshort",short:"short","short answer":"short",long:"long","long answer":"long",numerical:"numerical",numeric:"numerical",case:"case","case-based":"case","case based":"case",assertion:"assertion","assertion and reason":"assertion","assertion-reason":"assertion"};return map[v]||"vshort"}
  function parseTxt(text){
    const secs=[];let cur=null;
    const ensure=()=>{if(!cur){cur={name:"Section "+String.fromCharCode(65+secs.length),note:"",questions:[]};secs.push(cur)}return cur};
    text.split(/\r?\n/).forEach(raw=>{
      const line=raw.trim();if(!line||line.startsWith("#"))return;
      const sm=line.match(/^SECTION\s*:\s*(.+)$/i);if(sm){cur={name:sm[1].trim(),note:"",questions:[]};secs.push(cur);return}
      const q=ensure();let body=line.replace(/^Q\s*[:.)-]?\s*/i,"").replace(/^\d+\s*[.)]\s*/,"");
      const parts=body.split("|").map(x=>x.trim());const qq=newQ("vshort");qq.text=parts[0]||"";
      parts.slice(1).forEach(p=>{const kv=p.split(/[:=]/);if(kv.length<2)return;const k=kv[0].trim().toLowerCase(),v=kv.slice(1).join(":").trim();
        if(k==="type")qq.type=typeAlias(v);else if(k==="marks")qq.marks=Number(v)||qq.marks;else if(k==="answer")qq.answer=v;else if(k==="options")qq.options=v.split(";").map(x=>x.trim()).slice(0,4);else if(k==="passage")qq.passage=v;else if(k==="or")qq.choice=v});
      while(qq.options.length<4)qq.options.push("");
      qq.space=(TYPES[qq.type]||TYPES.vshort).space;
      q.questions.push(qq);
    });
    return secs.filter(x=>x.questions.length);
  }
  function parseAOA(rows){
    if(!rows.length)return[];
    let head=null;const first=rows[0].map(c=>String(c||"").trim().toLowerCase());
    if(first.some(c=>c.includes("question")))head=first;
    const idx=n=>head?head.findIndex(c=>c.includes(n)):-1;
    const ci={q:head?idx("question"):0,type:head?idx("type"):1,marks:head?idx("mark"):2,answer:head?idx("answer"):3,options:head?idx("option"):4,section:head?idx("section"):-1,passage:head?idx("passage"):-1};
    const secs=[];const byName={};
    (head?rows.slice(1):rows).forEach(r=>{
      const text=String(r[ci.q]||"").trim();if(!text)return;
      const secName=ci.section>=0&&String(r[ci.section]||"").trim()?String(r[ci.section]).trim():"Imported";
      if(!byName[secName]){byName[secName]={name:secName,note:"",questions:[]};secs.push(byName[secName])}
      const qq=newQ(typeAlias(ci.type>=0?r[ci.type]:""));
      qq.text=text;if(ci.marks>=0&&Number(r[ci.marks]))qq.marks=Number(r[ci.marks]);
      if(ci.answer>=0)qq.answer=String(r[ci.answer]||"");
      if(ci.passage>=0)qq.passage=String(r[ci.passage]||"");
      if(ci.options>=0&&r[ci.options])qq.options=String(r[ci.options]).split(";").map(x=>x.trim()).slice(0,4);
      while(qq.options.length<4)qq.options.push("");
      qq.space=(TYPES[qq.type]||TYPES.vshort).space;
      byName[secName].questions.push(qq);
    });
    return secs;
  }
  g("import").addEventListener("change",async()=>{
    const f=g("import").files[0];g("import").value="";if(!f)return;
    try{
      let secs=[];
      if(/\.txt$/i.test(f.name))secs=parseTxt(await f.text());
      else{await libXLSX();const wb=parseWorkbook(await readBuf(f));secs=parseAOA(sheetAOA(wb))}
      if(!secs.length){statusBox(s,"err","No questions found in that file — check the import format described above.");return}
      state.sections=secs;renderSections();
      statusBox(s,"ok","Imported "+secs.reduce((a,x)=>a+x.questions.length,0)+" questions in "+secs.length+" section(s). Check the marks and answers before exporting.");
    }catch(e){statusBox(s,"err","Import failed: "+esc(e.message||e))}
  });
  /* ---------- PDF export engine ----------
     Content is flattened to paragraph ops, then paginated once with a
     measurer + drawer adapter: pdf-lib (vector) or canvas (device fonts
     for Hindi / unsupported scripts). */
  function buildParas(kind){
    const hd=state.header,paras=[];
    const C=(text,size,bold)=>paras.push({kind:"center",text:text||"",size:size||13,bold:!!bold,gap:4});
    if(kind==="paper"){
      if(state.logo)paras.push({kind:"logo"});
      if(hd.inst)C(hd.inst,17,true);
      if(hd.exam)C(hd.exam,12.5,false);
      paras.push({kind:"rule",thick:2,gap:6});
      paras.push({kind:"row",left:"Class: "+(hd.cls||"—"),mid:"Subject: "+(hd.subject||"—"),right:"Date: "+(hd.date||"—"),size:11,gap:3});
      paras.push({kind:"row",left:"Time: "+(hd.duration||"—"),right:"Max. Marks: "+(hd.maxMarks||"—"),size:11,gap:3});
      if(hd.instructions)paras.push({kind:"para",text:"General Instructions: "+hd.instructions,size:10.5,italic:true,gap:6});
      paras.push({kind:"rule",thick:1,gap:4});
      let n=0;
      state.sections.forEach(sec=>{
        paras.push({kind:"center",text:sec.name,size:13.5,bold:true,gap:2,keepNext:true});
        if(sec.note)paras.push({kind:"center",text:sec.note,size:10.5,italic:true,gap:6});
        sec.questions.forEach(q=>{
          n++;
          if(q.type==="case"&&q.passage)paras.push({kind:"para",text:q.passage,size:11,italic:true,indent:14,gap:4});
          if(q.type==="assertion"){
            paras.push({kind:"para",text:"Q"+n+".  Assertion (A): "+(q.assertion||""),size:11.5,indent:0,gap:2,marks:q.marks});
            paras.push({kind:"para",text:"Reason (R): "+(q.reason||""),size:11.5,indent:26,gap:2});
            paras.push({kind:"para",text:"Choose: (a) Both A and R are true and R explains A   (b) Both true, R does not explain A   (c) A true, R false   (d) A false, R true",size:10.5,indent:26,gap:4});
          }else{
            paras.push({kind:"para",text:"Q"+n+".  "+(q.text||"")+(q.type==="tf"?"  (True / False)":""),size:11.5,gap:2,marks:q.marks});
          }
          if(q.type==="mcq"){const opts=q.options.map((o,i)=>o.trim()?("abcd"[i]+") "+o.trim()):null).filter(Boolean);if(opts.length)paras.push({kind:"options",items:opts,size:11,gap:4})}
          if(q.img)paras.push({kind:"img",img:q.img,gap:5});
          if(q.choice){paras.push({kind:"center",text:"OR",size:11,bold:true,gap:2});paras.push({kind:"para",text:q.choice,size:11.5,indent:26,gap:4})}
          if(q.space>0)paras.push({kind:"space",lines:q.space,gap:6});
        });
      });
    }else{ /* answer key */
      if(hd.inst)C(hd.inst,15,true);
      C("Answer Key"+(hd.exam?" — "+hd.exam:""),13,true);
      paras.push({kind:"rule",thick:1.5,gap:8});
      let n=0;
      state.sections.forEach(sec=>{
        paras.push({kind:"para",text:sec.name,size:12,bold:true,gap:5});
        sec.questions.forEach(q=>{n++;paras.push({kind:"para",text:"Q"+n+".  "+(q.answer&&String(q.answer).trim()?q.answer:"(no answer recorded)"),size:11.5,gap:3})});
      });
    }
    return paras;
  }
  function dataUrlBytes(d){const b64=d.split(",")[1]||"";const bin=atob(b64);const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u}
  async function exportPdf(kind){
    const hv=beginHeavy("qp-"+kind);if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    const paras=buildParas(kind);
    prog.start({total:paras.length,unit:"blocks",stage:kind==="paper"?"Building the question paper…":"Building the answer key…",cancellable:true});
    try{
      await libPdfLib();
      const hindi=needsCanvas();
      const PW=595.28,PH=841.89,M=42,CW=PW-M*2;
      let adapter;
      if(!hindi){
        const doc=await PDFDocument.create();
        const fReg=await doc.embedFont(StandardFonts.TimesRoman),fBold=await doc.embedFont(StandardFonts.TimesRomanBold),fIt=await doc.embedFont(StandardFonts.TimesRomanItalic);
        let page=null,logoEmb=null;
        if(state.logo&&kind==="paper"){try{logoEmb=state.logoType==="image/png"?await doc.embedPng(dataUrlBytes(state.logo)):await doc.embedJpg(dataUrlBytes(state.logo))}catch(e){logoEmb=null}}
        const imgCache={};
        adapter={
          measure(t,size,bold,italic){const f=bold?fBold:italic?fIt:fReg;return f.widthOfTextAtSize(String(t),size)},
          newPage(){page=doc.addPage([PW,PH])},
          text(t,x,yTop,size,o){const f=o&&o.bold?fBold:o&&o.italic?fIt:fReg;page.drawText(String(t),{x:x,y:PH-yTop-size*0.82,size:size,font:f,color:rgb(0.05,0.05,0.05)})},
          line(x1,x2,yTop,thick){page.drawLine({start:{x:x1,y:PH-yTop},end:{x:x2,y:PH-yTop},thickness:thick||0.7,color:rgb(0.55,0.55,0.55)})},
          rule(x1,x2,yTop,thick){page.drawLine({start:{x:x1,y:PH-yTop},end:{x:x2,y:PH-yTop},thickness:thick,color:rgb(0.05,0.05,0.05)})},
          async image(img,x,yTop,w,h){const key=img.dataUrl.slice(0,64);if(!imgCache[key]){try{imgCache[key]=img.type==="image/png"?await doc.embedPng(dataUrlBytes(img.dataUrl)):await doc.embedJpg(dataUrlBytes(img.dataUrl))}catch(e){imgCache[key]=null}}const e=imgCache[key];if(e)page.drawImage(e,{x:x,y:PH-yTop-h,width:w,height:h})},
          async logo(w,h){if(logoEmb)page.drawImage(logoEmb,{x:(PW-w)/2,y:PH-M-h,width:w,height:h})},
          async finish(){return await doc.save({useObjectStreams:true})}
        };
      }else{
        const SC=2.6,doc=await PDFDocument.create();let cv=null,ctx=null,pages=0;
        const imgEls={};
        adapter={
          measure(t,size,bold,italic){ctx.font=(italic?"italic ":"")+(bold?"700 ":"400 ")+size+"px Georgia,'Times New Roman',serif";return ctx.measureText(String(t)).width},
          newPage(){if(cv){pages++}cv=document.createElement("canvas");cv.width=Math.round(PW*SC);cv.height=Math.round(PH*SC);ctx=cv.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,cv.width,cv.height);ctx.scale(SC,SC);ctx.fillStyle="#111";adapter._cv=cv},
          text(t,x,yTop,size,o){ctx.font=(o&&o.italic?"italic ":"")+(o&&o.bold?"700 ":"400 ")+size+"px Georgia,'Times New Roman',serif";ctx.fillStyle="#111";ctx.textBaseline="alphabetic";ctx.fillText(String(t),x,yTop+size*0.82)},
          line(x1,x2,yTop,thick){ctx.strokeStyle="#8c8c8c";ctx.lineWidth=thick||0.7;ctx.beginPath();ctx.moveTo(x1,yTop);ctx.lineTo(x2,yTop);ctx.stroke()},
          rule(x1,x2,yTop,thick){ctx.strokeStyle="#111";ctx.lineWidth=thick;ctx.beginPath();ctx.moveTo(x1,yTop);ctx.lineTo(x2,yTop);ctx.stroke()},
          async image(img,x,yTop,w,h){const key=img.dataUrl.slice(0,64);if(!imgEls[key]){imgEls[key]=await new Promise(res=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>res(null);i.src=img.dataUrl})}const i=imgEls[key];if(i)ctx.drawImage(i,x,yTop,w,h)},
          async logo(w,h){if(!imgEls._logo){imgEls._logo=await new Promise(res=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>res(null);i.src=state.logo})}const i=imgEls._logo;if(i)ctx.drawImage(i,(PW-w)/2,M,w,h)},
          async pushPage(){const bl=await new Promise(r=>cv.toBlob(r,"image/png"));const pg=doc.addPage([PW,PH]);const e=await doc.embedPng(await bl.arrayBuffer());pg.drawImage(e,{x:0,y:0,width:PW,height:PH});releaseCanvas(cv)},
          async finish(){return await doc.save({useObjectStreams:true})}
        };
      }
      /* pagination driver */
      let y=M;adapter.newPage();
      const ensure=async h=>{if(y+h>PH-M){if(adapter.pushPage)await adapter.pushPage();adapter.newPage();y=M}};
      const wrap=(text,size,bold,italic,maxW)=>{
        const words=String(text).split(/\s+/).filter(Boolean);const lines=[];let line="";
        words.forEach(w=>{const t=line?line+" "+w:w;if(adapter.measure(t,size,bold,italic)>maxW&&line){lines.push(line);line=w}else line=t});
        if(line)lines.push(line);return lines.length?lines:[""];
      };
      let doneBlocks=0;
      for(const p of paras){
        if(prog.cancelled())throw new Error("__cancelled__");
        if(p.kind==="center"){
          const lines=wrap(p.text,p.size,p.bold,false,CW);await ensure(lines.length*p.size*1.35+ (p.gap||0));
          lines.forEach(L=>{const w=adapter.measure(L,p.size,p.bold,false);adapter.text(L,(PW-w)/2,y,p.size,{bold:p.bold});y+=p.size*1.35});
          y+=p.gap||0;
        }else if(p.kind==="rule"){await ensure(10);adapter.rule(M,PW-M,y+3,p.thick||1);y+=6+(p.gap||0)}
        else if(p.kind==="row"){
          await ensure(16);
          adapter.text(p.left,M,y,11,{});
          if(p.mid){const w=adapter.measure(p.mid,11,false,false);adapter.text(p.mid,(PW-w)/2,y,11,{})}
          const rw=adapter.measure(p.right,11,false,false);adapter.text(p.right,PW-M-rw,y,11,{});y+=16+(p.gap||0);
        }else if(p.kind==="para"){
          const indent=p.indent||0,maxW=CW-indent;
          let text=p.text;
          const lines=wrap(text,p.size,p.bold,p.italic,maxW);
          await ensure(Math.min(lines.length,3)*p.size*1.35);
          lines.forEach(L=>{adapter.text(L,M+indent,y,p.size,{bold:p.bold,italic:p.italic});y+=p.size*1.35});
          if(p.marks!==undefined&&p.marks!==""&&lines.length){const mt="["+p.marks+"]";const mw=adapter.measure(mt,p.size,true,false);adapter.text(mt,PW-M-mw,y-p.size*1.35,p.size,{bold:true})}
          y+=p.gap||0;
        }else if(p.kind==="options"){
          const twoCol=p.items.every(it=>adapter.measure(it,p.size,false,false)<CW*0.46);
          if(twoCol){for(let i=0;i<p.items.length;i+=2){await ensure(p.size*1.35);adapter.text(p.items[i],M+26,y,p.size,{});if(p.items[i+1])adapter.text(p.items[i+1],M+26+CW/2,y,p.size,{});y+=p.size*1.35}}
          else{for(const it of p.items){const lines=wrap(it,p.size,false,false,CW-26);for(const L of lines){await ensure(p.size*1.35);adapter.text(L,M+26,y,p.size,{});y+=p.size*1.35}}}
          y+=p.gap||0;
        }else if(p.kind==="space"){
          for(let i=0;i<p.lines;i++){await ensure(22);adapter.line(M+10,PW-M,y+17,0.7);y+=22}
          y+=p.gap||0;
        }else if(p.kind==="img"){
          const maxW=CW*0.62;let w=Math.min(p.img.w,maxW);let h=p.img.h*(w/p.img.w);if(h>230){w*=230/h;h=230}
          await ensure(h+4);await adapter.image(p.img,(PW-w)/2,y,w,h);y+=h+(p.gap||0);
        }else if(p.kind==="logo"){
          const w=170,h=64;await ensure(h+4);await adapter.logo(w,h);y+=h+4;
        }
        doneBlocks++;prog.update(doneBlocks,kind==="paper"?"Building the question paper…":"Building the answer key…");
        if(doneBlocks%6===0)await uiYield();
      }
      if(adapter.pushPage)await adapter.pushPage();
      prog.indeterminate("Saving the PDF…");
      const bytes=await adapter.finish();prog.done();
      download(new Blob([bytes],{type:"application/pdf"}),kind==="paper"?outName(root,"pdf"):smartName("Answer_Key","pdf"));
      statusBox(s,"ok",(kind==="paper"?"Question paper":"Answer key")+" PDF downloaded — "+allQuestions().length+" questions, total "+totalMarks()+" marks."+(hindi?" Hindi / special-script text was rendered with your device fonts as high-resolution page images, because standard PDF fonts cannot embed Devanagari.":""));
    }catch(e){prog.fail();if(e&&e.message==="__cancelled__")statusBox(s,"info","Export cancelled — no file was downloaded.");else statusBox(s,"err","Export failed: "+esc(e.message||e))}
    endHeavy(hv);
  }
  g("export").addEventListener("click",()=>exportPdf("paper"));
  g("exportkey").addEventListener("click",()=>exportPdf("key"));
  /* ---------- init ---------- */
  HFIELDS.forEach(f=>{const el=root.querySelector('[data-qp-h="'+f[0]+'"]');if(el&&f[0]!=="instructions")el.value=state.header[f[0]]||""});
  renderSections();
};
