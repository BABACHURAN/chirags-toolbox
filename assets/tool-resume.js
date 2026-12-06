"use strict";
/* Resume / CV Builder — v1.3.1 rebuild.
   Local only: no network, no automatic persistence of personal data.
   Structured data model + six real templates + a jsPDF engine with
   measured wrapping, collision-aware right-aligned dates, hanging
   bullets and dual-column pagination. Preview renders the actual
   exported PDF through the app's pdf.js integration, so preview and
   export are the same document.
   PDF text uses jsPDF's built-in Latin fonts only (Latin-1). Names or
   text in Devanagari / other non-Latin scripts stay editable in the
   editor but cannot appear in the exported PDF — the UI says so
   before the user types, and the engine refuses to silently corrupt
   them (it reports the unsupported characters instead).
   Pure engine/model code lives between the RESUME-CORE markers so a
   Node harness can exercise layout math with a stub jsPDF. */
/*RESUME-CORE-START*/
const RS_KEY="ptb-resume-profiles";
const RS_MAX_SECTIONS=30, RS_MAX_ITEMS=40, RS_MAX_PROFILES=30;
const RS_LATIN_OK=/^[\x20-\x7e\n\r\t\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u00b7\u00d7\u2192]*$/;
const RS_PAPERS={a4:{w:210,h:297,label:"A4 — 210 × 297 mm"},letter:{w:215.9,h:279.4,label:"US Letter — 215.9 × 279.4 mm"}};
const RS_FONTS={helvetica:"Helvetica",times:"Times (serif)",courier:"Courier (mono)"};
const RS_DENSITY={
  compact:{label:"Compact",fontDelta:-1,spacing:1.05,sectionGap:2.5,afterHeading:1.2,entryGap:2},
  balanced:{label:"Balanced",fontDelta:0,spacing:1.2,sectionGap:4,afterHeading:1.6,entryGap:3},
  spacious:{label:"Spacious",fontDelta:0.5,spacing:1.35,sectionGap:5.5,afterHeading:2,entryGap:4}};
const RS_TEMPLATES=[
  {id:"classic",name:"Classic ATS",cols:1,font:"helvetica",accent:"#1a1a1a",nameSize:20,order:null,
   use:"Any application where the CV is read by an ATS first. The safest choice.",
   blurb:"Single column, black and white, dividers under headings, right-aligned dates, hanging bullets."},
  {id:"modern",name:"Modern Minimal",cols:1,font:"helvetica",accent:"#1f4e79",nameSize:22,order:null,
   use:"General applications where a clean, slightly warmer look is fine and an ATS still matters.",
   blurb:"Single column, one restrained accent colour, balanced whitespace, thin accent rules."},
  {id:"academic",name:"Academic CV",cols:1,font:"times",accent:"#1a1a1a",nameSize:20,order:["education","research"],
   use:"Research, teaching, PhD or scholarship applications where education and publications lead.",
   blurb:"Serif type, education and research first, publications, conferences and scholarships. Multi-page friendly."},
  {id:"executive",name:"Executive",cols:1,font:"helvetica",accent:"#1a1a1a",nameSize:24,order:null,
   use:"Senior, leadership or management roles where a strong summary and track record lead.",
   blurb:"Prominent header, executive summary set larger, thick header rule, leadership emphasis."},
  {id:"graduate",name:"Graduate",cols:1,font:"helvetica",accent:"#1f4e79",nameSize:20,order:["education","skills","projects"],
   use:"Fresh graduates and internship seekers with limited work experience.",
   blurb:"Education, skills and projects first; compact density aimed at one balanced page with no empty space."},
  {id:"contemporary",name:"Contemporary",cols:2,font:"helvetica",accent:"#6b3f22",nameSize:20,order:null,atsRisk:true,
   use:"Direct applications to a person (email, portfolio, campus) where design helps and no ATS is in the way.",
   blurb:"Two columns — narrow sidebar for contact, skills and languages, main column for the rest."}
];
const RS_KINDS={
  summary:{label:"Summary",icon:"doc",body:true},
  education:{label:"Education",icon:"book",item:()=>({institution:"",degree:"",specialization:"",location:"",start:"",end:"",cgpa:"",coursework:"",achievements:""})},
  experience:{label:"Experience",icon:"briefcase",item:()=>({org:"",title:"",location:"",start:"",end:"",current:false,bullets:""})},
  internships:{label:"Internships",icon:"briefcase",item:()=>({org:"",title:"",location:"",start:"",end:"",current:false,bullets:""})},
  projects:{label:"Projects",icon:"code",item:()=>({name:"",tech:"",description:"",contributions:"",url:"",github:""})},
  skills:{label:"Skills",icon:"wrench",item:()=>({group:"Technical",items:""})},
  certifications:{label:"Certifications",icon:"award",item:()=>({name:"",issuer:"",date:"",credential:"",url:""})},
  achievements:{label:"Achievements",icon:"trophy",item:()=>({text:"",detail:"",date:""})},
  languages:{label:"Languages",icon:"globe",item:()=>({name:"",level:""})},
  volunteer:{label:"Volunteer",icon:"heart",item:()=>({org:"",role:"",start:"",end:"",bullets:""})},
  research:{label:"Research & Publications",icon:"flask",item:()=>({type:"publication",text:"",detail:"",date:""})},
  custom:{label:"Custom section",icon:"pen",body:true}
};
const RS_DEFAULT_ORDER=["summary","education","experience","internships","projects","skills","certifications","achievements","languages","volunteer","research"];
let _rsUid=0;
function rsUid(){return "s"+(++_rsUid)+"-"+Math.floor(Math.random()*1e9).toString(36)}
function rsStr(v,max){if(typeof v!=="string")return "";return v.length>max?v.slice(0,max):v}
function rsNum(v,min,max,def){const n=Number(v);return Number.isFinite(n)?Math.min(max,Math.max(min,n)):def}
function rsFresh(){
  return {version:2,template:"classic",paper:"a4",font:11,margin:16,spacing:1.2,sectionGap:4,
    headingStyle:"caps",fontFamily:"helvetica",accent:"",density:"balanced",pageNumbers:false,preferOnePage:false,
    personal:{name:"",title:"",email:"",phone:"",city:"",linkedin:"",github:"",portfolio:"",links:[]},
    sections:RS_DEFAULT_ORDER.map(k=>({id:rsUid(),kind:k,title:RS_KINDS[k].label,visible:true,items:[],body:"",legacy:""}))};
}
function rsTpl(id){return RS_TEMPLATES.find(t=>t.id===id)||RS_TEMPLATES[0]}
function rsItemBlank(kind,it){
  if(!it)return true;
  return Object.keys(it).every(k=>k==="current"?true:String(it[k]??"").trim()==="");
}
function rsSectionEmpty(sec){
  if(!sec||!sec.visible)return true;
  if(String(sec.legacy||"").trim())return false;
  if(RS_KINDS[sec.kind]&&RS_KINDS[sec.kind].body)return !String(sec.body||"").trim();
  return !(sec.items||[]).some(it=>!rsItemBlank(sec.kind,it));
}
function rsSectionSummary(sec){
  if(!sec.visible)return "Hidden";
  if(RS_KINDS[sec.kind]&&RS_KINDS[sec.kind].body){
    const n=String(sec.body||"").trim()?1:0, l=String(sec.legacy||"").trim()?1:0;
    return n+l?(n+l)+" text block"+(n+l>1?"s":""):"Empty";
  }
  const n=(sec.items||[]).filter(it=>!rsItemBlank(sec.kind,it)).length;
  const l=String(sec.legacy||"").trim()?1:0;
  if(!n&&!l)return "Empty";
  return (n?n+" entr"+(n===1?"y":"ies"):"")+(n&&l?" + ":"")+(l?"earlier text":"");
}
function rsVisibleSections(m){
  const tpl=rsTpl(m.template);
  const secs=(m.sections||[]).filter(s=>!rsSectionEmpty(s));
  if(!tpl.order)return secs;
  const first=[],rest=[];
  for(const s of secs)(tpl.order.includes(s.kind)?first:rest).push(s);
  first.sort((a,b)=>tpl.order.indexOf(a.kind)-tpl.order.indexOf(b.kind));
  return first.concat(rest);
}
/* ---- migration: v1.3.0 (generic text sections) -> v2 (structured) ----
   Never invents structured data: v1 section bodies are kept verbatim as
   `legacy` text inside the matching structured section, still editable
   and still exported. Only deterministic link classification happens
   (linkedin.com / github.com URLs move to their fields). */
