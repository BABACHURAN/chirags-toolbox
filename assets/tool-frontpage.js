"use strict";
/* Lazy tool module — Assignment Front Page Generator (Stage 2).
   Loaded on demand by openTool(). Live A4 preview + print-ready A4 PDF
   (vector text via pdf-lib) and high-resolution PNG (canvas), sharing one
   block layout so all three outputs match. No branding or watermark is
   ever added to exports. Profiles are stored in localStorage ONLY when
   the user explicitly opts in. If any field contains Devanagari (Hindi),
   the PDF falls back to a high-resolution canvas rendering, because the
   standard PDF fonts cannot embed Devanagari — the preview/PNG always
   use the device's own fonts. */
RENDER["frontpage"]=function(root){
  const FIELDS=[
    {k:"university",label:"University name",ph:"e.g. University of Delhi"},
    {k:"college",label:"College name",ph:"e.g. Shyam Lal College"},
    {k:"department",label:"Department",ph:"e.g. Department of Physics"},
    {k:"topic",label:"Assignment topic",ph:"e.g. Application of Plasma in Everyday Life"},
    {k:"subject",label:"Subject name",ph:"e.g. Mathematical Physics"},
    {k:"subjectCode",label:"Subject code",ph:"e.g. PH-301"},
    {k:"student",label:"Student name",ph:"e.g. Your full name"},
    {k:"roll",label:"Roll number",ph:"e.g. 24/105"},
    {k:"enroll",label:"Enrollment number",ph:""},
    {k:"course",label:"Course",ph:"e.g. B.Sc. Physical Science with Chemistry"},
    {k:"semester",label:"Semester",ph:"e.g. Semester V"},
    {k:"section",label:"Section",ph:"e.g. A"},
    {k:"teacher",label:"Submitted to",ph:"e.g. Dr. …"},
    {k:"teacherDesig",label:"Teacher designation",ph:"e.g. Assistant Professor"},
    {k:"date",label:"Submission date",type:"date"},
    {k:"session",label:"Academic session",ph:"e.g. 2026–27"}
  ];
  const TEMPLATES={
    classic:{name:"Classic academic — double border",font:"times",align:"center",borderStyle:"double",borderW:2,accent:"#18181b",spacing:1},
    modern:{name:"Modern university cover",font:"helvetica",align:"left",borderStyle:"none",borderW:0,accent:"#18181b",spacing:0.9},
    minimal:{name:"Minimal black-and-white",font:"helvetica",align:"center",borderStyle:"none",borderW:0,accent:"#111111",spacing:0.85},
    elegant:{name:"Elegant decorative border",font:"times",align:"center",borderStyle:"double",borderW:1.5,accent:"#8a6d1f",spacing:1.05},
    professional:{name:"Professional project report",font:"helvetica",align:"left",borderStyle:"single",borderW:1.5,accent:"#18181b",spacing:0.95},
    traditional:{name:"Traditional centered layout",font:"times",align:"center",borderStyle:"single",borderW:2,accent:"#18181b",spacing:1.3}
  };
  const FONT_CSS={times:"Georgia,'Times New Roman',serif",helvetica:"Arial,Helvetica,sans-serif",courier:"'Courier New',monospace"};
  const FONT_PDF={times:["TimesRoman","TimesRomanBold","TimesRomanItalic"],helvetica:["Helvetica","HelveticaBold","HelveticaOblique"],courier:["Courier","CourierBold","CourierOblique"]};
  const state={
    fields:{},hidden:{},custom:[],doctype:"Assignment",customTitle:"",
    template:"classic",font:"times",align:"center",baseSize:13,accent:"#18181b",
    borderStyle:"double",borderW:2,marginMm:20,spacing:1,
    logo:null,logoType:"",logoSize:22,logoPos:"top-center"
  };
  FIELDS.forEach(f=>state.fields[f.k]="");
  let logoImg=null; /* HTMLImageElement for canvas/PNG rendering */
  function fmtDate(v){if(!v)return"";const p=v.split("-");if(p.length!==3)return v;const M=["January","February","March","April","May","June","July","August","September","October","November","December"];const m=parseInt(p[1],10);return parseInt(p[2],10)+" "+(M[m-1]||"")+" "+p[0]}
  function docTitle(){return state.doctype==="Custom"?(state.customTitle||"Assignment"):state.doctype}
  function hasHindi(){const all=Object.values(state.fields).join(" ")+docTitle()+state.custom.map(c=>c.label+c.value).join(" ");
    /* canvas rendering is needed for Devanagari and for any character the
       standard WinAnsi PDF fonts cannot encode (₹, emoji, other scripts) */
    const extra=new Set([0x2013,0x2014,0x2018,0x2019,0x201C,0x201D,0x2022,0x2026,0x20AC,0x2122]);
    for(const ch of all){const c=ch.codePointAt(0);if(c>255&&!extra.has(c))return true}
    return /[ऀ-ॿ]/.test(all)}
  /* ---------- shared block layout ---------- */
  function blocks(){
    const f=state.fields,H=state.hidden,out=[];
    const T=(text,o)=>{if(text&&String(text).trim())out.push(Object.assign({kind:"text",text:String(text).trim()},o||{}))};
    const vis=k=>!H[k];
    if(vis("university"))T(f.university,{rel:1.85,bold:true,gap:0.5});
    if(vis("college"))T(f.college,{rel:1.3,bold:true,gap:0.35});
    if(vis("department"))T(f.department,{rel:1.02,gap:0.3});
    if(state.logo&&state.logoPos==="top-center")out.push({kind:"logo",gap:0.6});
    out.push({kind:"space",h:1.6});
    T(docTitle().toUpperCase(),{rel:2.1,bold:true,color:(state.template==="modern"||state.template==="professional")?"accent":"ink",gap:0.4});
    out.push({kind:"rule",gap:0.7});
    if(vis("topic"))T("“"+f.topic+"”",{rel:1.22,italic:true,gap:0.5});
    if(vis("subject")&&f.subject)T("Subject: "+f.subject+(vis("subjectCode")&&f.subjectCode?" ("+f.subjectCode+")":""),{rel:1.08,gap:0.3});
    else if(vis("subjectCode"))T("Subject code: "+f.subjectCode,{rel:1.08,gap:0.3});
    state.custom.forEach(c=>{if(c.label||c.value)T((c.label?c.label+": ":"")+(c.value||""),{rel:1.02,gap:0.25})});
    out.push({kind:"space",h:2.2});
    if(vis("student")&&f.student){T("SUBMITTED BY",{rel:0.78,bold:true,color:"muted",gap:0.25});T(f.student,{rel:1.45,bold:true,gap:0.3})}
    const det=[];
    if(vis("roll")&&f.roll)det.push("Roll No.: "+f.roll);
    if(vis("enroll")&&f.enroll)det.push("Enrollment No.: "+f.enroll);
    if(vis("course")&&f.course)det.push(f.course);
    const cs=[vis("semester")?f.semester:"",vis("section")&&f.section?"Section "+f.section:""].filter(Boolean).join("  ·  ");
    if(cs)det.push(cs);
    det.forEach(d=>T(d,{rel:1.0,gap:0.22}));
    out.push({kind:"space",h:1.6});
    if(vis("teacher")&&f.teacher){T("SUBMITTED TO",{rel:0.78,bold:true,color:"muted",gap:0.25});T(f.teacher,{rel:1.2,bold:true,gap:0.2});if(vis("teacherDesig"))T(f.teacherDesig,{rel:1.0,gap:0.2})}
    out.push({kind:"flex"});
    const foot=[];
    if(vis("session")&&f.session)foot.push("Session: "+f.session);
    if(vis("date")&&f.date)foot.push("Date: "+fmtDate(f.date));
    if(foot.length)out.push({kind:"foot",items:foot,gap:0});
    return out;
  }
  /* ---------- HTML ---------- */
  root.innerHTML='<div class="panel"><h2>Details</h2>'
    +'<label class="f">Document title</label><select data-fp-doctype aria-label="Document title"><option>Assignment</option><option>Practical File</option><option>Project Report</option><option>Lab Record</option><option>Custom</option></select>'
    +'<div data-fp-customtitle-wrap class="hidden"><label class="f">Custom title</label><input type="text" data-fp-customtitle placeholder="e.g. Industrial Training Report"></div>'
    +FIELDS.map(f=>'<label class="f" for="fp-'+f.k+'">'+f.label+'</label><input type="'+(f.type||"text")+'" id="fp-'+f.k+'" name="fp-'+f.k+'" data-fp-field="'+f.k+'" placeholder="'+esc(f.ph||"")+'">').join("")
    +'<h3>Custom fields</h3><div data-fp-customlist></div><button type="button" class="btn small" data-fp-addcustom>Add custom field</button>'
    +'<h3>Show / hide fields</h3><div data-fp-vislist>'+FIELDS.map(f=>'<label class="checkline"><input type="checkbox" data-fp-vis="'+f.k+'" checked> '+f.label+'</label>').join("")+'</div>'
    +'</div>'
    +'<div class="panel"><h2>Design</h2>'
    +'<label class="f">Template</label><select data-fp-template aria-label="Template">'+Object.keys(TEMPLATES).map(k=>'<option value="'+k+'">'+TEMPLATES[k].name+'</option>').join("")+'</select>'
    +'<div class="row"><div><label class="f">Font</label><select data-fp-set="font" aria-label="Font family"><option value="times">Times (serif)</option><option value="helvetica">Helvetica (sans)</option><option value="courier">Courier (mono)</option></select></div>'
    +'<div><label class="f">Text alignment</label><select data-fp-set="align" aria-label="Text alignment"><option value="center">Centred</option><option value="left">Left</option></select></div></div>'
    +'<div class="row"><div><label class="f">Base font size (pt)</label><input type="number" data-fp-set="baseSize" min="10" max="17" step="0.5" value="13"></div>'
    +'<div><label class="f">Accent colour</label><input type="color" data-fp-set="accent" value="#18181b" aria-label="Accent colour"></div></div>'
    +'<div class="row"><div><label class="f">Border style</label><select data-fp-set="borderStyle" aria-label="Border style"><option value="double">Double</option><option value="single">Single</option><option value="dashed">Dashed</option><option value="none">None</option></select></div>'
    +'<div><label class="f">Border thickness (pt)</label><input type="number" data-fp-set="borderW" min="0" max="6" step="0.5" value="2"></div></div>'
    +'<div class="row"><div><label class="f">Page margin (mm)</label><input type="number" data-fp-set="marginMm" min="10" max="32" value="20"></div>'
    +'<div><label class="f">Spacing</label><input type="range" data-fp-set="spacing" min="0.6" max="1.8" step="0.05" value="1" aria-label="Spacing"></div></div>'
    +'<h3>Logo</h3><label class="f">College / university logo (optional, stays on this device)</label><input type="file" data-fp-logo accept="image/*" aria-label="Choose logo image">'
    +'<div class="row"><div><label class="f">Logo size (% of page width)</label><input type="range" data-fp-set="logoSize" min="8" max="40" value="22" aria-label="Logo size percent"></div>'
    +'<div><label class="f">Logo position</label><select data-fp-set="logoPos" aria-label="Logo position"><option value="top-center">Top centre</option><option value="top-left">Top left corner</option><option value="top-right">Top right corner</option></select></div></div>'
    +'<div data-fp-logoprev></div>'
    +'</div>'
    +'<div class="panel"><h2>Student profiles</h2>'
    +'<label class="checkline"><input type="checkbox" data-fp-optin> Save profiles on this device (local storage only — nothing is uploaded)</label>'
    +'<div class="row"><div><label class="f">Profile name</label><input type="text" data-fp-profilename placeholder="e.g. My details — Sem 5"></div></div>'
    +'<div class="row" style="margin-top:8px"><button type="button" class="btn" data-fp-saveprofile>Save profile</button><button type="button" class="btn" data-fp-loadprofile>Load selected</button><button type="button" class="btn danger" data-fp-delprofile>Delete selected</button></div>'
    +'<label class="f">Saved profiles</label><select data-fp-profilesel aria-label="Saved profiles"><option value="">— none —</option></select>'
    +'<p class="kbd-note">Profiles are only read or written while the box above is ticked.</p></div>'
    +'<div class="panel"><h2>Live A4 preview</h2><div data-fp-pagewrap style="max-width:520px;margin:0 auto"><div data-fp-page style="position:relative;width:100%;aspect-ratio:210/297;background:#fff;color:#111;border:1px solid var(--line);overflow:hidden"></div></div>'
    +'<p class="kbd-note">Fonts are standard system / PDF fonts (Times, Helvetica, Courier) — nothing is downloaded. Hindi / Devanagari text renders with your device fonts; in the PDF it is drawn as a high-resolution image page so it stays correct offline.</p>'
    +outNameRow("Assignment_Front_Page","pdf")
    +'<div class="row" style="margin-top:14px"><button type="button" class="btn primary" data-fp-pdf>Download A4 PDF</button><button type="button" class="btn" data-fp-png>Download PNG (300 DPI)</button></div>'
    +'<div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");
  const g=a=>root.querySelector("[data-fp-"+a+"]");
  onToolCleanup(()=>{logoImg=null;state.logo=null});
  /* ---------- preview ---------- */
  let pvQueued=false;
  function renderPreview(){
    if(pvQueued)return;pvQueued=true;
    requestAnimationFrame(()=>{pvQueued=false;
      const page=g("page");if(!page||!page.clientWidth)return;
      const W=page.clientWidth,scale=W/595.28,margin=state.marginMm*2.83465*scale;
      const accent=state.accent,align=state.align;
      let h="";
      /* borders + template furniture, in CSS pixels */
      const inset=margin*0.55,bw=Math.max(1,state.borderW*scale);
      if(state.template==="modern")h+='<div style="position:absolute;top:0;left:0;right:0;height:'+(14*scale)+'px;background:'+accent+'"></div>';
      if(state.borderStyle==="double")h+='<div style="position:absolute;inset:'+inset+'px;border:'+bw+'px solid #111"></div><div style="position:absolute;inset:'+(inset+6*scale)+'px;border:1px solid #111"></div>';
      else if(state.borderStyle==="single")h+='<div style="position:absolute;inset:'+inset+'px;border:'+bw+'px solid #111"></div>';
      else if(state.borderStyle==="dashed")h+='<div style="position:absolute;inset:'+inset+'px;border:'+bw+'px dashed #111"></div>';
      if(state.template==="elegant"&&state.borderStyle!=="none"){const d=10*scale;["top:"+inset+"px;left:"+inset+"px","top:"+inset+"px;right:"+inset+"px","bottom:"+inset+"px;left:"+inset+"px","bottom:"+inset+"px;right:"+inset+"px"].forEach(p=>{h+='<div style="position:absolute;'+p+';width:'+d+'px;height:'+d+'px;background:'+accent+';transform:rotate(45deg)"></div>'})}
      if(state.logo&&state.logoPos!=="top-center"){const lw=W*state.logoSize/100;const pos=state.logoPos==="top-left"?"left:"+margin+"px":"right:"+margin+"px";h+='<img alt="" src="'+state.logo+'" style="position:absolute;top:'+margin+'px;'+pos+';width:'+lw+'px;height:auto">'}
      h+='<div style="position:absolute;inset:0;padding:'+margin+'px;display:flex;flex-direction:column;text-align:'+align+';font-family:'+FONT_CSS[state.font]+'">';
      blocks().forEach(b=>{
        const gap=(b.gap||0)*14*state.spacing*scale;
        if(b.kind==="space"){h+='<div style="height:'+(b.h*14*state.spacing*scale)+'px"></div>'}
        else if(b.kind==="flex"){h+='<div style="flex:1"></div>'}
        else if(b.kind==="logo"){const lw=(595.28*state.logoSize/100)*scale;h+='<div style="margin-bottom:'+gap+'px;text-align:center"><img alt="" src="'+state.logo+'" style="width:'+lw+'px;height:auto"></div>'}
        else if(b.kind==="rule"){if(state.template!=="minimal"&&state.template!=="modern")h+='<div style="margin:0 '+(align==="center"?"auto":"0")+' '+gap+'px;height:'+Math.max(1,2*scale)+'px;width:38%;background:'+accent+'"></div>';else h+='<div style="height:'+gap+'px"></div>'}
        else if(b.kind==="foot"){h+='<div style="display:flex;justify-content:'+(align==="center"?"center":"space-between")+';gap:16px;font-size:'+(state.baseSize*scale)+'px;border-top:1px solid #ccc;padding-top:'+(8*scale)+'px">'+b.items.map(i=>'<span>'+esc(i)+'</span>').join("")+'</div>'}
        else{const col=b.color==="accent"?accent:b.color==="muted"?"#666":"#111";h+='<div style="font-size:'+(b.rel*state.baseSize*scale)+'px;font-weight:'+(b.bold?"700":"400")+';font-style:'+(b.italic?"italic":"normal")+';line-height:1.25;margin-bottom:'+gap+'px;color:'+col+'">'+esc(b.text)+'</div>'}
      });
      h+="</div>";
      page.innerHTML=h;
    });
  }
  function syncControls(){
    g("doctype").value=state.doctype;g("customtitle").value=state.customTitle;
    g("customtitle-wrap").classList.toggle("hidden",state.doctype!=="Custom");
    g("template").value=state.template;
    root.querySelector('[data-fp-set="font"]').value=state.font;
    root.querySelector('[data-fp-set="align"]').value=state.align;
    root.querySelector('[data-fp-set="baseSize"]').value=state.baseSize;
    root.querySelector('[data-fp-set="accent"]').value=state.accent;
    root.querySelector('[data-fp-set="borderStyle"]').value=state.borderStyle;
    root.querySelector('[data-fp-set="borderW"]').value=state.borderW;
    root.querySelector('[data-fp-set="marginMm"]').value=state.marginMm;
    root.querySelector('[data-fp-set="spacing"]').value=state.spacing;
    root.querySelector('[data-fp-set="logoSize"]').value=state.logoSize;
    root.querySelector('[data-fp-set="logoPos"]').value=state.logoPos;
    FIELDS.forEach(f=>{const el=root.querySelector('[data-fp-field="'+f.k+'"]');if(el)el.value=state.fields[f.k]||"";const v=root.querySelector('[data-fp-vis="'+f.k+'"]');if(v)v.checked=!state.hidden[f.k]});
    renderCustomList();
  }
  function renderCustomList(){
    const box=g("customlist");if(!box)return;
    box.innerHTML=state.custom.map((c,i)=>'<div class="row" style="margin-bottom:6px"><div><label class="f">Label '+(i+1)+'</label><input type="text" data-fp-clabel="'+i+'" value="'+esc(c.label)+'" placeholder="e.g. Group"></div><div><label class="f">Value '+(i+1)+'</label><input type="text" data-fp-cvalue="'+i+'" value="'+esc(c.value)+'" placeholder="e.g. B"></div><div style="flex:0 0 auto;align-self:end"><button type="button" class="btn small danger" data-fp-delcustom="'+i+'" aria-label="Remove custom field '+(i+1)+'">Remove</button></div></div>').join("")||'<p class="kbd-note">No custom fields yet.</p>';
    a11yFix(box);
  }
  /* ---------- events ---------- */
  root.addEventListener("input",e=>{
    const t=e.target;
    if(t.dataset.fpField!==undefined&&t.dataset.fpField)state.fields[t.dataset.fpField]=t.value;
    else if(t.dataset.fpSet){const k=t.dataset.fpSet;state[k]=(k==="accent"||k==="font"||k==="align"||k==="borderStyle"||k==="logoPos")?t.value:(Number(t.value)||state[k])}
    else if(t.dataset.fpCustomtitle!==undefined&&t.hasAttribute("data-fp-customtitle"))state.customTitle=t.value;
    else if(t.dataset.fpClabel!==undefined)state.custom[Number(t.dataset.fpClabel)].label=t.value;
    else if(t.dataset.fpCvalue!==undefined)state.custom[Number(t.dataset.fpCvalue)].value=t.value;
    renderPreview();
  });
  root.addEventListener("change",e=>{
    const t=e.target;
    if(t.dataset.fpField)state.fields[t.dataset.fpField]=t.value;
    if(t.dataset.fpSet){const k=t.dataset.fpSet;if(["font","align","borderStyle","logoPos","accent"].includes(k))state[k]=t.value}
    if(t.hasAttribute("data-fp-doctype")){state.doctype=t.value;g("customtitle-wrap").classList.toggle("hidden",state.doctype!=="Custom")}
    if(t.hasAttribute("data-fp-template")){const T=TEMPLATES[t.value];state.template=t.value;state.font=T.font;state.align=T.align;state.borderStyle=T.borderStyle;state.borderW=T.borderW;state.accent=T.accent;state.spacing=T.spacing;syncControls()}
    if(t.dataset.fpVis){state.hidden[t.dataset.fpVis]=!t.checked}
    renderPreview();
  });
  root.addEventListener("click",e=>{
    const add=e.target.closest("[data-fp-addcustom]");if(add){state.custom.push({label:"",value:""});renderCustomList();renderPreview();return}
    const del=e.target.closest("[data-fp-delcustom]");if(del){state.custom.splice(Number(del.dataset.fpDelcustom),1);renderCustomList();renderPreview();return}
  });
  g("logo").addEventListener("change",()=>{
    const f=g("logo").files[0];if(!f)return;
    const rd=new FileReader();
    /* v1.2.1: the input is reset only once the read has finished —
       resetting value="" while a read of the picked file is still in
       flight can revoke Android's access to it (NotReadableError).
       The logo itself is kept as a data URL in memory either way. */
    rd.onload=()=>{state.logo=rd.result;state.logoType=f.type;
      const img=new Image();img.onload=()=>{logoImg=img;renderPreview()};img.src=state.logo;
      g("logoprev").innerHTML='<p class="kbd-note">Logo added ('+fmtBytes(f.size)+'). It is kept in memory only, unless you save it inside a profile below.</p>';
      g("logo").value="";};
    rd.onerror=()=>{g("logo").value=""};
    rd.readAsDataURL(f);
  });
  window.addEventListener("resize",renderPreview);
  onToolCleanup(()=>window.removeEventListener("resize",renderPreview));
  /* ---------- profiles (explicit opt-in only) ---------- */
  const PKEY="ptb-fp-profiles";
  function readProfiles(){try{return JSON.parse(localStorage.getItem(PKEY)||"{}")}catch(e){return{}}}
  function refreshProfileSel(){const all=readProfiles();g("profilesel").innerHTML='<option value="">— none —</option>'+Object.keys(all).map(n=>'<option>'+esc(n)+'</option>').join("")}
  function optinOn(){return root.querySelector("[data-fp-optin]").checked}
  g("saveprofile").addEventListener("click",()=>{
    if(!optinOn()){statusBox(s,"err","Tick “Save profiles on this device” first — profiles are never saved without your permission.");return}
    const name=g("profilename").value.trim();if(!name){statusBox(s,"err","Give the profile a name first.");return}
    const all=readProfiles();
    all[name]={fields:Object.assign({},state.fields),hidden:Object.assign({},state.hidden),custom:state.custom.map(c=>({label:c.label,value:c.value})),doctype:state.doctype,customTitle:state.customTitle,template:state.template,font:state.font,align:state.align,baseSize:state.baseSize,accent:state.accent,borderStyle:state.borderStyle,borderW:state.borderW,marginMm:state.marginMm,spacing:state.spacing,logoSize:state.logoSize,logoPos:state.logoPos,logo:(state.logo&&state.logo.length<350000)?state.logo:null};
    try{localStorage.setItem(PKEY,JSON.stringify(all))}catch(e){statusBox(s,"err","Could not save — device storage is full or blocked.");return}
    refreshProfileSel();g("profilesel").value=name;statusBox(s,"ok","Profile “"+esc(name)+"” saved on this device.");
  });
  g("loadprofile").addEventListener("click",()=>{
    if(!optinOn()){statusBox(s,"err","Tick “Save profiles on this device” first.");return}
    const name=g("profilesel").value;const p=readProfiles()[name];if(!p){statusBox(s,"err","Choose a saved profile first.");return}
    Object.assign(state.fields,p.fields||{});state.hidden=p.hidden||{};state.custom=p.custom||[];state.doctype=p.doctype||"Assignment";state.customTitle=p.customTitle||"";state.template=p.template||"classic";state.font=p.font||"times";state.align=p.align||"center";state.baseSize=p.baseSize||13;state.accent=/^#[0-9a-fA-F]{6}$/.test(p.accent||"")?p.accent:"#18181b" /* saved profiles are user data: only a plain hex colour may reach the preview's style attributes */;state.borderStyle=p.borderStyle||"double";state.borderW=p.borderW||2;state.marginMm=p.marginMm||20;state.spacing=p.spacing||1;state.logoSize=p.logoSize||22;state.logoPos=p.logoPos||"top-center";
    if(p.logo){state.logo=p.logo;const img=new Image();img.onload=()=>{logoImg=img;renderPreview()};img.src=p.logo}else{state.logo=null;logoImg=null}
    syncControls();renderPreview();statusBox(s,"ok","Profile “"+esc(name)+"” loaded.");
  });
  g("delprofile").addEventListener("click",()=>{
    if(!optinOn()){statusBox(s,"err","Tick “Save profiles on this device” first.");return}
    const name=g("profilesel").value;if(!name){statusBox(s,"err","Choose a saved profile first.");return}
    const all=readProfiles();delete all[name];try{localStorage.setItem(PKEY,JSON.stringify(all))}catch(e){}
    refreshProfileSel();statusBox(s,"ok","Profile “"+esc(name)+"” deleted from this device.");
  });
  refreshProfileSel();
  /* ---------- canvas renderer (PNG + Hindi PDF fallback) ---------- */
  function drawCanvas(ctx,W,H){
    const sc=W/595.28,margin=state.marginMm*2.83465,accent=state.accent;
    ctx.save();ctx.fillStyle="#ffffff";ctx.fillRect(0,0,W,H);ctx.scale(sc,sc);
    const PW=595.28,PH=841.89,cw=PW-margin*2;
    const fam=FONT_CSS[state.font];
    const setFont=(rel,bold,italic)=>{ctx.font=(italic?"italic ":"")+(bold?"700 ":"400 ")+(rel*state.baseSize)+"px "+fam};
    const colOf=c=>c==="accent"?accent:c==="muted"?"#666666":"#111111";
    if(state.template==="modern"){ctx.fillStyle=accent;ctx.fillRect(0,0,PW,14)}
    const inset=margin*0.55;
    ctx.strokeStyle="#111111";
    if(state.borderStyle==="double"){ctx.lineWidth=state.borderW;ctx.strokeRect(inset,inset,PW-inset*2,PH-inset*2);ctx.lineWidth=1;ctx.strokeRect(inset+6,inset+6,PW-(inset+6)*2,PH-(inset+6)*2)}
    else if(state.borderStyle==="single"){ctx.lineWidth=state.borderW;ctx.strokeRect(inset,inset,PW-inset*2,PH-inset*2)}
    else if(state.borderStyle==="dashed"){ctx.lineWidth=state.borderW;ctx.setLineDash([8,5]);ctx.strokeRect(inset,inset,PW-inset*2,PH-inset*2);ctx.setLineDash([])}
    if(state.template==="elegant"&&state.borderStyle!=="none"){ctx.fillStyle=accent;[[inset,inset],[PW-inset,inset],[inset,PH-inset],[PW-inset,PH-inset]].forEach(p=>{ctx.save();ctx.translate(p[0],p[1]);ctx.rotate(Math.PI/4);ctx.fillRect(-5,-5,10,10);ctx.restore()})}
    if(logoImg&&state.logoPos!=="top-center"){const lw=PW*state.logoSize/100,lh=lw*logoImg.height/logoImg.width;const x=state.logoPos==="top-left"?margin:PW-margin-lw;ctx.drawImage(logoImg,x,margin,lw,lh)}
    ctx.textBaseline="alphabetic";
    const alignX=state.align==="center"?PW/2:margin;
    ctx.textAlign=state.align==="center"?"center":"left";
    let y=margin+state.baseSize*1.9;
    const footBlocks=[];
    blocks().forEach(b=>{
      if(b.kind==="space"){y+=b.h*14*state.spacing;return}
      if(b.kind==="flex"){return}
      if(b.kind==="foot"){footBlocks.push(b);return}
      if(b.kind==="logo"){if(logoImg){const lw=PW*state.logoSize/100,lh=lw*logoImg.height/logoImg.width;ctx.drawImage(logoImg,(PW-lw)/2,y-state.baseSize,lw,lh);y+=lh+(b.gap||0)*14*state.spacing}return}
      if(b.kind==="rule"){if(state.template!=="minimal"&&state.template!=="modern"){ctx.fillStyle=accent;const rw=cw*0.38;ctx.fillRect(state.align==="center"?(PW-rw)/2:margin,y-6,rw,2)}y+=(b.gap||0)*14*state.spacing;return}
      setFont(b.rel,b.bold,b.italic);ctx.fillStyle=colOf(b.color);
      /* shrink to fit one line, else wrap centred */
      let size=b.rel*state.baseSize;
      while(ctx.measureText(b.text).width>cw&&size>7){size-=0.5;setFont(b.rel*(size/(b.rel*state.baseSize)),b.bold,b.italic)}
      const words=b.text.split(/\s+/);const lines=[];let line="";
      words.forEach(w=>{const t=line?line+" "+w:w;if(ctx.measureText(t).width>cw&&line){lines.push(line);line=w}else line=t});
      if(line)lines.push(line);
      lines.forEach(L=>{ctx.fillText(L,alignX,y);y+=size*1.25});
      y+=(b.gap||0)*14*state.spacing;
    });
    footBlocks.forEach(b=>{
      const fy=PH-margin-6;ctx.strokeStyle="#cccccc";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(margin,fy-state.baseSize-8);ctx.lineTo(PW-margin,fy-state.baseSize-8);ctx.stroke();
      setFont(1,false,false);ctx.fillStyle="#111111";
      if(state.align==="center"){ctx.textAlign="center";ctx.fillText(b.items.join("    ·    "),PW/2,fy)}
      else{ctx.textAlign="left";ctx.fillText(b.items[0]||"",margin,fy);if(b.items[1]){ctx.textAlign="right";ctx.fillText(b.items[1],PW-margin,fy)}}
    });
    ctx.restore();
  }
  /* ---------- PDF (vector) renderer ---------- */
  async function exportPdfVector(){
    await libPdfLib();
    const doc=await PDFDocument.create();
    const page=doc.addPage([595.28,841.89]);
    const PW=595.28,PH=841.89,margin=state.marginMm*2.83465,cw=PW-margin*2;
    const F=FONT_PDF[state.font];
    const fReg=await doc.embedFont(StandardFonts[F[0]]),fBold=await doc.embedFont(StandardFonts[F[1]]),fIt=await doc.embedFont(StandardFonts[F[2]]);
    const fontOf=b=>b.bold?fBold:b.italic?fIt:fReg;
    const hx=state.accent;const an=parseInt(hx.slice(1),16);const aCol=rgb(((an>>16)&255)/255,((an>>8)&255)/255,(an&255)/255);
    const ink=rgb(0.07,0.07,0.07),muted=rgb(0.4,0.4,0.4);
    const colOf=c=>c==="accent"?aCol:c==="muted"?muted:ink;
    if(state.template==="modern")page.drawRectangle({x:0,y:PH-14,width:PW,height:14,color:aCol});
    const inset=margin*0.55,black=rgb(0.07,0.07,0.07);
    if(state.borderStyle==="double"){page.drawRectangle({x:inset,y:inset,width:PW-inset*2,height:PH-inset*2,borderColor:black,borderWidth:state.borderW});page.drawRectangle({x:inset+6,y:inset+6,width:PW-(inset+6)*2,height:PH-(inset+6)*2,borderColor:black,borderWidth:1})}
    else if(state.borderStyle==="single")page.drawRectangle({x:inset,y:inset,width:PW-inset*2,height:PH-inset*2,borderColor:black,borderWidth:state.borderW});
    else if(state.borderStyle==="dashed")page.drawRectangle({x:inset,y:inset,width:PW-inset*2,height:PH-inset*2,borderColor:black,borderWidth:state.borderW,borderDashArray:[8,5]});
    if(state.template==="elegant"&&state.borderStyle!=="none")[[inset,inset],[PW-inset,inset],[inset,PH-inset],[PW-inset,PH-inset]].forEach(p=>page.drawRectangle({x:p[0]-5,y:p[1]-5,width:10,height:10,color:aCol,rotate:degrees(45)}));
    let logoEmbed=null,logoDims=null;
    if(state.logo){
      try{
        if(state.logoType==="image/png")logoEmbed=await doc.embedPng(state.logo);
        else if(state.logoType==="image/jpeg")logoEmbed=await doc.embedJpg(state.logo);
        else if(logoImg){const c=document.createElement("canvas");c.width=logoImg.width;c.height=logoImg.height;c.getContext("2d").drawImage(logoImg,0,0);const bl=await new Promise(r=>c.toBlob(r,"image/png"));logoEmbed=await doc.embedPng(await bl.arrayBuffer());releaseCanvas(c)}
        if(logoEmbed)logoDims=logoEmbed.scale(1);
      }catch(e){logoEmbed=null}
    }
    if(logoEmbed&&state.logoPos!=="top-center"){const lw=PW*state.logoSize/100,lh=lw*logoDims.height/logoDims.width;const x=state.logoPos==="top-left"?margin:PW-margin-lw;page.drawImage(logoEmbed,{x:x,y:PH-margin-lh,width:lw,height:lh})}
    let y=PH-margin-state.baseSize*0.6; /* y = baseline cursor from top */
    const footBlocks=[];
    const drawLine=(text,b)=>{
      const font=fontOf(b);let size=b.rel*state.baseSize;
      while(font.widthOfTextAtSize(text,size)>cw&&size>7)size-=0.5;
      const words=text.split(/\s+/);const lines=[];let line="";
      words.forEach(w=>{const t=line?line+" "+w:w;if(font.widthOfTextAtSize(t,size)>cw&&line){lines.push(line);line=w}else line=t});
      if(line)lines.push(line);
      lines.forEach(L=>{const w=font.widthOfTextAtSize(L,size);const x=state.align==="center"?(PW-w)/2:margin;page.drawText(L,{x:x,y:y-size,size:size,font:font,color:colOf(b.color)});y-=size*1.25});
    };
    blocks().forEach(b=>{
      if(b.kind==="space"){y-=b.h*14*state.spacing;return}
      if(b.kind==="flex")return;
      if(b.kind==="foot"){footBlocks.push(b);return}
      if(b.kind==="logo"){if(logoEmbed){const lw=PW*state.logoSize/100,lh=lw*logoDims.height/logoDims.width;page.drawImage(logoEmbed,{x:(PW-lw)/2,y:y-lh,width:lw,height:lh});y-=lh+(b.gap||0)*14*state.spacing}return}
      if(b.kind==="rule"){if(state.template!=="minimal"&&state.template!=="modern"){const rw=cw*0.38;page.drawRectangle({x:state.align==="center"?(PW-rw)/2:margin,y:y-2,width:rw,height:2,color:aCol})}y-=(b.gap||0)*14*state.spacing;return}
      drawLine(b.text,b);y-=(b.gap||0)*14*state.spacing;
    });
    footBlocks.forEach(b=>{
      const fy=margin+16;page.drawLine({start:{x:margin,y:fy+state.baseSize+6},end:{x:PW-margin,y:fy+state.baseSize+6},thickness:1,color:rgb(0.8,0.8,0.8)});
      const txt=b.items.join("    ·    ");
      if(state.align==="center"){const w=fReg.widthOfTextAtSize(txt,state.baseSize);page.drawText(txt,{x:(PW-w)/2,y:fy,size:state.baseSize,font:fReg,color:ink})}
      else{page.drawText(b.items[0]||"",{x:margin,y:fy,size:state.baseSize,font:fReg,color:ink});if(b.items[1]){const w=fReg.widthOfTextAtSize(b.items[1],state.baseSize);page.drawText(b.items[1],{x:PW-margin-w,y:fy,size:state.baseSize,font:fReg,color:ink})}}
    });
    return await doc.save({useObjectStreams:true});
  }
  const prog=createProgress(s);
  g("pdf").addEventListener("click",async()=>{
    const hv=beginHeavy("frontpage-pdf");if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    prog.start({total:1,unit:"pages",stage:"Building the A4 cover…",cancellable:false});
    try{
      let bytes,hindi=false;
      if(hasHindi()){
        hindi=true;prog.indeterminate("Rendering with device fonts (Hindi text)…");
        const cv=document.createElement("canvas");cv.width=1654;cv.height=2339;
        drawCanvas(cv.getContext("2d"),cv.width,cv.height);
        const bl=await new Promise(r=>cv.toBlob(r,"image/png"));releaseCanvas(cv);
        await libPdfLib();const doc=await PDFDocument.create();const pg=doc.addPage([595.28,841.89]);
        const img=await doc.embedPng(await bl.arrayBuffer());pg.drawImage(img,{x:0,y:0,width:595.28,height:841.89});
        bytes=await doc.save({useObjectStreams:true});
      }else{
        prog.indeterminate("Drawing vector text…");
        bytes=await exportPdfVector();
      }
      prog.done();
      download(new Blob([bytes],{type:"application/pdf"}),outName(root,"pdf"));
      statusBox(s,"ok","Print-ready A4 PDF downloaded — no toolbox branding or watermark on the cover."+(hindi?" Hindi text was rendered with your device fonts as a high-resolution image page, because standard PDF fonts cannot embed Devanagari.":" Text stays selectable vector text."));
    }catch(e){prog.fail();statusBox(s,"err","PDF export failed: "+esc(e.message||e))}
    endHeavy(hv);
  });
  g("png").addEventListener("click",async()=>{
    const hv=beginHeavy("frontpage-png");if(!hv){statusBox(s,"info","Another heavy task is already running — wait for it to finish first.");return}
    prog.start({total:1,unit:"pages",stage:"Rendering 300 DPI PNG…",cancellable:false});
    try{
      const cv=document.createElement("canvas");cv.width=2480;cv.height=3508;
      drawCanvas(cv.getContext("2d"),cv.width,cv.height);
      const bl=await new Promise(r=>cv.toBlob(r,"image/png"));releaseCanvas(cv);
      prog.done();
      download(bl,smartName((state.fields.student||"Front_Page").replace(/\s+/g,"_"),"png"));
      statusBox(s,"ok","PNG downloaded at 2480 × 3508 px (300 DPI A4) — no branding on the image.");
    }catch(e){prog.fail();statusBox(s,"err","PNG export failed: "+esc(e.message||e))}
    endHeavy(hv);
  });
  syncControls();
  renderPreview();
};