function rsMigrateV1(x){
  const m=rsFresh();
  if(typeof x.template==="string"&&RS_TEMPLATES.some(t=>t.id===x.template))m.template=x.template;
  if(x.paper==="letter")m.paper="letter";
  m.font=rsNum(x.font,9,14,11);m.margin=rsNum(x.margin,10,25,16);m.spacing=rsNum(x.spacing,1,1.6,1.2);
  const c=(x.contact&&typeof x.contact==="object")?x.contact:{};
  for(const k of ["name","title","email","phone","city"])m.personal[k]=rsStr(c[k],200);
  const links=String(c.links||"").split("\n").map(s=>s.trim()).filter(Boolean);
  for(const u of links){
    if(/linkedin\.com/i.test(u)&&!m.personal.linkedin)m.personal.linkedin=u;
    else if(/github\.com/i.test(u)&&!m.personal.github)m.personal.github=u;
    else if(m.personal.links.length<20)m.personal.links.push(u);
  }
  const byTitle={summary:"summary",education:"education",experience:"experience",internship:"internships",
    project:"projects",skill:"skills",certification:"certifications",achievement:"achievements",
    language:"languages",volunteer:"volunteer",research:"research",publication:"research"};
  for(const s of Array.isArray(x.sections)?x.sections:[]){
    if(!s||typeof s!=="object")continue;
    const t=rsStr(s.title,100).trim(), body=rsStr(s.body,10000);
    const key=Object.keys(byTitle).find(k=>t.toLowerCase().includes(k));
    if(key==="summary"){m.sections.find(z=>z.kind==="summary").body=body;continue}
    if(key){
      const sec=m.sections.find(z=>z.kind===byTitle[key]);
      sec.legacy=sec.legacy?sec.legacy+"\n"+body:body;
      continue;
    }
    m.sections.push({id:rsUid(),kind:"custom",title:t||"Custom section",visible:true,items:[],body:body,legacy:""});
  }
  return m;
}
function rsValidateItem(kind,it){
  const make=RS_KINDS[kind]&&RS_KINDS[kind].item?RS_KINDS[kind].item():null;
  if(!make||!it||typeof it!=="object")return null;
  const out={};
  for(const k of Object.keys(make)){
    if(k==="current"){out[k]=it[k]===true;continue}
    out[k]=rsStr(it[k],k==="bullets"||k==="description"||k==="contributions"||k==="coursework"||k==="achievements"?5000:300);
  }
  return out;
}
function rsValidate(x){
  if(!x||typeof x!=="object"||Array.isArray(x))throw new Error("Invalid resume backup.");
  if(x.version===1)return rsMigrateV1(x);
  if(x.version!==2)throw new Error("Unsupported resume backup version.");
  const m=rsFresh();
  if(typeof x.template==="string"&&RS_TEMPLATES.some(t=>t.id===x.template))m.template=x.template;
  if(x.paper==="letter")m.paper="letter";
  m.font=rsNum(x.font,9,14,11);m.margin=rsNum(x.margin,10,25,16);m.spacing=rsNum(x.spacing,1,1.6,1.2);
  m.sectionGap=rsNum(x.sectionGap,0,10,4);
  if(["caps","title"].includes(x.headingStyle))m.headingStyle=x.headingStyle;
  if(Object.hasOwn(RS_FONTS,x.fontFamily))m.fontFamily=x.fontFamily;
  if(typeof x.accent==="string"&&/^#[0-9a-fA-F]{6}$/.test(x.accent))m.accent=x.accent;
  if(Object.hasOwn(RS_DENSITY,x.density))m.density=x.density;
  m.pageNumbers=x.pageNumbers===true;m.preferOnePage=x.preferOnePage===true;
  const p=(x.personal&&typeof x.personal==="object")?x.personal:
    (x.contact&&typeof x.contact==="object")?x.contact:{};
  for(const k of ["name","title","email","phone","city","linkedin","github","portfolio"])m.personal[k]=rsStr(p[k],200);
  const pl=Array.isArray(p.links)?p.links:String(p.links||"").split("\n");
  m.personal.links=pl.map(s=>rsStr(String(s).trim(),300)).filter(Boolean).slice(0,20);
  if(!Array.isArray(x.sections)||x.sections.length>RS_MAX_SECTIONS)throw new Error("Invalid resume sections.");
  const secs=[];
  for(const s of x.sections){
    if(!s||typeof s!=="object")throw new Error("Invalid resume section.");
    const kind=Object.hasOwn(RS_KINDS,s.kind)?s.kind:"custom";
    const sec={id:typeof s.id==="string"&&s.id?rsStr(s.id,60):rsUid(),kind:kind,
      title:rsStr(s.title,100)||RS_KINDS[kind].label,visible:s.visible!==false,items:[],body:"",legacy:""};
    if(RS_KINDS[kind].body)sec.body=rsStr(s.body,10000);
    sec.legacy=rsStr(s.legacy,10000);
    if(Array.isArray(s.items))for(const it of s.items.slice(0,RS_MAX_ITEMS)){
      const v=rsValidateItem(kind,it);if(v)sec.items.push(v);
    }
    secs.push(sec);
  }
  if(secs.length)m.sections=secs;
  return m;
}
/* Contact mirror kept in exported JSON so v1.3.0-era backups/tests that
   read `contact.name` keep working. The v2 model itself uses `personal`. */
function rsContactMirror(m){
  const p=m.personal;
  return {name:p.name,title:p.title,email:p.email,phone:p.phone,city:p.city,
    links:[p.linkedin,p.github,p.portfolio].concat(p.links||[]).filter(Boolean).join("\n")};
}
function rsUnsupportedChars(m){
  const parts=[m.personal.name,m.personal.title,m.personal.email,m.personal.phone,m.personal.city,
    m.personal.linkedin,m.personal.github,m.personal.portfolio].concat(m.personal.links||[]);
  for(const s of m.sections||[]){parts.push(s.title,s.body,s.legacy);
    for(const it of s.items||[])for(const k of Object.keys(it))parts.push(String(it[k]??""));}
  const bad=new Set();
  for(const t of parts)for(const ch of String(t||""))if(!RS_LATIN_OK.test(ch))bad.add(ch);
  return [...bad].slice(0,10);
}
function rsDataHash(m){
  const s=JSON.stringify([m.template,m.paper,m.font,m.margin,m.spacing,m.sectionGap,m.headingStyle,
    m.fontFamily,m.accent,m.density,m.pageNumbers,m.personal,m.sections]);
  let h=0;for(let i=0;i<s.length;i++){h=((h<<5)-h+s.charCodeAt(i))|0}
  return String(h);
}
/* Fictional sample used ONLY for template-gallery previews. */
const RS_SAMPLE=(()=>{const m=rsFresh();m.template="classic";
  m.personal={name:"Aarav Sharma",title:"BSc Physical Science Student",email:"aarav.sharma@example.in",
    phone:"+91 98765 43210",city:"Ghaziabad, India",linkedin:"https://linkedin.com/in/aaravsharma",
    github:"https://github.com/aaravsharma",portfolio:"",links:[]};
  const put=(kind,items,legacy)=>{const s=m.sections.find(z=>z.kind===kind);if(items)s.items=items;if(legacy)s.legacy=legacy};
  put("summary",null,"Final-year BSc Physical Science student with a strong record in physics and mathematics, seeking a summer research internship. Built small data tools in Python and led a five-person seminar team.");
  put("education",[{institution:"Shyam Lal College, University of Delhi",degree:"BSc (Hons) Physical Science with Chemistry",
    specialization:"Physics and Mathematics",location:"Delhi, India",start:"2024",end:"2027",cgpa:"CGPA 8.4 / 10",
    coursework:"Classical Mechanics, Electromagnetism, Real Analysis",achievements:"College merit list, 2025"}]);
  put("experience",[{org:"Lalit Tuition Centre",title:"Teaching Assistant — Class 12 Physics",location:"Ghaziabad, India",
    start:"Jun 2025",end:"Present",current:true,bullets:"Taught mechanics and optics to a batch of 18 students.\nPrepared weekly problem sets and tracked scores in a spreadsheet."}]);
  put("projects",[{name:"Pocket Expense Tracker",tech:"Kotlin, Room",description:"Offline Android app that logs expenses from bank SMS alerts.",
    contributions:"Designed the data model and the review queue for auto-logged entries.\nShipped a signed release used daily by 12 testers.",url:"",github:"https://github.com/aaravsharma/pocket-ledger"}]);
  put("skills",[{group:"Technical",items:"Python, C, Kotlin, Excel, LaTeX"},{group:"Languages",items:"English (fluent), Hindi (native)"}]);
  put("certifications",[{name:"Python for Everybody",issuer:"Coursera",date:"2025",credential:"",url:""}]);
  put("achievements",[{text:"First prize, inter-college physics quiz",detail:"Led a team of three",date:"2026"}]);
  return m})();
/* ---- PDF engine (jsPDF; text stays selectable, never rasterised) ---- */
function rsConfig(m){
  const d=RS_DENSITY[m.density]||RS_DENSITY.balanced;
  const tpl=rsTpl(m.template), paper=RS_PAPERS[m.paper]||RS_PAPERS.a4;
  const fontSize=rsNum((m.font||11)+d.fontDelta,9,14,11);
  return {tpl:tpl,paper:paper,margin:rsNum(m.margin,10,25,16),fontSize:fontSize,
    lineH:fontSize*0.352778*rsNum(m.spacing,1,1.6,d.spacing),
    sectionGap:rsNum(m.sectionGap,0,10,d.sectionGap),afterHeading:d.afterHeading,entryGap:d.entryGap,
    accent:(typeof m.accent==="string"&&/^#[0-9a-fA-F]{6}$/.test(m.accent))?m.accent:tpl.accent,
    fontFamily:Object.hasOwn(RS_FONTS,m.fontFamily)?m.fontFamily:tpl.font,
    headingStyle:m.headingStyle==="title"?"title":"caps",pageNumbers:!!m.pageNumbers};
}
function rsHexRgb(hex){return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)]}
function rsDateRange(start,end,current){
  const s=String(start||"").trim(), e=current?"Present":String(end||"").trim();
  if(!s&&!e)return "";
  return s&&e?s+" – "+e:(s||e);
}
function rsBuildDoc(m,JSPDF){
  const bad=rsUnsupportedChars(m);
  if(bad.length)throw new Error("These characters cannot appear in the PDF (built-in Latin fonts only): "+bad.map(c=>"“"+c+"”").join(" ")+". Keep them in the editor, or use transliteration.");
  const cfg=rsConfig(m), tpl=cfg.tpl, two=tpl.cols===2;
  const doc=new JSPDF({unit:"mm",format:m.paper});
  const W=cfg.paper.w,H=cfg.paper.h,M=cfg.margin,top=M,bottom=H-M;
  const SIDE_W=52,GAP=8;
  const mainX=two?M+SIDE_W+GAP:M, mainW=two?W-M-mainX:W-2*M;
  const S={y:top,sideY:top,page:1,col:"main"};
  const accent=rsHexRgb(cfg.accent);
  function font(style,size){doc.setFont(cfg.fontFamily,style||"normal");doc.setFontSize(size||cfg.fontSize)}
  function tw(t){return doc.getTextWidth(String(t||""))}
  function wrap(t,w){return doc.splitTextToSize(String(t||""),Math.max(8,w))}
  function colX(){return S.col==="side"?M:mainX}
  function colW(){return S.col==="side"?SIDE_W:mainW}
  function getY(){return S.col==="side"?S.sideY:S.y}
  function setY(v){if(S.col==="side")S.sideY=v;else S.y=v}
  function drawSideBg(){
    doc.setFillColor(245,243,240);
    doc.rect(M,0,SIDE_W,H,"F");
    doc.setDrawColor(225,221,216);doc.setLineWidth(0.2);
    doc.line(M+SIDE_W,0,M+SIDE_W,H);
  }
  function newPage(){
    doc.addPage();S.page++;S.y=top;S.sideY=top;
    if(two)drawSideBg();
  }
  function ensure(h){if(getY()+h>bottom)newPage()}
  function advance(h){setY(getY()+h)}
  function drawLines(lines,x,w,style,size,color){
    font(style,size);doc.setTextColor(color[0],color[1],color[2]);
    const step=Math.max(cfg.lineH,(size||cfg.fontSize)*0.352778*1.15);
    for(const ln of lines){
      ensure(step);
      doc.text(ln,x,getY()+(size||cfg.fontSize)*0.352778);
      advance(step);
    }
    return lines.length;
  }
  function drawPara(text,style,size,color){
    const lines=wrap(text,colW());
    return drawLines(lines,colX(),colW(),style,size,color||[34,34,34]);
  }
  function drawBullets(text){
    const items=String(text||"").split("\n").map(s=>s.trim()).filter(Boolean);
    for(const it of items){
      const body=it.replace(/^[-•\u2022]\s*/,"");
      const lines=wrap(body,colW()-5);
      ensure(Math.max(cfg.lineH,cfg.fontSize*0.352778*1.15));
      font("normal",cfg.fontSize);doc.setTextColor(34,34,34);
      doc.text("•",colX(),getY()+cfg.fontSize*0.352778);
      drawLines(lines,colX()+5,colW()-5,"normal",cfg.fontSize,[34,34,34]);
    }
  }
  /* Entry head: bold left text, right-aligned date. Collision-aware:
     if the left text would run into the date, it wraps in the space
     left of the date; if the date itself is too wide, it goes on its
     own line first. */
  function headLine(left,right,leftStyle){
    const rw=right?tw(right):0;
    font(leftStyle||"bold",cfg.fontSize);
    if(right&&rw>colW()*0.45){
      drawLines(wrap(right,colW()),colX(),colW(),"normal",cfg.fontSize,[90,90,90]);
      drawLines(wrap(left,colW()),colX(),colW(),leftStyle||"bold",cfg.fontSize,[20,20,20]);
      return;
    }
    const lw=tw(left);
    if(!right||lw+rw+4<=colW()){
      ensure(cfg.lineH);
      const y=getY();
      font(leftStyle||"bold",cfg.fontSize);doc.setTextColor(20,20,20);
      doc.text(left,colX(),y+cfg.fontSize*0.352778);
      if(right){font("normal",cfg.fontSize);doc.setTextColor(90,90,90);
        doc.text(right,colX()+colW()-rw,y+cfg.fontSize*0.352778);}
      advance(cfg.lineH);
      return;
    }
    const lines=wrap(left,colW()-rw-4);
    ensure(cfg.lineH);
    const y0=getY();
    font("normal",cfg.fontSize);doc.setTextColor(90,90,90);
    doc.text(right,colX()+colW()-rw,y0+cfg.fontSize*0.352778);
    drawLines(lines,colX(),colW()-rw-4,leftStyle||"bold",cfg.fontSize,[20,20,20]);
  }
  function subLine(left,right){
    font("normal",cfg.fontSize);doc.setTextColor(70,70,70);
    const rw=right?tw(right):0;
    if(right&&rw>colW()*0.45){
      drawLines(wrap(left,colW()),colX(),colW(),"normal",cfg.fontSize,[70,70,70]);
      drawLines(wrap(right,colW()),colX(),colW(),"normal",cfg.fontSize,[90,90,90]);
      return;
    }
    if(!right||tw(left)+rw+4<=colW()){
      ensure(cfg.lineH);const y=getY();
      doc.text(left,colX(),y+cfg.fontSize*0.352778);
      if(right)doc.text(right,colX()+colW()-rw,y+cfg.fontSize*0.352778);
      advance(cfg.lineH);return;
    }
    drawLines(wrap(left,colW()-rw-4),colX(),colW()-rw-4,"normal",cfg.fontSize,[70,70,70]);
  }
  function heading(title,isSide){
    const txt=cfg.headingStyle==="caps"?String(title||"").toUpperCase():String(title||"");
    const size=isSide?cfg.fontSize-0.5:cfg.fontSize+(tpl.id==="executive"?1:0.5);
    /* Orphan prevention: heading + at least two body lines must fit. */
    ensure(size*0.352778+cfg.afterHeading+2*cfg.lineH);
    font("bold",size);
    doc.setTextColor(isSide?accent[0]:20, isSide?accent[1]:20, isSide?accent[2]:20);
    const y=getY();
    doc.text(txt,colX(),y+size*0.352778);
    advance(size*0.352778+cfg.afterHeading);
    doc.setDrawColor(isSide?accent[0]:150,isSide?accent[1]:150,isSide?accent[2]:150);
    doc.setLineWidth(tpl.id==="executive"?0.7:0.4);
    if(isSide)doc.line(colX(),getY(),colX()+14,getY());
    else doc.line(colX(),getY(),colX()+colW(),getY());
    advance(1.6);
  }
  function linkLine(label,url){
    if(!url)return;
    const safe=/^https?:\/\//i.test(url);
    ensure(cfg.lineH);
    const y=getY();
    const lines=wrap(label+": "+url,colW());
    drawLines(lines,colX(),colW(),"normal",cfg.fontSize-0.5,[36,80,120]);
    if(safe)doc.link(colX(),y,colW(),lines.length*cfg.lineH,{url:url});
  }
  function legacyLines(text){
    for(const raw of String(text||"").split("\n")){
      const t=raw.trim();
      if(!t){advance(cfg.lineH*0.5);continue}
      if(/^[-•\u2022]\s/.test(t))drawBullets(t);
      else drawPara(t,"normal",cfg.fontSize,[34,34,34]);
    }
  }
  function entryGap(){advance(cfg.entryGap)}
  /* ---- header ---- */
  if(two)drawSideBg();
  const p=m.personal;
  const centerName=(tpl.id==="classic"||tpl.id==="academic");
  const nameSize=tpl.nameSize;
  ensure(nameSize*0.352778+cfg.lineH*2);
  font("bold",nameSize);doc.setTextColor(20,20,20);
  const ny=getY();
  doc.text(p.name||"Your name",centerName?W/2:mainX,ny+nameSize*0.352778,{align:centerName?"center":"left"});
  advance(nameSize*0.352778+1.5);
  if(p.title){
    font(tpl.id==="executive"?"italic":"normal",cfg.fontSize+0.5);
    doc.setTextColor(tpl.id==="modern"?accent[0]:70,tpl.id==="modern"?accent[1]:70,tpl.id==="modern"?accent[2]:70);
    const ty=getY();
    doc.text(p.title,centerName?W/2:mainX,ty+(cfg.fontSize+0.5)*0.352778,{align:centerName?"center":"left"});
    advance((cfg.fontSize+0.5)*0.352778*1.15+1);
  }
  if(!two){
    const contact=[p.email,p.phone,p.city].filter(Boolean).join("  |  ");
    if(contact){
      font("normal",cfg.fontSize);doc.setTextColor(70,70,70);
      const lines=wrap(contact,W-2*M);
      for(const ln of lines){ensure(cfg.lineH);
        doc.text(ln,centerName?W/2:M,getY()+cfg.fontSize*0.352778,{align:centerName?"center":"left"});
        advance(cfg.lineH)}
    }
    const links=[p.linkedin,p.github,p.portfolio].concat(p.links||[]).filter(Boolean);
    for(const u of links){
      ensure(cfg.lineH);const y=getY();
      font("normal",cfg.fontSize-0.5);doc.setTextColor(36,80,120);
      doc.text(u,centerName?W/2:M,y+(cfg.fontSize-0.5)*0.352778,{align:centerName?"center":"left"});
      if(/^https?:\/\//i.test(u)){const wdt=tw(u);doc.link((centerName?W/2-wdt/2:M),y,wdt,cfg.lineH,{url:u})}
      advance(cfg.lineH);
    }
    if(p.email&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email)){
      /* Clickable email on the contact line: link the email substring. */
      const parts=[p.email,p.phone,p.city].filter(Boolean);
      let ex=centerName?W/2:M;
      if(centerName){
        const full=[p.email,p.phone,p.city].filter(Boolean).join("  |  ");
        const before=full.indexOf(p.email);
        ex=W/2-tw(full)/2+(before>0?tw(full.slice(0,before)):0);
      } else if(parts[0]!==p.email){
        ex=M+tw(parts.slice(0,parts.indexOf(p.email)).join("  |  ")+"  |  ");
      }
      const mailY=top+nameSize*0.352778+1.5+(p.title?(cfg.fontSize+0.5)*0.352778*1.15+1:0);
      doc.link(ex,mailY,tw(p.email),cfg.lineH,{url:"mailto:"+p.email});
    }
  } else {
    /* Contemporary: contact lives in the sidebar. */
    S.col="side";
    const links=[p.email,p.phone,p.city,p.linkedin,p.github,p.portfolio].concat(p.links||[]).filter(Boolean);
    for(const u of links){
      const isMail=/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u);
      ensure(cfg.lineH);const y=getY();
      const lines=wrap(u,colW());
      drawLines(lines,colX(),colW(),"normal",cfg.fontSize-0.5,[36,80,120]);
      if(/^https?:\/\//i.test(u))doc.link(colX(),y,colW(),lines.length*cfg.lineH,{url:u});
      else if(isMail)doc.link(colX(),y,colW(),cfg.lineH,{url:"mailto:"+u});
    }
    advance(cfg.sectionGap);
    S.col="main";
  }
  /* Header rule */
  S.col="main";S.y=Math.max(S.y,S.sideY);
  if(two)S.sideY=S.y;
  doc.setDrawColor(tpl.id==="executive"?20:150);doc.setLineWidth(tpl.id==="executive"?0.9:0.4);
  doc.line(mainX,S.y,W-M,S.y);
  advance(2+cfg.sectionGap*0.5);
  if(two){S.sideY=S.y;}
  /* ---- sections ---- */
  const sections=rsVisibleSections(m);
  let first=true;
  for(const sec of sections){
    const isSide=two&&(sec.kind==="skills"||sec.kind==="languages");
    S.col=isSide?"side":"main";
    if(!first)advance(cfg.sectionGap);
    first=false;
    if(sec.kind==="summary"&&String(sec.body||"").trim()){
      heading(sec.title,isSide);
      if(tpl.id==="executive"){
        const lines=wrap(sec.body,colW());
        drawLines(lines,colX(),colW(),"italic",cfg.fontSize+0.5,[34,34,34]);
      }
      else drawPara(sec.body,"normal",cfg.fontSize,[34,34,34]);
      continue;
    }
    heading(sec.title,isSide);
    const items=(sec.items||[]).filter(it=>!rsItemBlank(sec.kind,it));
    for(const it of items){
      switch(sec.kind){
        case "education":{
          headLine(it.institution||"Institution",rsDateRange(it.start,it.end,false),"bold");
          const deg=[it.degree,it.specialization].filter(Boolean).join(" — ");
          if(deg)subLine(deg,it.location||"");
          else if(it.location)subLine(it.location,"");
          if(it.cgpa)drawPara(it.cgpa,"normal",cfg.fontSize-0.5,[70,70,70]);
          if(it.coursework)drawPara("Coursework: "+it.coursework,"normal",cfg.fontSize-0.5,[70,70,70]);
          if(it.achievements)drawBullets(it.achievements);
          break}
        case "experience":case "internships":case "volunteer":{
          headLine(it.org||"Organisation",rsDateRange(it.start,it.end,it.current),"bold");
          subLine(it.title||it.role||"",it.location||"");
          if(it.bullets)drawBullets(it.bullets);
          break}
        case "projects":{
          headLine(it.name||"Project",it.tech?"("+it.tech+")":"","bold");
          if(it.description)drawPara(it.description,"normal",cfg.fontSize,[34,34,34]);
          if(it.contributions)drawBullets(it.contributions);
          if(it.url)linkLine("Project",it.url);
          if(it.github)linkLine("GitHub",it.github);
          break}
        case "skills":{
          const label=it.group||"Skills";
          font("bold",cfg.fontSize);doc.setTextColor(20,20,20);
          const lw=tw(label+": ");
          if(lw<colW()*0.5){
            ensure(cfg.lineH);const y=getY();
            doc.text(label+": ",colX(),y+cfg.fontSize*0.352778);
            font("normal",cfg.fontSize);doc.setTextColor(34,34,34);
            const lines=wrap(it.items||"",colW()-lw);
            drawLines(lines,colX()+lw,colW()-lw,"normal",cfg.fontSize,[34,34,34]);
          } else {
            drawPara(label+": "+(it.items||""),"normal",cfg.fontSize,[34,34,34]);
          }
          break}
        case "certifications":{
          headLine(it.name||"Certification",it.date||"","bold");
          const det=[it.issuer,it.credential?("ID: "+it.credential):""].filter(Boolean).join("  ·  ");
          if(det)drawPara(det,"normal",cfg.fontSize-0.5,[70,70,70]);
          if(it.url)linkLine("Credential",it.url);
          break}
        case "achievements":{
          if(it.date){headLine(it.text||"Achievement",it.date,"normal");
            if(it.detail)drawPara(it.detail,"normal",cfg.fontSize-0.5,[70,70,70]);}
          else drawBullets(it.text+(it.detail?" — "+it.detail:""));
          break}
        case "languages":{
          drawPara(it.name+(it.level?" — "+it.level:""),"normal",cfg.fontSize,[34,34,34]);
          break}
        case "research":{
          const lbl={publication:"Publication",conference:"Conference",scholarship:"Scholarship",
            achievement:"Achievement",experience:"Research experience",interest:"Research interest"}[it.type]||"Research";
          if(it.type==="interest"){drawPara(lbl+": "+it.text,"normal",cfg.fontSize,[34,34,34]);}
          else{
            if(it.date)headLine(lbl+": "+it.text,it.date,"normal");
            else drawPara(lbl+": "+it.text,"normal",cfg.fontSize,[34,34,34]);
            if(it.detail)drawPara(it.detail,"normal",cfg.fontSize-0.5,[70,70,70]);
          }
          break}
        case "custom":{
          if(it.text)legacyLines(it.text);
          break}
        default:{
          break}
      }
      entryGap();
    }
    if(sec.legacy&&String(sec.legacy).trim())legacyLines(sec.legacy);
    if(sec.kind==="custom"&&String(sec.body||"").trim())legacyLines(sec.body);
  }
  /* ---- optional page numbers (second pass, totals known) ---- */
  if(cfg.pageNumbers){
    const n=doc.getNumberOfPages();
    for(let i=1;i<=n;i++){
      doc.setPage(i);
      font("normal",8.5);doc.setTextColor(120,120,120);
      doc.text("Page "+i+" of "+n,W/2,H-8,{align:"center"});
    }
  }
  return doc;
}
function rsBuildPdf(m,JSPDF){
  /* One-page preference: if the first build spills over one page, retry
     once with compact density and a half-point smaller font (never
     below 9.5 pt), and keep whichever build has fewer pages. */
  let doc=rsBuildDoc(m,JSPDF);
  if(m.preferOnePage&&doc.getNumberOfPages()>1){
    const m2=Object.assign({},m,{density:"compact",font:Math.max(9.5,(m.font||11)-0.5)});
    const doc2=rsBuildDoc(m2,JSPDF);
    if(doc2.getNumberOfPages()<doc.getNumberOfPages())doc=doc2;
  }
  return doc;
}
/* ATS / writing checks. No scores, no guarantees — actionable items only. */
function rsAtsChecks(m,pageCount){
  const out=[];
  const p=m.personal, secs=m.sections||[];
  const has=k=>secs.some(s=>s.kind===k&&!rsSectionEmpty(s));
  const push=(ok,text)=>out.push({ok:!!ok,text:text});
  push(!!p.name.trim(),"Add your name — it is the first thing a recruiter and an ATS read.");
  push(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email||""),"Add a valid email address (name@example.com).");
  push(!!(p.email.trim()||p.phone.trim()),"Add at least one way to contact you (email or phone).");
  push(has("education"),"Add an Education entry — degree, institution and dates.");
  push(has("experience")||has("internships")||has("projects"),"Add experience, an internship or a project — something that shows what you have done.");
  push(!secs.some(s=>!rsSectionEmpty(s)&&!String(s.title||"").trim()),"Every section that has content needs a heading.");
  const longBullets=secs.some(s=>(s.items||[]).some(it=>Object.values(it).some(v=>typeof v==="string"&&v.split("\n").some(l=>l.trim().length>200))));
  push(!longBullets,"Keep each bullet under about 200 characters — one idea per bullet.");
  push(pageCount<=2,"Keep the resume to one or two pages for most applications ("+pageCount+" page"+(pageCount===1?"":"s")+" now).");
  if(rsTpl(m.template).cols===2)push(false,"Two-column layout (Contemporary) can confuse older ATS parsers — use Classic ATS when applying through a portal.");
  else push(true,"Single-column layout — the safest choice for ATS parsing.");
  const bad=rsUnsupportedChars(m);
  push(!bad.length,bad.length?"Unsupported characters in the PDF: "+bad.join(" ")+" — use Latin letters or transliteration.":"All characters are supported by the PDF fonts.");
  push(!!String((secs.find(s=>s.kind==="summary")||{}).body||"").trim(),"A two-to-three line summary helps a reader place you in seconds.");
  push(has("skills"),"Add a Skills section — group tools and technologies, not percentages.");
  return out;
}
/*RESUME-CORE-END*/

/* ================= UI ================= */
const RS_ICONS={
  user:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-3.5 4-5 7-5s6 1.5 7 5"/>',
  doc:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M9 13h6M9 17h4"/>',
  book:'<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  briefcase:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18"/>',
  code:'<path d="M8 6l-5 6 5 6M16 6l5 6-5 6"/>',
  sliders:'<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  award:'<circle cx="12" cy="9" r="5"/><path d="M9 13.5L7.5 21 12 18.5 16.5 21 15 13.5"/>',
  trophy:'<path d="M8 4h8v5a4 4 0 0 1-8 0V4z"/><path d="M8 5H4.5a2 2 0 0 0 2 4H8M16 5h3.5a2 2 0 0 1-2 4H16M12 13v4M8.5 21h7M10 17h4"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.6 3 14.4 0 18M12 3c-3 3.6-3 14.4 0 18"/>',
  heart:'<path d="M12 20.5C7 16.5 3.5 13.2 3.5 9a4.7 4.7 0 0 1 8.5-2.8A4.7 4.7 0 0 1 20.5 9c0 4.2-3.5 7.5-8.5 11.5z"/>',
  flask:'<path d="M10 2.5h4M10 2.5V8L4.6 18a2.2 2.2 0 0 0 2 3.3h10.8a2.2 2.2 0 0 0 2-3.3L14 8V2.5"/><path d="M7.3 14.5h9.4"/>',
  pen:'<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  chev:'<path d="M9 6l6 6-6 6"/>',
  up:'<path d="M12 19V5M5 12l7-7 7 7"/>',
  down:'<path d="M12 5v14M19 12l-7 7-7-7"/>',
  trash:'<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l1 13a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1l1-13"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  check:'<path d="M4 12.5l5 5L20 6.5"/>',
  warn:'<path d="M12 3.5L22 20H2z"/><path d="M12 10v4.5M12 17.8v.4"/>',
  eye:'<path d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>',
  download:'<path d="M12 3v12M7 11l5 5 5-5"/><path d="M4 21h16"/>',
  x:'<path d="M6 6l12 12M18 6L6 18"/>'
};
function rsIcon(n,s){return '<svg width="'+(s||18)+'" height="'+(s||18)+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(RS_ICONS[n]||RS_ICONS.doc)+'</svg>'}
const RS_CSS=[
".rs-top{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}",
".rs-top .rs-pages{font-size:13.5px;color:var(--ink2);font-weight:600}",
".rs-sec{border:1px solid var(--line-soft);border-radius:12px;background:var(--surface);margin-bottom:8px;overflow:hidden}",
".rs-sec.menu-open{overflow:visible}",
".rs-sec.menu-open:not(.open) .rs-sec-head{border-radius:12px}",
".rs-sec.menu-open.open .rs-sec-head{border-radius:12px 12px 0 0}",
".rs-sec-head{display:flex;align-items:center;gap:11px;width:100%;text-align:left;background:var(--surface);border:0;color:var(--ink);font:inherit;padding:11px 12px;cursor:pointer;min-height:56px}",
".rs-sec-head:active{background:var(--surface2)}",
".rs-sec-ic{width:36px;height:36px;flex:none;border-radius:9px;background:var(--surface2);display:grid;place-items:center;color:var(--ink)}",
".rs-sec-t{flex:1;min-width:0}",
".rs-sec-t b{display:block;font-size:15px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".rs-sec-t small{display:block;font-size:12.5px;color:var(--ink2);margin-top:1px}",
".rs-sec-t small.done{color:var(--ok)}",
".rs-sec-head .chev{transition:transform .15s}",
".rs-sec.open .rs-sec-head .chev{transform:rotate(90deg)}",
".rs-sec-body{padding:2px 14px 14px;border-top:1px solid var(--line-soft)}",
".rs-sec-menu{position:relative;flex:none}",
".rs-menu-pop{position:absolute;right:0;top:calc(100% + 4px);z-index:5;background:var(--surface);border:1px solid var(--line);border-radius:11px;box-shadow:0 6px 24px rgba(0,0,0,.16);min-width:190px;padding:5px;display:flex;flex-direction:column}",
".rs-menu-pop button{appearance:none;border:0;background:transparent;color:var(--ink);font:inherit;font-size:14.5px;text-align:left;padding:11px 12px;border-radius:8px;cursor:pointer;min-height:44px}",
".rs-menu-pop button:active{background:var(--surface2)}",
".rs-menu-pop button.danger{color:var(--danger)}",
".rs-grid{display:grid;grid-template-columns:1fr 1fr;gap:0 12px}",
"@media (max-width:480px){.rs-grid{grid-template-columns:1fr}}",
".rs-f{margin:12px 0 0}",
".rs-f>span{display:block;font-weight:600;font-size:14px;margin-bottom:5px}",
".rs-f.full{grid-column:1/-1}",
".rs-entry{border-top:1px solid var(--line-soft);padding:12px 0 4px}",
".rs-entry:first-child{border-top:0}",
".rs-entry-bar{display:flex;align-items:center;gap:4px;margin-bottom:2px}",
".rs-entry-bar b{flex:1;font-size:13.5px;color:var(--ink2);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".rs-icobtn{appearance:none;border:1px solid transparent;background:transparent;color:var(--ink2);width:36px;height:36px;min-height:36px;border-radius:9px;display:inline-grid;place-items:center;cursor:pointer;flex:none;padding:0}",
".rs-icobtn:hover{background:var(--surface2);color:var(--ink)}",
".rs-icobtn:disabled{opacity:.35;cursor:default}",
".rs-icobtn.danger{color:var(--danger)}",
".rs-icobtn.bordered{border-color:var(--line)}",
".rs-checkline{display:flex;gap:10px;align-items:center;padding:10px 0;font-size:15px;cursor:pointer}",
".rs-tpl-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}",
"@media (max-width:480px){.rs-tpl-grid{grid-template-columns:1fr}}",
".rs-tpl{appearance:none;border:1.5px solid var(--line-soft);background:var(--surface);border-radius:12px;padding:10px;cursor:pointer;text-align:left;color:var(--ink);font:inherit;position:relative}",
".rs-tpl:hover{border-color:var(--ink2)}",
".rs-tpl.sel{border-color:var(--brand);box-shadow:0 0 0 2px var(--brand-soft)}",
".rs-tpl canvas{width:100%;height:auto;display:block;background:#fff;border:1px solid var(--line-soft);border-radius:6px}",
".rs-tpl b{display:block;font-size:14.5px;margin:9px 0 2px}",
".rs-tpl small{display:block;font-size:12.5px;color:var(--ink2);line-height:1.45}",
".rs-tpl .rs-tag{display:inline-block;margin-top:7px;font-size:11.5px;font-weight:700;background:var(--surface2);border-radius:99px;padding:3px 9px}",
".rs-tpl .rs-tag.warn{background:var(--warn-soft);color:var(--ink)}",
".rs-tpl .rs-selmark{position:absolute;top:8px;right:8px;width:26px;height:26px;border-radius:50%;background:var(--brand);color:var(--brand-ink);display:grid;place-items:center}",
".rs-bigprev{margin-top:14px}",
".rs-bigprev canvas{width:100%;max-width:420px;height:auto;display:block;margin:0 auto;background:#fff;border:1px solid var(--line-soft);border-radius:8px}",
".rs-pvwrap{background:var(--surface2);border:1px solid var(--line-soft);border-radius:12px;padding:12px;min-height:200px}",
".rs-pvwrap canvas{display:block;width:100%;max-width:560px;height:auto;margin:0 auto;background:#fff;border:1px solid var(--line-soft)}",
".rs-pvbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}",
".rs-pvbar .sp{flex:1}",
".rs-pvbar select{width:auto;min-width:110px}",
".rs-check{list-style:none;margin:10px 0 0;padding:0}",
".rs-check li{display:flex;gap:9px;align-items:flex-start;padding:8px 0;border-top:1px solid var(--line-soft);font-size:14.5px}",
".rs-check li:first-child{border-top:0}",
".rs-check .ic{flex:none;width:22px;height:22px;display:grid;place-items:center;margin-top:1px}",
".rs-check li.ok .ic{color:var(--ok)}",
".rs-check li.bad .ic{color:var(--amber)}",
".rs-prow{display:flex;align-items:center;gap:10px;padding:11px 2px;border-top:1px solid var(--line-soft)}",
".rs-prow:first-child{border-top:0}",
".rs-prow .nm{flex:1;min-width:0}",
".rs-prow .nm b{display:block;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".rs-prow .nm small{display:block;font-size:12.5px;color:var(--ink2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
".rs-warnbox{background:var(--warn-soft);border-radius:11px;padding:11px 13px;font-size:14px;margin-top:10px}",
".rs-notebox{background:var(--surface2);border-radius:11px;padding:11px 13px;font-size:14px;margin-top:10px}",
".rs-notebox b,.rs-warnbox b{display:block;margin-bottom:2px}",
".rs-empty{color:var(--ink2);font-size:14.5px;padding:12px 2px}",
".rs-sample{display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:var(--warn-soft);border-radius:11px;padding:11px 13px;font-size:14px;margin:0 0 12px}",
".rs-sample b{flex:1;min-width:180px}",
".rs-adv{margin-top:14px}",
".rs-adv summary{cursor:pointer;font-weight:600;padding:8px 0}",
".rs-adv label.f{margin-top:10px}",
".rs-swatchrow{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}",
".rs-swatch{width:36px;height:36px;border-radius:50%;border:2px solid var(--line);cursor:pointer;padding:0;appearance:none}",
".rs-swatch[aria-pressed=\"true\"]{border-color:var(--brand);box-shadow:0 0 0 2px var(--brand-soft)}"
].join("\n");
const RS_VERBS="Led, built, designed, tested, analysed, organised, improved, reduced, automated, presented, mentored, documented, researched, coordinated, delivered, fixed, launched, measured, prototyped, reviewed.";
const RS_FIELDS={
  education:[["institution","Institution",2],["degree","Degree",2],["specialization","Specialization / stream",1],["location","Location",1],["start","Start (e.g. 2024)",1],["end","End (e.g. 2027)",1],["cgpa","CGPA / percentage",1],["coursework","Relevant coursework",2,"ta"],["achievements","Achievements (one per line)",2,"ta"]],
  experience:[["org","Organisation",2],["title","Job title / role",1],["location","Location",1],["start","Start (e.g. Jun 2025)",1],["end","End",1],["current","Currently working here","check"],["bullets","Responsibilities & achievements (one bullet per line)",2,"ta"]],
  internships:[["org","Organisation",2],["title","Internship role",1],["location","Location",1],["start","Start",1],["end","End",1],["current","Currently working here","check"],["bullets","What you did (one bullet per line)",2,"ta"]],
  projects:[["name","Project name",2],["tech","Technologies used",1],["url","Project URL",1],["github","GitHub URL",1],["description","What it does",2,"ta"],["contributions","What you contributed (one bullet per line)",2,"ta"]],
  skills:[["group","Group name (e.g. Technical)",1],["items","Items — comma separated, no percentages",2,"ta"]],
  certifications:[["name","Certificate / course name",2],["issuer","Issuing organisation",1],["date","Issue date",1],["credential","Credential ID",1],["url","Credential URL",1]],
  achievements:[["text","Achievement",2],["detail","Detail (optional)",1],["date","Date",1]],
  languages:[["name","Language",1],["level","Level (e.g. Fluent)",1]],
  volunteer:[["org","Organisation",2],["role","Role",1],["location","Location",1],["start","Start",1],["end","End",1],["bullets","What you did (one bullet per line)",2,"ta"]],
  research:[["type","Type","select"],["text","Title / topic",2],["detail","Detail (journal, conference, outcome)",2,"ta"],["date","Date",1]]
};
const RS_RESEARCH_TYPES=[["publication","Publication"],["conference","Conference"],["scholarship","Scholarship"],["achievement","Achievement"],["experience","Research experience"],["interest","Research interest"]];

RENDER["resume"]=function(root){
  if(!document.getElementById("rs-css")){
    const st=document.createElement("style");st.id="rs-css";st.textContent=RS_CSS;document.head.appendChild(st);
  }
  let model=rsFresh(), dead=false, seq=0, timer=null, isSample=false;
  let savedSnap=JSON.stringify(model);
  let tab="edit", expanded={personal:true}, menuOpen=null;
  let pv={page:1,total:0,zoom:"fit",doc:null,bytes:null,busy:false,rtok:0};
  let gal={built:false,cache:{},big:null,bigDoc:null};
  const isDirty=()=>JSON.stringify(model)!==savedSnap;
  const key="ptb-resume-profiles";
  const q=s=>root.querySelector(s), qa=s=>[...root.querySelectorAll(s)];
  const msg=(s,k)=>statusBox(q("[data-status]"),k||"info",esc(s));
  const escAttr=s=>esc(s).replace(/"/g,"&quot;");
  /* ---------- edit tab ---------- */
  function personalHTML(){
    const p=model.personal;
    const inp=(k,label,type,ph)=>'<label class="f rs-f"><span>'+esc(label)+'</span><input data-field="'+k+'" type="'+(type||"text")+'" maxlength="200" placeholder="'+esc(ph||"")+'" value="'+escAttr(p[k]||"")+'"></label>';
    return '<div class="rs-sec'+(expanded.personal?" open":"")+'" data-sec="personal">'
      +'<div style="display:flex;align-items:center"><button class="rs-sec-head" data-toggle="personal" aria-expanded="'+(!!expanded.personal)+'"><span class="rs-sec-ic">'+rsIcon("user")+'</span><span class="rs-sec-t"><b>Personal Details</b><small data-sec-sum="personal" class="'+(p.name.trim()?"done":"")+'">'+esc(p.name.trim()?p.name.trim():"Empty — add your name first")+'</small></span><span class="chev">'+rsIcon("chev")+'</span></button></div>'
      +'<div class="rs-sec-body'+(expanded.personal?"":" hidden")+'">'
      +'<div class="rs-grid">'
      +inp("name","Full name","text","Aarav Sharma")
      +inp("title","Title / headline","text","BSc Physical Science student")
      +inp("email","Email","email","you@example.com")
      +inp("phone","Phone","tel","+91 98765 43210")
      +inp("city","City","text","Ghaziabad, India")
      +inp("linkedin","LinkedIn URL","url","https://linkedin.com/in/you")
      +inp("github","GitHub URL","url","https://github.com/you")
      +inp("portfolio","Portfolio / website URL","url","https://example.com")
      +'</div>'
      +'<label class="f rs-f full"><span>Other links (one per line)</span><textarea data-field="links" rows="2" maxlength="2000" placeholder="https://…">'+esc((p.links||[]).join("\n"))+'</textarea></label>'
      +'<p class="kbd-note">Saved only when you choose Save in the Profiles tab. Nothing here is uploaded.</p>'
      +'</div></div>';
  }
  function itemHTML(sec,it,idx){
    const kind=sec.kind, fields=RS_FIELDS[kind]||[];
    let h='<div class="rs-entry" data-entry="'+sec.id+':'+idx+'"><div class="rs-entry-bar"><b>'+esc(kind==="skills"?(it.group||"Skill group"):kind==="research"?(it.text||"Research item"):kind==="projects"?(it.name||"Project"):kind==="education"?(it.institution||"Education"):kind==="certifications"?(it.name||"Certification"):kind==="achievements"?(it.text||"Achievement"):kind==="languages"?(it.name||"Language"):(it.org||it.title||"Entry"))+'</b>'
      +'<button type="button" class="rs-icobtn" data-act="item-up" data-sec="'+sec.id+'" data-item="'+idx+'" '+(idx===0?"disabled":"")+' aria-label="Move entry up">'+rsIcon("up",17)+'</button>'
      +'<button type="button" class="rs-icobtn" data-act="item-down" data-sec="'+sec.id+'" data-item="'+idx+'" '+((idx===(sec.items||[]).length-1)?"disabled":"")+' aria-label="Move entry down">'+rsIcon("down",17)+'</button>'
      +'<button type="button" class="rs-icobtn danger" data-act="item-del" data-sec="'+sec.id+'" data-item="'+idx+'" aria-label="Remove entry">'+rsIcon("trash",17)+'</button></div>';
    h+='<div class="rs-grid">';
    for(const f of fields){
      const [name,label,span,type]=f;
      if(type==="check"){
        h+='<label class="rs-checkline full"><input type="checkbox" data-f="'+name+'" data-sec="'+sec.id+'" data-item="'+idx+'" '+(it[name]?"checked":"")+'><span>'+esc(label)+'</span></label>';
        continue;
      }
      if(type==="select"){
        h+='<label class="f rs-f"><span>'+esc(label)+'</span><select data-f="'+name+'" data-sec="'+sec.id+'" data-item="'+idx+'">'
          +RS_RESEARCH_TYPES.map(t=>'<option value="'+t[0]+'"'+(it[name]===t[0]?" selected":"")+'>'+esc(t[1])+'</option>').join("")+'</select></label>';
        continue;
      }
      const val=String(it[name]??"");
      const max=name==="bullets"||name==="description"||name==="contributions"||name==="coursework"||name==="achievements"?5000:300;
      h+='<label class="f rs-f'+(span===2?" full":"")+'"><span>'+esc(label)+'</span>'
        +(type==="ta"
          ?'<textarea data-f="'+name+'" data-sec="'+sec.id+'" data-item="'+idx+'" rows="3" maxlength="'+max+'">'+esc(val)+'</textarea>'
          :'<input data-f="'+name+'" data-sec="'+sec.id+'" data-item="'+idx+'" type="text" maxlength="'+max+'" value="'+escAttr(val)+'">')
        +'</label>';
    }
    h+='</div></div>';
    return h;
  }
  function sectionHTML(sec,idx){
    const open=!!expanded[sec.id];
    const sum=rsSectionSummary(sec);
    let h='<div class="rs-sec'+(open?" open":"")+(menuOpen===sec.id?" menu-open":"")+'" data-sec="'+sec.id+'">'
      +'<div style="display:flex;align-items:center"><button class="rs-sec-head" data-toggle="'+sec.id+'" aria-expanded="'+open+'"><span class="rs-sec-ic">'+rsIcon(RS_KINDS[sec.kind].icon)+'</span><span class="rs-sec-t"><b>'+esc(sec.title||RS_KINDS[sec.kind].label)+'</b><small data-sec-sum="'+sec.id+'" class="'+(sum!=="Empty"&&sum!=="Hidden"?"done":"")+'">'+esc(sum)+'</small></span><span class="chev">'+rsIcon("chev")+'</span></button>'
      +'<span class="rs-sec-menu"><button type="button" class="iconbtn" data-menu="'+sec.id+'" aria-label="Options for '+escAttr(sec.title)+'" aria-haspopup="true" aria-expanded="'+(menuOpen===sec.id)+'">•••</button>'
      +(menuOpen===sec.id?'<span class="rs-menu-pop" role="menu">'
        +'<button type="button" data-mact="hide" data-sec="'+sec.id+'">'+(sec.visible?"Hide section":"Show section")+'</button>'
        +'<button type="button" data-mact="up" data-sec="'+sec.id+'"'+(idx===0?" disabled":"")+'>Move up</button>'
        +'<button type="button" data-mact="down" data-sec="'+sec.id+'"'+(idx===model.sections.length-1?" disabled":"")+'>Move down</button>'
        +'<button type="button" class="danger" data-mact="del" data-sec="'+sec.id+'">Delete section</button>'
        +'</span>':"")
      +'</span></div>'
      +'<div class="rs-sec-body'+(open?"":" hidden")+'">';
    if(RS_KINDS[sec.kind].body){
      h+='<label class="f rs-f full"><span>'+(sec.kind==="summary"?"Summary (2–3 lines)":"Section text (one point per line)")+'</span><textarea data-body="'+idx+'" data-secbody="'+sec.id+'" rows="5" maxlength="10000" placeholder="'+(sec.kind==="summary"?"e.g. Final-year BSc student…":"")+'">'+esc(sec.body||"")+'</textarea></label>';
    } else {
      for(let i=0;i<(sec.items||[]).length;i++)h+=itemHTML(sec,sec.items[i],i);
      h+='<div class="row" style="margin-top:10px"><button type="button" class="btn small" data-act="item-add" data-sec="'+sec.id+'">'+rsIcon("plus",16)+' Add '+(sec.kind==="skills"?"skill group":sec.kind==="research"?"item":"entry")+'</button></div>';
      h+='<label class="f rs-f full"><span>Extra lines (optional — shown under this section)</span><textarea data-body="'+idx+'" data-legacy="'+sec.id+'" rows="3" maxlength="10000" placeholder="One extra line per line">'+esc(sec.legacy||"")+'</textarea></label>';
    }
    if(sec.kind!=="summary"&&sec.kind!=="custom"){
      h+='<label class="f rs-f"><span>Section heading</span><input data-heading="'+sec.id+'" type="text" maxlength="100" value="'+escAttr(sec.title||"")+'"></label>';
    }
    h+='</div></div>';
    return h;
  }
  function renderEdit(){
    const el=q('[data-panel="edit"]');
    const kindsLeft=Object.keys(RS_KINDS).filter(k=>k!=="summary"&&k!=="custom"&&!model.sections.some(s=>s.kind===k));
    el.innerHTML='<div class="panel"><h2>Edit</h2>'
      +(isSample?'<div class="rs-sample" role="note"><b>Sample resume — replace with your details.</b><span>Fictional example data, so templates preview right away.</span><button type="button" class="btn small" data-act="sample-clear">Start blank</button></div>':"")
      +'<p class="kbd-note">PDF text uses built-in Latin fonts only (A–Z, accented Latin letters, common punctuation). Hindi / Devanagari and other non-Latin scripts cannot appear in the exported PDF — keep them out of the PDF fields or use transliteration. Your editor text is never changed or lost because of this.</p>'
      +'<div class="row"><label class="grow">Template<select data-template aria-label="Template">'
      +RS_TEMPLATES.map(t=>'<option value="'+t.id+'"'+(model.template===t.id?" selected":"")+'>'+esc(t.name)+'</option>').join("")+'</select></label>'
      +'<label class="grow">Paper<select data-paper aria-label="Paper size"><option value="a4"'+(model.paper==="a4"?" selected":"")+'>A4</option><option value="letter"'+(model.paper==="letter"?" selected":"")+'>US Letter</option></select></label>'
      +'<label class="grow">Density<select data-density aria-label="Density">'+Object.keys(RS_DENSITY).map(d=>'<option value="'+d+'"'+(model.density===d?" selected":"")+'>'+esc(RS_DENSITY[d].label)+'</option>').join("")+'</select></label></div>'
      +'<details class="rs-adv"><summary>Advanced layout</summary>'
      +'<div class="row"><label>Font size (pt)<input type="number" min="9" max="14" step="0.5" data-layout="font" value="'+model.font+'"></label>'
      +'<label>Margin (mm)<input type="number" min="10" max="25" data-layout="margin" value="'+model.margin+'"></label>'
      +'<label>Line spacing<input type="number" min="1" max="1.6" step="0.1" data-layout="spacing" value="'+model.spacing+'"></label>'
      +'<label>Section spacing (mm)<input type="number" min="0" max="10" step="0.5" data-layout="sectionGap" value="'+model.sectionGap+'"></label></div>'
      +'<div class="row"><label>Font<select data-layout="fontFamily">'+Object.keys(RS_FONTS).map(f=>'<option value="'+f+'"'+(model.fontFamily===f?" selected":"")+'>'+esc(RS_FONTS[f])+'</option>').join("")+'</select></label>'
      +'<label>Heading style<select data-layout="headingStyle"><option value="caps"'+(model.headingStyle==="caps"?" selected":"")+'>UPPERCASE</option><option value="title"'+(model.headingStyle==="title"?" selected":"")+'>Title Case</option></select></label></div>'
      +'<label class="f"><span>Accent colour</span></label><div class="rs-swatchrow" role="group" aria-label="Accent colour">'
      +["#1a1a1a","#1f4e79","#6b3f22","#14532d","#5b21b6","#7c2d12"].map(c=>'<button type="button" class="rs-swatch" data-accent="'+c+'" style="background:'+c+'" aria-pressed="'+(rsConfig(model).accent===c)+'" aria-label="Accent '+c+'"></button>').join("")
      +'<button type="button" class="btn small" data-accent="">Template default</button></div>'
      +'<label class="rs-checkline"><input type="checkbox" data-layout="pageNumbers" '+(model.pageNumbers?"checked":"")+'> <span>Show page numbers</span></label>'
      +'<label class="rs-checkline"><input type="checkbox" data-layout="preferOnePage" '+(model.preferOnePage?"checked":"")+'> <span>Prefer one page (tightens spacing first; never shrinks text below 9.5 pt)</span></label>'
      +'</details>'
      +'</div>'
      +'<div data-seclist>'+personalHTML()+model.sections.map((s,i)=>sectionHTML(s,i)).join("")+'</div>'
      +'<div class="panel"><h2>Add a section</h2><div class="row"><select data-addkind aria-label="Section type">'
      +kindsLeft.map(k=>'<option value="'+k+'">'+esc(RS_KINDS[k].label)+'</option>').join("")
      +'<option value="custom">Custom section</option></select>'
      +'<button type="button" class="btn" data-act="section-add">Add section</button></div>'
      +(kindsLeft.length?"":'<p class="kbd-note">All standard sections are already in your resume.</p>')
      +'<details class="help"><summary>Offline writing help</summary>'
      +'<p><b>Action verbs:</b> '+esc(RS_VERBS)+'</p>'
      +'<p><b>Summary:</b> two or three lines — who you are, what you can do, what you are looking for. No claims you cannot back up.</p>'
      +'<p><b>Achievements:</b> what you did, how, and what changed — add a number when it is real (marks, students taught, users, time saved).</p>'
      +'<p><b>Projects:</b> problem → what you built → result. Name the tools you actually used.</p>'
      +'<p><b>Freshers / internships:</b> lead with education, projects and skills. Coursework, labs and class projects count when they are real work.</p>'
      +'<p><b>Education &amp; skills:</b> degree, institution, dates, CGPA only if it helps. Group skills (Technical, Tools, Languages) — never use percentage skill bars; they imply a measurement that does not exist.</p>'
      +'<p>Only include facts you can verify. Nothing here invents qualifications for you.</p></details></div>';
  }

  /* ---------- templates tab ---------- */
  function sampleDocFor(tplId){
    const m=JSON.parse(JSON.stringify(RS_SAMPLE));
    m.template=tplId;m.paper=model.paper;m.font=model.font;m.margin=model.margin;
    m.spacing=model.spacing;m.sectionGap=model.sectionGap;m.headingStyle=model.headingStyle;
    m.fontFamily=model.fontFamily;m.accent=model.accent;m.density=model.density;
    return rsBuildPdf(m,window.jspdf.jsPDF);
  }
  async function renderGallery(){
    const el=q('[data-panel="templates"]');
    const hash=rsDataHash(model);
    if(RS_TEMPLATES.some(t=>!gal.cache[t.id+"|"+hash]))gal.built=false;
    el.innerHTML='<div class="panel"><h2>Templates</h2><p class="kbd-note">Previews below are real renders of the actual PDF engine using fictional sample data — not mockups. Pick a card to use it.</p>'
      +'<div class="rs-tpl-grid">'+RS_TEMPLATES.map(t=>'<button type="button" class="rs-tpl'+(model.template===t.id?" sel":"")+'" data-tpl-pick="'+t.id+'" aria-pressed="'+(model.template===t.id)+'">'
        +'<span data-tplcanvas="'+t.id+'"><span class="rs-empty">Rendering…</span></span>'
        +(model.template===t.id?'<span class="rs-selmark">'+rsIcon("check",15)+'</span>':"")
        +'<b>'+esc(t.name)+'</b><small>'+esc(t.blurb)+'</small><small>'+esc(t.use)+'</small>'
        +'<span class="rs-tag">'+(t.cols===2?"Two-column":"Single-column")+'</span>'
        +(t.atsRisk?'<span class="rs-tag warn">ATS risk: two columns can read out of order in older parsers</span>':"")
        +'</button>').join("")+'</div>'
      +'<div class="rs-bigprev hidden" data-bigprev><h3 style="margin-top:0">Larger preview — <span data-bigname></span></h3><div data-bigcanvas></div><div class="row" style="margin-top:10px"><button type="button" class="btn primary" data-act="tpl-use">Use this template</button></div></div>'
      +'</div>';
    if(!gal.built){
      gal.built=true;
      try{
        await libJsPDF();await libPdfJs();
        for(const t of RS_TEMPLATES){
          if(dead)return;
          const key=t.id+"|"+rsDataHash(model);
          let canvas=gal.cache[key];
          if(!canvas){
            const doc=sampleDocFor(t.id);
            const pdf=await loadPdfDoc(new Uint8Array(doc.output("arraybuffer")));
            try{
              const pg=await pdf.getPage(1);
              const vp=pg.getViewport({scale:0.45});
              canvas=document.createElement("canvas");
              canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
              await pg.render({canvas:canvas,canvasContext:canvas.getContext("2d"),viewport:vp}).promise;
              pg.cleanup();
            } finally { try{await pdf.destroy()}catch(e){} }
            gal.cache[key]=canvas;
          }
          if(dead)return;
          const slot=el.querySelector('[data-tplcanvas="'+t.id+'"]');
          if(slot)slot.replaceChildren(canvas.cloneNode(false)),slot.firstChild.getContext("2d").drawImage(canvas,0,0);
        }
      }catch(e){ if(!dead)msg("Template previews could not be rendered: "+e.message,"err"); }
    } else {
      for(const t of RS_TEMPLATES){
        const key=t.id+"|"+rsDataHash(model);
        const canvas=gal.cache[key];
        const slot=el.querySelector('[data-tplcanvas="'+t.id+'"]');
        if(slot&&canvas){slot.replaceChildren(canvas.cloneNode(false));slot.firstChild.getContext("2d").drawImage(canvas,0,0)}
      }
    }
  }
  async function showBigTemplate(tplId){
    gal.big=tplId;
    const box=q("[data-bigprev]");if(!box)return;
    box.classList.remove("hidden");
    const t=rsTpl(tplId);
    q("[data-bigname]").textContent=t.name;
    const host=q("[data-bigcanvas]");host.innerHTML='<p class="rs-empty">Rendering…</p>';
    try{
      await libJsPDF();await libPdfJs();
      if(gal.bigDoc){try{await gal.bigDoc.destroy()}catch(e){}}
      const doc=sampleDocFor(tplId);
      const pdf=await loadPdfDoc(new Uint8Array(doc.output("arraybuffer")));
      gal.bigDoc=pdf;
      const pg=await pdf.getPage(1);
      const vp=pg.getViewport({scale:1.1});
      const canvas=document.createElement("canvas");
      canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
      await pg.render({canvas:canvas,canvasContext:canvas.getContext("2d"),viewport:vp}).promise;
      pg.cleanup();
      if(dead||gal.big!==tplId){releaseCanvas(canvas);return}
      host.replaceChildren(canvas);
    }catch(e){ if(!dead)host.innerHTML='<p class="rs-empty">Preview failed: '+esc(e.message)+'</p>'; }
  }
  /* ---------- preview tab ---------- */
  function renderPreviewShell(){
    const el=q('[data-panel="preview"]');
    el.innerHTML='<div class="panel"><h2>Preview</h2>'
      +'<p class="kbd-note">This is the actual PDF that will be downloaded, rendered with pdf.js. White paper in both themes.</p>'
      +'<div class="rs-pvbar"><button type="button" class="rs-icobtn bordered" data-act="pv-prev" aria-label="Previous page">‹</button>'
      +'<span data-pvpage style="font-size:14.5px;font-weight:600">—</span>'
      +'<button type="button" class="rs-icobtn bordered" data-act="pv-next" aria-label="Next page">›</button>'
      +'<span class="sp"></span>'
      +'<select data-zoom aria-label="Zoom"><option value="fit">Fit to width</option><option value="1">100%</option><option value="1.5">150%</option><option value="2">200%</option></select>'
      +'<button type="button" class="btn" data-download-pdf>'+rsIcon("download",16)+' Download PDF</button></div>'
      +'<div class="rs-pvwrap" data-preview aria-label="Resume page preview"></div>'
      +'<div data-fallback class="kbd-note"></div></div>'
      +'<div class="panel"><h2>ATS &amp; writing checks</h2><p class="kbd-note">Suggestions only — no score is calculated and no outcome is guaranteed. Applicant tracking systems vary.</p><ul class="rs-check" data-check></ul></div>';
    pv.page=1;
  }
  function renderChecks(){
    const box=q("[data-check]");if(!box)return;
    const items=rsAtsChecks(model,pv.total||1);
    box.innerHTML=items.map(c=>'<li class="'+(c.ok?"ok":"bad")+'"><span class="ic">'+rsIcon(c.ok?"check":"warn",16)+'</span><span>'+esc(c.text)+'</span></li>').join("");
  }
  async function renderPreviewPage(){
    const host=q("[data-preview]");if(!host||!pv.bytes)return;
    const tok=++pv.rtok;
    if(pv.doc){try{await pv.doc.destroy()}catch(e){} pv.doc=null;}
    try{
      await libPdfJs();
      if(dead||tok!==pv.rtok)return;
      const pdf=await loadPdfDoc(pv.bytes.slice(0));
      if(dead||tok!==pv.rtok){try{await pdf.destroy()}catch(e){} return}
      pv.doc=pdf;pv.total=pdf.numPages;
      if(pv.page>pv.total)pv.page=pv.total;
      if(pv.page<1)pv.page=1;
      const pg=await pdf.getPage(pv.page);
      let scale=pv.zoom==="fit"?1:Number(pv.zoom);
      if(pv.zoom==="fit"){
        const avail=(host.clientWidth||520)-24;
        scale=Math.max(0.4,avail/pg.getViewport({scale:1}).width);
      }
      const vp=pg.getViewport({scale:scale});
      const canvas=document.createElement("canvas");
      canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
      await pg.render({canvas:canvas,canvasContext:canvas.getContext("2d"),viewport:vp}).promise;
      pg.cleanup();
      if(dead||tok!==pv.rtok){releaseCanvas(canvas);return}
      host.querySelectorAll("canvas").forEach(releaseCanvas);
      host.replaceChildren(canvas);
      const lbl=q("[data-pvpage]");if(lbl)lbl.textContent="Page "+pv.page+" of "+pv.total;
      renderChecks();
    }catch(e){
      if(!dead&&tok===pv.rtok){host.querySelectorAll("canvas").forEach(releaseCanvas);host.replaceChildren();
        const fb=q("[data-fallback]");if(fb)fb.textContent="Preview failed: "+e.message;}
    }
  }
  async function preview(n){
    let doc=null,committed=false;
    try{
      await libJsPDF();
      if(dead||n!==seq)return;
      doc=rsBuildPdf(model,window.jspdf.jsPDF);
      const pages=doc.getNumberOfPages();
      pv.bytes=new Uint8Array(doc.output("arraybuffer"));
      pv.total=pages;
      const pl=q("[data-pages]");if(pl)pl.textContent=pages+" page"+(pages===1?"":"s");
      const fb=q("[data-fallback]");if(fb)fb.textContent="";
      committed=true;
      if(tab==="preview"||q("[data-preview]"))await renderPreviewPage();
      renderChecks();
    }catch(e){
      if(!dead&&n===seq){
        const pl=q("[data-pages]");if(pl)pl.textContent=e.message;
        const host=q("[data-preview]");if(host){host.querySelectorAll("canvas").forEach(releaseCanvas);host.replaceChildren()}
        const fb=q("[data-fallback]");if(fb)fb.textContent=e.message;
        renderChecks();
      }
    }
  }
  function update(){
    clearTimeout(timer);
    const n=++seq;
    timer=setTimeout(()=>preview(n),350);
  }
  async function exportPdf(){
    try{
      await libJsPDF();if(dead)return;
      const doc=rsBuildPdf(model,window.jspdf.jsPDF);
      download(doc.output("blob"),(model.personal.name.trim().replace(/[^a-z0-9_-]+/gi,"-")||"resume")+".pdf");
      msg("PDF exported.","ok");
    }catch(e){msg(e.message,"err")}
  }
  /* ---------- profiles tab ---------- */
  function profiles(){
    try{const x=JSON.parse(localStorage.getItem(key)||"{}");return x&&typeof x==="object"&&!Array.isArray(x)?x:{}}
    catch(e){return {}}
  }
  function listProfiles(){
    try{
      const p=profiles();
      const sel=q("[data-profiles]"), cur=sel?sel.value:"";
      q("[data-profiles]").replaceChildren(...Object.keys(p).map(n=>new Option(n,n)));
      if(sel&&cur&&Object.hasOwn(p,cur))sel.value=cur;
      const host=q("[data-profile-list]");
      if(host){
        const names=Object.keys(p);
        host.innerHTML=names.length?names.map(n=>{
          let meta="";
          try{const v=rsValidate(p[n]);meta=[v.personal.name||"Unnamed",rsTpl(v.template).name,v.sections.filter(s=>!rsSectionEmpty(s)).length+" sections"].filter(Boolean).join(" · ")}
          catch(e){meta="Saved profile (could not be read)"}
          return '<div class="rs-prow"><div class="nm"><b>'+esc(n)+'</b><small>'+esc(meta)+'</small></div>'
            +'<button type="button" class="btn small" data-act="prof-load" data-name="'+escAttr(n)+'">Load</button>'
            +'<button type="button" class="rs-icobtn danger" data-act="prof-del" data-name="'+escAttr(n)+'" aria-label="Delete '+escAttr(n)+'">'+rsIcon("trash",17)+'</button></div>';
        }).join(""):'<p class="rs-empty">No saved profiles yet. Save one below — it stays on this device only.</p>';
      }
    }catch(e){msg("Saved profiles are unavailable.","err")}
  }
  function renderProfiles(){
    const el=q('[data-panel="profiles"]');
    el.innerHTML='<div class="panel"><h2>Profiles</h2>'
      +'<p class="kbd-note">Profiles are stored only on this device, only when you save. JSON backups contain your personal information — keep them private.</p>'
      +'<div data-profile-list></div>'
      +'<label class="f">Profile name<input data-profile-name maxlength="80" placeholder="e.g. Internship application"></label>'
      +'<label class="f">Saved profiles<select data-profiles aria-label="Saved profiles"></select></label>'
      +'<div class="row"><button type="button" class="btn primary" data-save>Save</button>'
      +'<button type="button" class="btn" data-load>Load</button>'
      +'<button type="button" class="btn" data-delete>Delete</button>'
      +'<button type="button" class="btn" data-rename>Rename</button>'
      +'<button type="button" class="btn" data-duplicate>Duplicate</button></div>'
      +'<div class="row" style="margin-top:10px"><button type="button" class="btn" data-act="prof-new">New blank resume</button>'
      +'<button type="button" class="btn" data-act="sample-load">Load sample resume</button>'
      +'<button type="button" class="btn" data-backup>Export JSON</button>'
      +'<button type="button" class="btn" data-import>Import JSON</button>'
      +'<input type="file" accept=".json,application/json" data-file class="hidden"></div>'
      +'<p class="kbd-note">Settings → Privacy &amp; data → Clear Saved Profiles deletes every profile here (storage key <code>ptb-resume-profiles</code>).</p>'
      +'</div>';
    listProfiles();
  }
  function loadModel(x){
    const keep=q("[data-profiles]")?q("[data-profiles]").value:null;
    model=rsValidate(x);isSample=false;
    savedSnap=JSON.stringify(model);
    expanded={personal:true};
    gal.built=false;gal.cache={};
    pv.page=1;
    renderEdit();renderPreviewShell();renderProfiles();
    if(keep){const s2=q("[data-profiles]");if(s2){try{if(Object.hasOwn(profiles(),keep))s2.value=keep}catch(e){}}}
    setTab(tab,true);
    update();
  }
  function guardReplace(fn){
    if(!isDirty()){fn();return}
    confirmSheet("Replace current resume?","You have unsaved changes in the editor. Loading something else will discard them.","Replace",fn);
  }
  /* ---------- tabs ---------- */
  function setTab(name,keep){
    tab=name;
    qa("[data-tab]").forEach(b=>b.setAttribute("aria-selected",b.dataset.tab===name?"true":"false"));
    qa("[data-panel]").forEach(p=>p.classList.toggle("hidden",p.dataset.panel!==name));
    if(name==="templates"){renderGallery();}
    if(name==="preview"){renderPreviewPage();renderChecks();}
    if(name==="profiles")listProfiles();
    if(!keep){const t=q('[data-tab="'+name+'"]');if(t)t.scrollIntoView({block:"nearest"})}
  }
  /* ---------- shell ---------- */
  root.innerHTML='<div class="panel rs-top"><div><h2 style="margin:0">Resume / CV Builder</h2><p class="kbd-note" style="margin:4px 0 0">Build a text-based resume locally. Save a profile only if you choose. No guaranteed ATS score.</p></div>'
    +'<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><span class="rs-pages" data-pages></span><button type="button" class="btn primary" data-export>'+rsIcon("download",16)+' Download PDF</button></div></div>'
    +'<div class="edtabs" role="tablist" aria-label="Resume sections">'
    +'<button type="button" class="edtab" data-tab="edit" role="tab" aria-selected="true">Edit</button>'
    +'<button type="button" class="edtab" data-tab="templates" role="tab" aria-selected="false">Templates</button>'
    +'<button type="button" class="edtab" data-tab="preview" role="tab" aria-selected="false">Preview</button>'
    +'<button type="button" class="edtab" data-tab="profiles" role="tab" aria-selected="false">Profiles</button></div>'
    +'<div data-panel="edit"></div><div data-panel="templates" class="hidden"></div><div data-panel="preview" class="hidden"></div><div data-panel="profiles" class="hidden"></div>'
    +'<div class="status" data-status role="status"></div>';
  /* First open: load the most recently saved profile if one exists, else
     prefill the fictional sample (clearly labelled; never real user data). */
  try{
    const savedNames=Object.keys(profiles());
    if(savedNames.length)model=rsValidate(profiles()[savedNames[savedNames.length-1]]);
    else{model=JSON.parse(JSON.stringify(RS_SAMPLE));isSample=true}
  }catch(e){model=rsFresh();isSample=false}
  savedSnap=JSON.stringify(model);
  renderEdit();renderPreviewShell();renderProfiles();
  /* ---------- events (delegated; inputs update the model, never re-render) ---------- */
  root.addEventListener("input",e=>{
    const t=e.target;
    if(t.matches("[data-field]")){
      const k=t.dataset.field;
      if(k==="links")model.personal.links=t.value.split("\n").map(s=>s.trim()).filter(Boolean);
      else model.personal[k]=t.value;
      const sum=q('[data-sec-sum="personal"]');
      if(sum){sum.textContent=model.personal.name.trim()?model.personal.name.trim():"Empty — add your name first";sum.classList.toggle("done",!!model.personal.name.trim())}
      update();return;
    }
    if(t.matches("[data-f]")){
      const sec=model.sections.find(s=>s.id===t.dataset.sec);if(!sec)return;
      const it=sec.items[+t.dataset.item];if(!it)return;
      it[t.dataset.f]=t.type==="checkbox"?t.checked:t.value;
      update();return;
    }
    if(t.matches("[data-secbody]")){
      const sec=model.sections.find(s=>s.id===t.dataset.secbody);if(!sec)return;
      sec.body=t.value;refreshSecSum(sec);update();return;
    }
    if(t.matches("[data-legacy]")){
      const sec=model.sections.find(s=>s.id===t.dataset.legacy);if(!sec)return;
      sec.legacy=t.value;refreshSecSum(sec);update();return;
    }
    if(t.matches("[data-heading]")){
      const sec=model.sections.find(s=>s.id===t.dataset.heading);if(!sec)return;
      sec.title=t.value;
      const head=root.querySelector('[data-sec="'+sec.id+'"] .rs-sec-t b');
      if(head)head.textContent=t.value||RS_KINDS[sec.kind].label;
      update();return;
    }
  });
  function refreshSecSum(sec){
    const el=q('[data-sec-sum="'+sec.id+'"]');
    if(el){const s=rsSectionSummary(sec);el.textContent=s;el.classList.toggle("done",s!=="Empty"&&s!=="Hidden")}
  }
  root.addEventListener("change",e=>{
    const t=e.target;
    if(t.matches("[data-template]")){model.template=t.value;gal.built=false;update();return}
    if(t.matches("[data-paper]")){model.paper=t.value;gal.built=false;update();return}
    if(t.matches("[data-density]")){model.density=t.value;gal.built=false;update();return}
    if(t.matches("[data-layout]")){
      const k=t.dataset.layout;
      if(k==="pageNumbers"||k==="preferOnePage")model[k]=t.checked;
      else if(k==="fontFamily"||k==="headingStyle")model[k]=t.value;
      else{const n=Number(t.value);if(!Number.isFinite(n)){t.value=model[k];return}model[k]=n}
      gal.built=false;update();return;
    }
    if(t.matches("[data-zoom]")){pv.zoom=t.value;renderPreviewPage();return}
    if(t.matches("[data-file]")){
      const f=t.files&&t.files[0];if(!f)return;
      (async()=>{
        try{
          if(f.size>1024*1024)throw new Error("Backup exceeds 1 MB.");
          const x=rsValidate(JSON.parse(await f.text()));
          guardReplace(()=>{loadModel(x);msg("Backup imported.","ok")});
        }catch(err){msg(err.message,"err")}
        finally{t.value=""}
      })();
      return;
    }
  });
  root.addEventListener("click",e=>{
    const tabBtn=e.target.closest("[data-tab]");
    if(tabBtn){setTab(tabBtn.dataset.tab);return}
    const tog=e.target.closest("[data-toggle]");
    if(tog){
      const id=tog.dataset.toggle;
      expanded[id]=!expanded[id];
      menuOpen=null;
      renderEdit();
      return;
    }
    const menuBtn=e.target.closest("[data-menu]");
    if(menuBtn){menuOpen=menuOpen===menuBtn.dataset.menu?null:menuBtn.dataset.menu;renderEdit();return}
    const mact=e.target.closest("[data-mact]");
    if(mact){
      const id=mact.dataset.sec, idx=model.sections.findIndex(s=>s.id===id);
      if(idx<0)return;
      const sec=model.sections[idx], act=mact.dataset.mact;
      menuOpen=null;
      if(act==="hide"){sec.visible=!sec.visible;renderEdit();update();return}
      if(act==="up"&&idx>0){const t=model.sections[idx-1];model.sections[idx-1]=sec;model.sections[idx]=t;renderEdit();update();return}
      if(act==="down"&&idx<model.sections.length-1){const t=model.sections[idx+1];model.sections[idx+1]=sec;model.sections[idx]=t;renderEdit();update();return}
      if(act==="del"){
        const label=sec.title||RS_KINDS[sec.kind].label;
        const has=!rsSectionEmpty(sec);
        const go=()=>{model.sections.splice(idx,1);delete expanded[id];renderEdit();update();msg("Section removed.","ok")};
        if(has)confirmSheet("Delete section “"+label+"” ?","Its content will be removed from this resume. Saved profiles are not affected.","Delete section",go);
        else go();
        return;
      }
      return;
    }
    const actBtn=e.target.closest("[data-act]");
    if(actBtn){
      const act=actBtn.dataset.act, secId=actBtn.dataset.sec;
      if(act==="item-add"){
        const sec=model.sections.find(s=>s.id===secId);if(!sec)return;
        if((sec.items||[]).length>=RS_MAX_ITEMS){msg("Maximum "+RS_MAX_ITEMS+" entries in a section.","err");return}
        sec.items.push(RS_KINDS[sec.kind].item());
        expanded[secId]=true;renderEdit();update();return;
      }
      if(act==="item-del"){
        const sec=model.sections.find(s=>s.id===secId);if(!sec)return;
        sec.items.splice(+actBtn.dataset.item,1);renderEdit();update();return;
      }
      if(act==="item-up"||act==="item-down"){
        const sec=model.sections.find(s=>s.id===secId);if(!sec)return;
        const i=+actBtn.dataset.item, j=i+(act==="item-up"?-1:1);
        if(j<0||j>=sec.items.length)return;
        const t=sec.items[i];sec.items[i]=sec.items[j];sec.items[j]=t;
        renderEdit();update();return;
      }
      if(act==="section-add"){
        const kind=q("[data-addkind]").value;
        if(kind!=="custom"&&model.sections.some(s=>s.kind===kind)){msg("That section already exists.","err");return}
        if(model.sections.length>=RS_MAX_SECTIONS){msg("Maximum "+RS_MAX_SECTIONS+" sections.","err");return}
        const sec={id:rsUid(),kind:kind,title:kind==="custom"?"Custom section":RS_KINDS[kind].label,visible:true,items:[],body:"",legacy:""};
        model.sections.push(sec);expanded[sec.id]=true;renderEdit();update();return;
      }
      if(act==="tpl-use"){
        if(!gal.big)return;
        model.template=gal.big;gal.built=false;
        renderEdit();msg("Template set to "+rsTpl(gal.big).name+".","ok");update();return;
      }
      if(act==="pv-prev"||act==="pv-next"){
        pv.page+=act==="pv-prev"?-1:1;renderPreviewPage();return;
      }
      if(act==="prof-new"){
        guardReplace(()=>{model=rsFresh();isSample=false;savedSnap=JSON.stringify(model);expanded={personal:true};gal.built=false;gal.cache={};pv.page=1;renderEdit();renderPreviewShell();renderProfiles();update();msg("Started a blank resume.","ok")});
        return;
      }
      if(act==="sample-clear"){
        guardReplace(()=>{model=rsFresh();isSample=false;savedSnap=JSON.stringify(model);expanded={personal:true};gal.built=false;gal.cache={};pv.page=1;renderEdit();renderPreviewShell();renderProfiles();update();msg("Sample cleared — started a blank resume.","ok")});
        return;
      }
      if(act==="sample-load"){
        guardReplace(()=>{model=JSON.parse(JSON.stringify(RS_SAMPLE));isSample=true;savedSnap=JSON.stringify(model);expanded={personal:true};gal.built=false;gal.cache={};pv.page=1;renderEdit();renderPreviewShell();renderProfiles();update();msg("Sample resume loaded.","ok")});
        return;
      }
      if(act==="prof-load"||act==="prof-del"){
        const n=actBtn.dataset.name, p=profiles();
        if(!Object.hasOwn(p,n))return;
        if(act==="prof-del"){
          confirmSheet("Delete profile “"+n+"” ?","This saved profile will be deleted from this device. The editor is not affected.","Delete profile",()=>{
            const pp=profiles();delete pp[n];
            try{localStorage.setItem(key,JSON.stringify(pp))}catch(err){msg("Could not save profiles.","err");return}
            listProfiles();msg("Profile deleted.","ok");
          });
          return;
        }
        guardReplace(()=>{try{loadModel(p[n]);q("[data-profile-name]").value=n;const s2=q("[data-profiles]");if(s2)s2.value=n;msg("Profile loaded.","ok")}catch(err){msg(err.message,"err")}});
        return;
      }
      return;
    }
    const pick=e.target.closest("[data-tpl-pick]");
    if(pick){
      const id=pick.dataset.tplPick;
      model.template=id;gal.built=false;
      renderGallery();renderEdit();update();
      showBigTemplate(id);
      return;
    }
    const sw=e.target.closest("[data-accent]");
    if(sw){model.accent=sw.dataset.accent;gal.built=false;renderEdit();update();return}
    if(e.target.closest("[data-export]")){exportPdf();return}
    if(e.target.closest("[data-download-pdf]")){exportPdf();return}
    if(e.target.closest("[data-goto-preview]")){setTab("preview");return}
    if(e.target.closest("[data-save]")){
      try{
        const n=q("[data-profile-name]").value.trim();
        if(!n||["__proto__","constructor","prototype"].includes(n))throw new Error("Enter a valid profile name.");
        const p=profiles();
        const go=()=>{
          if(Object.keys(p).length>=RS_MAX_PROFILES&&!Object.hasOwn(p,n))throw new Error("Maximum "+RS_MAX_PROFILES+" profiles.");
          p[n]=rsValidate(JSON.parse(JSON.stringify(model)));
          localStorage.setItem(key,JSON.stringify(p));
          savedSnap=JSON.stringify(model);
          listProfiles();msg("Profile saved locally.","ok");
        };
        if(Object.hasOwn(p,n))confirmSheet("Replace saved profile “"+n+"” ?","The saved copy will be replaced with the current editor contents.","Replace profile",()=>{try{go()}catch(err){msg(err.message,"err")}});
        else go();
      }catch(err){msg(err.message,"err")}
      return;
    }
    if(e.target.closest("[data-load]")){
      try{
        const n=q("[data-profiles]").value;if(!n)throw new Error("Select a saved profile.");
        guardReplace(()=>{try{loadModel(profiles()[n]);q("[data-profile-name]").value=n;const s2=q("[data-profiles]");if(s2)s2.value=n;msg("Profile loaded.","ok")}catch(err){msg(err.message,"err")}});
      }catch(err){msg(err.message,"err")}
      return;
    }
    if(e.target.closest("[data-delete]")){
      try{
        const n=q("[data-profiles]").value;if(!n)throw new Error("Select a saved profile.");
        confirmSheet("Delete profile “"+n+"” ?","This saved profile will be deleted from this device. The editor is not affected.","Delete profile",()=>{
          const p=profiles();delete p[n];
          try{localStorage.setItem(key,JSON.stringify(p))}catch(err){msg("Could not save profiles.","err");return}
          listProfiles();msg("Profile deleted.","ok");
        });
      }catch(err){msg(err.message,"err")}
      return;
    }
    if(e.target.closest("[data-rename]")||e.target.closest("[data-duplicate]")){
      const isDup=!!e.target.closest("[data-duplicate]");
      try{
        const p=profiles(), old=q("[data-profiles]").value;
        if(!Object.hasOwn(p,old))throw new Error("Select a saved profile.");
        const n=q("[data-profile-name]").value.trim();
        if(!n||n===old||["__proto__","constructor","prototype"].includes(n)||Object.hasOwn(p,n))throw new Error("Enter a new, unused profile name.");
        if(isDup&&Object.keys(p).length>=RS_MAX_PROFILES)throw new Error("Maximum "+RS_MAX_PROFILES+" profiles.");
        p[n]=rsValidate(p[old]);
        if(!isDup)delete p[old];
        localStorage.setItem(key,JSON.stringify(p));
        listProfiles();q("[data-profiles]").value=n;
        msg("Profile "+(isDup?"duplicated":"renamed")+".","ok");
      }catch(err){msg(err.message,"err")}
      return;
    }
    if(e.target.closest("[data-backup]")){
      const out=Object.assign({},rsValidate(JSON.parse(JSON.stringify(model))),{contact:rsContactMirror(model)});
      download(new Blob([JSON.stringify(out,null,2)],{type:"application/json"}),"resume-profile.json");
      return;
    }
    if(e.target.closest("[data-import]")){q("[data-file]").click();return}
  });
  document.addEventListener("click",function onDocClick(e){
    if(dead){document.removeEventListener("click",onDocClick);return}
    if(menuOpen&&!e.target.closest(".rs-sec-menu")){menuOpen=null;renderEdit()}
  });
  onToolCleanup(()=>{
    dead=true;clearTimeout(timer);
    root.querySelectorAll("canvas").forEach(releaseCanvas);
    if(pv.doc){try{pv.doc.destroy()}catch(e){}}
    if(gal.bigDoc){try{gal.bigDoc.destroy()}catch(e){}}
    Object.values(gal.cache).forEach(releaseCanvas);
    model=rsFresh();
  });
  update();
};
