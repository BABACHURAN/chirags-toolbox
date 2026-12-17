"use strict";
/* Lazy tool module for Chirag's Toolbox — Delhi Metro Route & Fare Planner.
   Loaded on demand only when the tool is opened. Shares the app globals
   (RENDER, esc, statusBox, onToolCleanup) defined by index.html.
   DMRC lines only (v1.3.1): Red, Yellow, Blue (+Vaishali branch), Green
   (+Kirti Nagar branch), Violet, Pink, Magenta, Grey, Airport Express.
   No Rapid Metro, no Aqua Line.
   The network dataset lives separately in assets/metro-data.js and is
   loaded first via TOOL_DEPS (global METRO_DATA). No network access: all
   routing, fares, map and saved journeys work offline from the bundled
   dataset. No framework, no build step.
   Fares follow the DMRC slabs effective 25 Aug 2025 (verified Dec 2026):
   weekday token slabs, Sunday / national-holiday slabs, smart card / NCMC
   10% off always and 20% off weekday off-peak, Airport Express published
   station-pair fares. Fares are always priced on the SHORTEST-distance
   route, never on the displayed route. */
/* ============ Delhi Metro ============ */
RENDER["delhi-metro"]=function(root){
 if(typeof METRO_DATA==="undefined"){root.innerHTML='<div class="panel"><p class="empty-note">Metro data could not be loaded. Check your connection, then reload the page or download the offline pack again.</p></div>';return}
 const D=METRO_DATA;
 const LINES={}; D.lines.forEach(l=>LINES[l.id]=l);
 const ST={}; D.stations.forEach(s=>ST[s.id]=s);
 const LINE_OF={}; D.stations.forEach(s=>s.l.forEach(id=>{(LINE_OF[s.id]=LINE_OF[s.id]||[]).push(id)}));
 /* Sequence id -> line id: "blue-main" -> "blue", "pink-a" -> "pink",
    "magenta-b" -> "magenta", "red" -> "red". */
 const seqLine=seq=>seq.split("-")[0];
 function segFor(a,b){
   const S=D.segments||{};
   if(S[a+">"+b]) return S[a+">"+b];
   if(S[b+">"+a]) return S[b+">"+a];
   return {};
 }
 /* adjacency: consecutive stations on each line sequence + walk links.
    An edge carries the line id, the sequence id (for direction labels),
    km / minutes from the dataset segment, and the est flag. */
 const ADJ={};
 function addEdge(a,b,km,min,line,seq,walk,note,est){
   const e1={to:b,km:km,min:min,line:line,seq:seq,walk:!!walk,note:note||null,est:!!est};
   const e2={to:a,km:km,min:min,line:line,seq:seq,walk:!!walk,note:note||null,est:!!est};
   (ADJ[a]=ADJ[a]||[]).push(e1);
   (ADJ[b]=ADJ[b]||[]).push(e2);
 }
 Object.entries(D.lineOrder).forEach(([seq,stations])=>{
   const line=seqLine(seq);
   for(let i=0;i<stations.length-1;i++){
     const seg=segFor(stations[i],stations[i+1]);
     addEdge(stations[i],stations[i+1],seg.km??null,seg.min??null,line,seq,false,null,seg.est);
   }
 });
 (D.walkLinks||[]).forEach(w=>addEdge(w.a,w.b,w.km??null,w.min??null,"walk",null,true,w.note||null,false));
 const FAV_KEY="ptb-metro-favs", HIS_KEY="ptb-metro-history";
 const loadJSON=(k,d)=>{try{const x=JSON.parse(localStorage.getItem(k)||"null");return x??d}catch(e){return d}};
 const saveJSON=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}};
 const norm=s=>(s||"").toLowerCase().replace(/[^a-z0-9\u0900-\u097f ]/g," ").replace(/\s+/g," ").trim();
 function searchStations(q){
   q=norm(q); if(!q) return D.stations.slice(0,8);
   const out=[];
   for(const s of D.stations){
     const hay=norm(s.n+" "+(s.h||"")+" "+(s.a||[]).join(" "));
     const score=hay.startsWith(q)?0:(hay.includes(q)?1:-1);
     if(score>=0) out.push({s:s,score:score,idx:hay.indexOf(q)});
   }
   out.sort((x,y)=>x.score-y.score||x.idx-y.idx||x.s.n.localeCompare(y.s.n));
   return out.slice(0,8).map(o=>o.s);
 }
 /* A stored station id is only valid while the visible input still shows
    that station's name. Any manual edit invalidates it, so Find Route can
    never silently use a stale id (Chirag's case: pick Rithala, retype the
    input as "Rajiv Chowk", Find Route still started from Rithala). */
 function resolveSelection(text,id){
   if(!id||!ST[id]) return null;
   return (text||"").trim()===ST[id].n?id:null;
 }
 /* ---- routing: Dijkstra over (station, line) states ----
    Modes: "fastest" (minutes + 4-min interchange penalty),
    "fewest" (fewest interchanges, then minutes),
    "shortest" (fewest km; segments without km fall back to minutes).
    A walk edge is its own interchange and carries no extra penalty
    (its minutes already cover the transfer). */
 function dijkstra(from,to,mode,ban){
   const dist=new Map(), prev=new Map();
   const startKey=from+"|";
   dist.set(startKey,{cost:0,min:0,km:0,kmKnown:true,changes:0});
   const pq=[[0,startKey,from,""]];
   const done=new Set();
   while(pq.length){
     let bi=0; for(let i=1;i<pq.length;i++) if(pq[i][0]<pq[bi][0]) bi=i;
     const item=pq.splice(bi,1)[0];
     const cost=item[0], key=item[1], id=item[2], lineIn=item[3];
     if(done.has(key)) continue; done.add(key);
     if(id===to) return buildRoute(key,prev,dist);
     const cur=dist.get(key);
     for(const e of (ADJ[id]||[])){
       if(ban&&ban(e,id)) continue;
       const isWalk=!!e.walk;
       const lineChange=(!isWalk&&lineIn&&lineIn!=="walk"&&e.line!==lineIn)?1:0;
       const walkChange=(isWalk&&lineIn!=="walk")?1:0;
       const change=(lineChange||walkChange)?1:0;
       const penalty=lineChange?4:0;
       const emin=e.min??(isWalk?4:2);
       const ekm=(e.km===null||e.km===undefined)?null:e.km;
       let c;
       if(mode==="fewest") c=cur.cost+change*100000+emin;
       else if(mode==="shortest") c=cur.cost+(ekm!==null?ekm:emin*0.5);
       else c=cur.cost+emin+penalty;
       const nk=e.to+"|"+(e.line||"");
       const old=dist.get(nk);
       if(!old||c<old.cost){
         dist.set(nk,{cost:c,min:cur.min+emin+penalty,km:cur.km+(ekm||0),kmKnown:cur.kmKnown&&ekm!==null,changes:cur.changes+change});
         prev.set(nk,{pkey:key,edge:e});
         pq.push([c,nk,e.to,e.line||""]);
       }
     }
   }
   return null;
 }
 function buildRoute(finalKey,prev,dist){
   const chain=[]; let k=finalKey;
   while(k){
     const bar=k.indexOf("|");
     chain.unshift({id:k.slice(0,bar),line:k.slice(bar+1)||null,edge:prev.get(k)?prev.get(k).edge:null});
     const p=prev.get(k); k=p?p.pkey:null;
   }
   const legs=[]; let cur=null;
   for(let i=1;i<chain.length;i++){
     const e=chain[i].edge, a=chain[i-1].id, b=chain[i].id;
     const line=e.walk?"walk":e.line;
     if(cur&&!e.walk&&cur.line===line&&cur.seq===e.seq){
       cur.stops.push(b); cur.km+=(e.km||0); cur.min+=(e.min??2); if(e.est) cur.est=true;
     }else{
       cur={line:line,seq:e.seq||null,walk:!!e.walk,note:e.note||null,stops:[a,b],km:e.km||0,min:e.min??2,est:!!e.est};
       legs.push(cur);
     }
   }
   /* direction terminal: first / last station of the sequence in the
      direction of travel. For the Pink ring the two arcs (pink-a /
      pink-b) are separate sequences, so each leg labels itself. */
   legs.forEach(leg=>{
     if(leg.walk){leg.dir=leg.note||"Walking interchange";return}
     const seq=D.lineOrder[leg.seq]||[];
     const first=seq.indexOf(leg.stops[0]), last=seq.indexOf(leg.stops[leg.stops.length-1]);
     const fwd=last>first;
     const term=seq[fwd?seq.length-1:0];
     leg.dir="Towards "+(ST[term]?ST[term].n:term);
   });
   const fin=dist.get(finalKey);
   let changes=0;
   for(let i=1;i<legs.length;i++) if(legs[i].line!==legs[i-1].line) changes++;
   return {legs:legs,stations:chain.map(c=>c.id),changes:changes,km:fin.km,kmKnown:fin.kmKnown,min:Math.round(fin.min),est:legs.some(l=>l.est)};
 }
 /* Up to 3 distinct alternatives: one per mode, then fastest with each
    interchange station of the fastest route banned in turn. */
 function findAlternatives(from,to){
   const modes=["fastest","fewest","shortest"];
   const seen=new Set(), alts=[];
   for(const m of modes){
     const r=dijkstra(from,to,m,null);
     if(r){const k=r.stations.join(">");if(!seen.has(k)){seen.add(k);alts.push({mode:m,route:r});}}
   }
   if(alts.length>0&&alts.length<3){
     const base=alts[0].route;
     const bans=[];
     base.legs.forEach((l,li)=>{if(li<base.legs.length-1&&!l.walk) bans.push(l.stops[l.stops.length-1]);});
     for(const s of bans){
       if(alts.length>=3) break;
       if(s===from||s===to) continue;
       const r=dijkstra(from,to,"fastest",(e,id)=>id===s||e.to===s);
       if(r){const k=r.stations.join(">");if(!seen.has(k)){seen.add(k);alts.push({mode:"fastest",route:r});}}
     }
   }
   return alts.slice(0,3);
 }
 /* ---- fares ----
    Priced on the SHORTEST-distance route (recomputed here), never on the
    displayed route. Slabs end with an open-ended {max:9999} entry (JSON
    cannot hold Infinity); the lookup falls back to the last slab.
    Smart card / NCMC: 10% off always, 20% off weekday off-peak entry,
    rounded to the nearest rupee. Sunday / holiday uses the sunday slabs.
    Airport Express: published station-pair fare, no Sunday discount, no
    verified card discount (QR fare shown + note). Mixed journeys: airport
    pair fare + main-network slab fare for (shortestKm - airportKm). */
 const F=D.fares;
 function slabFare(km,sunday){
   const slabs=sunday?F.sunday:F.slabs;
   for(const s of slabs){ if(km<=s.max) return s.f; }
   return slabs[slabs.length-1].f;
 }
 function nearBoundary(km){
   /* slab boundaries are every max except the open-ended last one */
   return F.slabs.slice(0,-1).map(s=>s.max).some(b=>Math.abs(km-b)<=0.5);
 }
 function airportPair(a,b){
   if(!F.airport) return undefined;
   if(F.airport[a+"|"+b]!==undefined) return F.airport[a+"|"+b];
   return F.airport[b+"|"+a];
 }
 function fareFor(route,opts){
   const o=Object.assign({ticket:"token",day:"weekday",offpeak:false},opts||{});
   const sunday=o.day==="holiday";
   const card=o.ticket==="card";
   const offpeak=card&&!sunday&&!!o.offpeak;
   const notes=[];
   if(!route) return {fare:null,label:"Fare not available offline",breakdown:[],estimated:false,notes:["No route to price."]};
   const from=route.stations[0], to=route.stations[route.stations.length-1];
   const short=dijkstra(from,to,"shortest",null);
   if(!short) return {fare:null,label:"Fare not available offline",breakdown:[],estimated:false,notes:["No route found, so no fare can be calculated."]};
   const airportLegs=short.legs.filter(l=>l.line==="airport");
   const breakdown=[];
   let fare=0, estimated=false;
   const cardNote="Smart-card discount on Airport Express not verified — fare shown is QR ticket.";
   if(airportLegs.length>0){
     const entry=airportLegs[0].stops[0];
     const lastLeg=airportLegs[airportLegs.length-1];
     const exit=lastLeg.stops[lastLeg.stops.length-1];
     const pair=airportPair(entry,exit);
     if(pair===undefined) return {fare:null,label:"Fare not available offline",breakdown:[],estimated:false,notes:["Airport Express fare for "+ST[entry].n+" → "+ST[exit].n+" is not in the bundled chart — check the DMRC fare calculator."]};
     const airportKm=airportLegs.reduce((t,l)=>t+l.km,0);
     const pureAirport=short.legs.length===airportLegs.length;
     breakdown.push({label:"Airport Express · "+ST[entry].n+" → "+ST[exit].n,amount:pair});
     fare+=pair;
     if(card) notes.push(cardNote);
     if(pureAirport) return {fare:fare,label:"₹"+fare,breakdown:breakdown,estimated:false,notes:notes};
     if(!short.kmKnown) return {fare:null,label:"Fare not available offline",breakdown:[],estimated:false,notes:["Distance data is incomplete for the non-Airport part of this route, so the full fare cannot be calculated offline. Airport Express alone is ₹"+pair+"."]};
     const mainKm=Math.max(0,short.km-airportKm);
     const mainBase=slabFare(mainKm,sunday);
     let mainFare=mainBase;
     if(card) mainFare=offpeak?Math.round(mainBase*(1-F.card.offpeak)):Math.round(mainBase*(1-F.card.peak));
     breakdown.push({label:"DMRC fare ("+mainKm.toFixed(1)+" km)",amount:mainBase});
     if(card&&mainFare!==mainBase) breakdown.push({label:offpeak?"Smart card / NCMC off-peak 20% off":"Smart card / NCMC 10% off",amount:-(mainBase-mainFare)});
     fare+=mainFare;
     estimated=short.est&&nearBoundary(mainKm);
     if(estimated) notes.push("Estimated fare — verify at delhimetrorail.com.");
     if(route.stations.join(">")!==short.stations.join(">")) notes.push("Fare is based on the shortest route ("+short.km.toFixed(1)+" km); the route shown may differ.");
     return {fare:fare,label:"₹"+fare,breakdown:breakdown,estimated:estimated,notes:notes};
   }
   if(!short.kmKnown) return {fare:null,label:"Fare not available offline",breakdown:[],estimated:false,notes:["Distance data is incomplete for this route, so an exact fare cannot be calculated offline. Check the DMRC fare calculator."]};
   const base=slabFare(short.km,sunday);
   let total=base;
   if(card) total=offpeak?Math.round(base*(1-F.card.offpeak)):Math.round(base*(1-F.card.peak));
   breakdown.push({label:"DMRC fare ("+short.km.toFixed(1)+" km"+(sunday?" · Sunday / holiday":"")+")",amount:base});
   if(card&&total!==base) breakdown.push({label:offpeak?"Smart card / NCMC off-peak 20% off":"Smart card / NCMC 10% off",amount:-(base-total)});
   fare=total;
   estimated=short.est&&nearBoundary(short.km);
   if(estimated) notes.push("Estimated fare — verify at delhimetrorail.com.");
   if(route.stations.join(">")!==short.stations.join(">")) notes.push("Fare is based on the shortest route ("+short.km.toFixed(1)+" km); the route shown may differ.");
   return {fare:fare,label:"₹"+fare,breakdown:breakdown,estimated:estimated,notes:notes};
 }
 /* ---- state ---- */
 let fromId=null,toId=null,pref="fastest",ticket="token",day="weekday",offpeak=false,lastRoute=null,lastAlts=[],lastAltIdx=0,renaming=-1;
 const favs=()=>loadJSON(FAV_KEY,[]);
 const hist=()=>loadJSON(HIS_KEY,[]);
 /* Short meta line at the bottom: counts, source, verification date and
    the exclusions stay visible; the full attribution and the long dataset
    notes live in the Data & sources details just below it. */
 const metaLine="DMRC lines only · "+D.stations.length+" stations · "+D.lines.length+" lines · Source: "+esc(D.meta.source)+" · Verified "+esc(D.meta.verified)+" · Dataset v"+esc(D.meta.version)+" · Excludes Soorghat (built, unopened), the Noida Aqua Line and Rapid Metro Gurugram.";
 root.innerHTML=
 '<div class="panel"><p class="tool-desc">Plan a Delhi Metro journey offline — route, fare and map.</p>'
 +'<div class="seg metro-modeseg" role="group" aria-label="Metro view"><button type="button" data-mapmode="route" aria-pressed="true">⇄ Journey</button><button type="button" data-mapmode="network" aria-pressed="false">☷ Network</button></div>'
 +'<div class="metro-journey"><div class="metro-rail" aria-hidden="true"><span class="metro-dot from"></span><span class="metro-line"></span><span class="metro-dot to"></span></div>'
 +'<div class="metro-fields"><div style="position:relative"><label class="f"><span class="sr-only">From</span><input type="text" data-from-input placeholder="From — search station…" autocomplete="off" aria-label="From station"></label><div data-from-sugg style="position:absolute;left:0;right:0;top:100%;z-index:5;background:var(--surface);border:1px solid var(--line);border-radius:10px;max-height:240px;overflow:auto;box-shadow:0 8px 24px rgba(0,0,0,.18)"></div></div>'
 +'<div style="position:relative"><label class="f"><span class="sr-only">To</span><input type="text" data-to-input placeholder="To — search station…" autocomplete="off" aria-label="To station"></label><div data-to-sugg style="position:absolute;left:0;right:0;top:100%;z-index:5;background:var(--surface);border:1px solid var(--line);border-radius:10px;max-height:240px;overflow:auto;box-shadow:0 8px 24px rgba(0,0,0,.18)"></div></div></div>'
 +'<button class="btn metro-swap" data-swap aria-label="Swap source and destination">⇅</button></div>'
 +'<div class="row"><label class="grow">Route preference<select data-pref><option value="fastest">Fastest</option><option value="fewest">Fewest interchanges</option><option value="shortest">Shortest distance</option></select></label>'
 +'<label class="grow">Ticket<select data-ticket><option value="token">QR ticket / Token</option><option value="card">Smart card / NCMC</option></select></label>'
 +'<label class="grow">Day<select data-day><option value="weekday">Weekday</option><option value="holiday">Sunday / national holiday</option></select></label></div>'
 +'<label data-offpeak-wrap hidden style="display:block;margin:8px 0"><input type="checkbox" data-offpeak> Off-peak entry (before 8 AM, 12–5 PM, after 9 PM) — 20% off with smart card / NCMC</label>'
 +'<div class="row"><button class="btn primary" data-find>Find route</button><button class="btn" data-mapbtn>View map</button></div>'
 +'<div class="status" data-status role="status"></div></div>'
 +'<div class="panel" data-results hidden></div>'
 +'<div class="panel" data-mappanel hidden><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><strong>Map</strong><span class="kbd-note">Schematic — not geographically accurate.</span><span style="flex:1"></span><div role="toolbar" aria-label="Map controls" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap"><button class="btn small" data-zoomin aria-label="Zoom in">+</button><button class="btn small" data-zoomout aria-label="Zoom out">−</button><button class="btn small" data-zoomreset>Fit Route</button></div></div><div data-mapwrap style="overflow:hidden;touch-action:none;border:1px solid var(--line);border-radius:10px;background:var(--surface2);margin-top:8px"></div><div data-mapinfo class="kbd-note" style="margin-top:8px">Tap a station on the map for details.</div></div>'
 +'<div class="panel"><h2>Saved journeys</h2><div data-favs></div><h2 style="margin-top:14px">Recent journeys</h2><div data-hist></div><button class="btn small danger" data-clearhist>Clear journey history</button></div>'
 +'<p class="kbd-note" data-metro-meta>'+metaLine+'</p>'
 +'<details class="help" data-metro-sources style="margin-top:0"><summary>Data &amp; sources</summary><p style="margin:6px 0 0">'+(D.meta.attribution?esc(D.meta.attribution)+" ":"")+esc(D.meta.notes||"")+'</p></details>'
 +'<p class="kbd-note">Fares: DMRC distance slabs effective 25 Aug 2025. Confirm before travelling: <a href="https://delhimetrorail.com/" target="_blank" rel="noopener">delhimetrorail.com</a>. Live arrivals, disruptions and crowd levels are not available offline.</p>';
 const q=s=>root.querySelector(s), qa=s=>[...root.querySelectorAll(s)];
 const msg=(t,k)=>statusBox(q("[data-status]"),k||"info",esc(t));
 function stationLabel(id){const s=ST[id];return s?s.n+" · "+(LINE_OF[id]||[]).map(l=>LINES[l].name).join(" / "):id}
 function syncOffpeak(){
   q("[data-offpeak-wrap]").hidden=!(ticket==="card"&&day==="weekday");
   if(!q("[data-offpeak-wrap]").hidden) q("[data-offpeak-wrap]").style.display="block"; else q("[data-offpeak-wrap]").style.display="none";
 }
 function wirePicker(inputSel,suggSel,setter,getter){
   const inp=q(inputSel), box=q(suggSel);
   function render(){
     const list=searchStations(inp.value);
     box.innerHTML=list.map(s=>'<button type="button" data-id="'+s.id+'" style="display:block;width:100%;text-align:left;background:transparent;border:0;border-bottom:1px solid var(--line-soft);padding:9px 12px;color:var(--ink);cursor:pointer"><span>'+esc(s.n)+'</span><br><span class="kbd-note">'+esc((s.h||"")+" · "+s.l.map(l=>LINES[l].name).join(", "))+'</span></button>').join("");
     box.querySelectorAll("[data-id]").forEach(b=>b.onclick=()=>{setter(b.dataset.id);inp.value=ST[b.dataset.id].n;box.innerHTML="";});
   }
   inp.addEventListener("input",()=>{
     /* Manual edit invalidates the previous selection: if the text no
        longer matches the stored station's name, drop the id now so no
        later Find Route can use it. */
     const cur=getter?getter():null;
     if(cur&&resolveSelection(inp.value,cur)===null) setter(null);
     render();
   });
   inp.addEventListener("focus",render);
   inp.addEventListener("blur",()=>setTimeout(()=>{
     /* Only clear if the input is still unfocused: a stale timer from an
        earlier blur (e.g. clicking Find Route) must not wipe a suggestion
        list rendered after the input was refocused and retyped. */
     if(document.activeElement!==inp) box.innerHTML="";
   },200));
 }
 wirePicker("[data-from-input]","[data-from-sugg]",id=>{fromId=id},()=>fromId);
 wirePicker("[data-to-input]","[data-to-sugg]",id=>{toId=id},()=>toId);
 q("[data-swap]").onclick=()=>{
   const t=fromId; fromId=toId; toId=t;
   q("[data-from-input]").value=fromId?ST[fromId].n:"";
   q("[data-to-input]").value=toId?ST[toId].n:"";
 };
 q("[data-pref]").onchange=e=>{pref=e.target.value;if(lastRoute) renderRoute(lastRoute,lastAltIdx);};
 q("[data-ticket]").onchange=e=>{ticket=e.target.value;syncOffpeak();if(lastRoute) renderRoute(lastRoute,lastAltIdx);};
 q("[data-day]").onchange=e=>{day=e.target.value;syncOffpeak();if(lastRoute) renderRoute(lastRoute,lastAltIdx);};
 q("[data-offpeak]").onchange=e=>{offpeak=e.target.checked;if(lastRoute) renderRoute(lastRoute,lastAltIdx);};
 function routeLabel(r){
   return r.stations.length+" stations · "+r.changes+" interchange"+(r.changes===1?"":"s")+" · ~"+r.min+" min"+(r.kmKnown?" · "+r.km.toFixed(1)+" km":"");
 }
 /* Linear route diagram (mockup): one dot per station on a line coloured
    by the leg it belongs to; source green-ringed, destination red-ringed,
    interchanges ink-ringed. Horizontally scrollable on long routes. */
 function diagramHTML(r){
   const colOf={}, segCol=[];
   r.legs.forEach(leg=>{const c=leg.walk?"#888888":LINES[leg.line].color;
     for(let i=0;i<leg.stops.length-1;i++){segCol.push(c);colOf[leg.stops[i]]=c;}
     colOf[leg.stops[leg.stops.length-1]]=c;});
   let d='<div class="metro-diagram" aria-label="Route diagram"><div class="md-track">';
   r.stations.forEach((sid,i)=>{
     const s=ST[sid], c=colOf[sid]||"#888888";
     const inter=(LINE_OF[sid]||[]).length>1;
     const cls=i===0?" md-src":(i===r.stations.length-1?" md-dst":(inter?" md-inter":""));
     d+='<div class="md-station"><span class="md-dot'+cls+'" style="background:'+c+'"></span><span class="md-name">'+esc(s.n)+'</span></div>';
     if(i<r.stations.length-1) d+='<span class="md-seg" style="background:'+(segCol[i]||"#888888")+'"></span>';
   });
   return d+'</div></div>';
 }
 function renderRoute(r,altIdx){
   lastRoute=r; lastAltIdx=altIdx;
   const f=fareFor(r,{ticket:ticket,day:day,offpeak:offpeak});
   const box=q("[data-results]"); box.hidden=false;
   let h='<h2>Route</h2><p><strong>'+esc(ST[r.stations[0]].n)+' → '+esc(ST[r.stations[r.stations.length-1]].n)+'</strong></p>'
     +'<div class="metro-stats" role="group" aria-label="Journey summary">'
     +'<div class="metro-stat"><span class="ms-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14M9.5 21L11 17M14.5 21L13 17"/><circle cx="9" cy="13.5" r=".6" fill="currentColor" stroke="none"/><circle cx="15" cy="13.5" r=".6" fill="currentColor" stroke="none"/></svg></span><b>'+r.stations.length+'</b><span>Stations</span></div>'
     +'<div class="metro-stat"><span class="ms-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h13M13 3l4 4-4 4M20 17H7M11 13l-4 4 4 4"/></svg></span><b>'+r.changes+'</b><span>Changes</span></div>'
     +'<div class="metro-stat"><span class="ms-ic" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 13.4L13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.4"/></svg></span><b>'+(f&&f.fare!==null?esc(f.label):'—')+'</b><span>Fare</span></div></div>'
     +'<p class="kbd-note">'+esc(routeLabel(r))+'</p>'
     +diagramHTML(r);
   if(f&&f.fare!==null){
     h+='<div>';
     f.breakdown.forEach(b=>{h+='<div style="display:flex;justify-content:space-between;gap:12px"><span>'+esc(b.label)+'</span><strong>₹'+b.amount+'</strong></div>';});
     h+='</div>';
   }else{
     h+='<p><strong>Fare not available offline</strong></p>';
   }
   (f?f.notes:[]).forEach(n=>{h+='<p class="kbd-note">'+esc(n)+'</p>';});
   if(f&&f.estimated) h+='<p><a href="https://delhimetrorail.com/" target="_blank" rel="noopener">Estimated fare — verify at delhimetrorail.com</a></p>';
   h+='<h3>Route details</h3><div style="margin-top:12px">';
   r.legs.forEach(leg=>{
     const col=leg.walk?"#888888":LINES[leg.line].color;
     h+='<div style="--lc:'+col+';border-left:3px solid var(--lc);padding:2px 0 10px 12px;margin:0"><div><span style="display:inline-block;width:11px;height:11px;border-radius:50%;background:'+col+';margin-right:6px"></span><strong>'+esc(leg.walk?"Walking interchange":LINES[leg.line].name)+'</strong> <span class="kbd-note">'+esc(leg.dir)+' · '+leg.stops.length+' stations · ~'+Math.round(leg.min)+' min</span></div><ol style="margin:6px 0 0 4px;padding-left:16px">';
     leg.stops.forEach((sid,si)=>{
       const isEnd=si===0||si===leg.stops.length-1;
       const inter=(LINE_OF[sid]||[]).length>1&&si>0&&si<leg.stops.length-1;
       h+='<li style="'+(isEnd?"font-weight:700":"")+'">'+esc(ST[sid].n)+(ST[sid].h?' <span class="kbd-note">'+esc(ST[sid].h)+'</span>':"")+(inter?' <span class="kbd-note">· interchange: '+esc((LINE_OF[sid]||[]).map(l=>LINES[l].name).join(", "))+'</span>':"")+'</li>';
     });
     h+='</ol></div>';
   });
   h+='</div>';
   if(lastAlts.length>1){
     h+='<h3>Other options</h3><div class="row">'+lastAlts.map((a,i)=>'<button class="btn small" data-alt="'+i+'" '+(i===altIdx?"disabled":"")+'>'+esc({fastest:"Fastest",fewest:"Fewest interchanges",shortest:"Shortest"}[a.mode]||("Option "+(i+1)))+' · ~'+a.route.min+' min</button>').join("")+'</div>';
   }
   h+='<div class="row" style="margin-top:10px"><button class="btn" data-savejourney>Save journey</button><button class="btn" data-showmap>View map</button></div>';
   box.innerHTML=h;
   box.querySelectorAll("[data-alt]").forEach(b=>b.onclick=()=>{renderRoute(lastAlts[+b.dataset.alt].route,+b.dataset.alt);viewBox=null;drawMap();});
   q("[data-savejourney]").onclick=()=>{
     const name=ST[r.stations[0]].n+" → "+ST[r.stations[r.stations.length-1]].n;
     const list=favs(); list.unshift({name:name,from:r.stations[0],to:r.stations[r.stations.length-1],pref:pref,ts:Date.now()});
     saveJSON(FAV_KEY,list.slice(0,30)); renderSaved(); msg("Journey saved.","ok");
   };
   q("[data-showmap]").onclick=()=>{q("[data-mappanel]").hidden=false;viewBox=null;drawMap();q("[data-mappanel]").scrollIntoView({behavior:"smooth",block:"start"});};
 }
 function findRoute(){
   /* Defensive re-validation: a stored id is only used when the visible
      text still names that station (covers selections made by swap,
      favourites, history or map tap, which bypass the input handler). */
   fromId=resolveSelection(q("[data-from-input]").value,fromId);
   toId=resolveSelection(q("[data-to-input]").value,toId);
   if(!fromId||!toId){
     const fromTyped=q("[data-from-input]").value.trim(), toTyped=q("[data-to-input]").value.trim();
     msg(((!fromId&&fromTyped)||(!toId&&toTyped))?"That station isn't selected — pick a station from the suggestions list.":"Choose a From station and a To station.","err");return;
   }
   if(fromId===toId){msg("From and To are the same station — pick a different destination.","err");return}
   const alts=findAlternatives(fromId,toId);
   if(!alts.length){msg("No route found between these stations — they may be on disconnected networks. Check the map.","err");return}
   lastAlts=alts;
   const pi=alts.findIndex(a=>a.mode===pref);
   renderRoute(alts[pi>=0?pi:0].route,pi>=0?pi:0);
   /* A calculated journey opens in the Selected route map mode, fitted
      to the new route (viewBox=null means "fit the current mode"). */
   mapMode="route"; viewBox=null;
   drawMap(); pushHist();
 }
 function pushHist(){
   const list=hist().filter(x=>!(x.from===fromId&&x.to===toId));
   list.unshift({from:fromId,to:toId,pref:pref,ts:Date.now()});
   saveJSON(HIS_KEY,list.slice(0,10)); renderSaved();
 }
 function renderSaved(){
   const fv=q("[data-favs]"), hs=q("[data-hist]");
   const list=favs();
   fv.innerHTML=list.length?list.map((j,i)=>{
     if(i===renaming) return '<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line-soft)"><input type="text" data-rename-input maxlength="80" value="'+esc(j.name)+'" aria-label="Journey name" style="flex:1;min-width:0"><button class="btn small primary" data-renamesave="'+i+'">Save</button><button class="btn small" data-renamecancel>Cancel</button></div>';
     return '<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line-soft)"><span>'+esc(j.name)+'</span><span class="row" style="margin:0"><button class="btn small" data-favgo="'+i+'">Go</button><button class="btn small" data-favrename="'+i+'">Rename</button><button class="btn small danger" data-favdel="'+i+'">Delete</button></span></div>';
   }).join(""):'<p class="kbd-note">No saved journeys yet.</p>';
   fv.querySelectorAll("[data-favgo]").forEach(b=>b.onclick=()=>{const j=favs()[+b.dataset.favgo];fromId=j.from;toId=j.to;pref=j.pref||"fastest";q("[data-from-input]").value=ST[fromId].n;q("[data-to-input]").value=ST[toId].n;q("[data-pref]").value=pref;findRoute();});
   fv.querySelectorAll("[data-favrename]").forEach(b=>b.onclick=()=>{renaming=+b.dataset.favrename;renderSaved();const inp=q("[data-rename-input]");if(inp){inp.focus();inp.select();}});
   fv.querySelectorAll("[data-renamesave]").forEach(b=>b.onclick=()=>{const n=q("[data-rename-input]").value.trim();if(n){const l=favs();l[+b.dataset.renamesave].name=n.slice(0,80);saveJSON(FAV_KEY,l);}renaming=-1;renderSaved();});
   fv.querySelectorAll("[data-renamecancel]").forEach(b=>b.onclick=()=>{renaming=-1;renderSaved();});
   fv.querySelectorAll("[data-favdel]").forEach(b=>b.onclick=()=>{const l=favs();l.splice(+b.dataset.favdel,1);saveJSON(FAV_KEY,l);renderSaved();});
   const hh=hist();
   hs.innerHTML=hh.length?hh.map((j,i)=>'<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line-soft)"><span>'+esc(ST[j.from].n+" → "+ST[j.to].n)+'</span><button class="btn small" data-histgo="'+i+'">Go</button></div>').join(""):'<p class="kbd-note">No recent journeys yet.</p>';
   hs.querySelectorAll("[data-histgo]").forEach(b=>b.onclick=()=>{const j=hist()[+b.dataset.histgo];fromId=j.from;toId=j.to;pref=j.pref||"fastest";q("[data-from-input]").value=ST[fromId].n;q("[data-to-input]").value=ST[toId].n;q("[data-pref]").value=pref;findRoute();});
 }
 q("[data-clearhist]").onclick=()=>{saveJSON(HIS_KEY,[]);renderSaved();msg("Journey history cleared.","ok")};
 q("[data-find]").onclick=findRoute;
 q("[data-mapbtn]").onclick=()=>{const p=q("[data-mappanel]");p.hidden=!p.hidden;if(!p.hidden){viewBox=null;drawMap();}};
 q("[data-zoomreset]").onclick=()=>{viewBox=null;drawMap();};
 q("[data-zoomin]").onclick=()=>{zoomCenter(0.8);};
 q("[data-zoomout]").onclick=()=>{zoomCenter(1.25);};
 function paintMode(){qa("[data-mapmode]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.mapmode===mapMode?"true":"false"));}
 /* Journey / Network lives at the top of the tool (mockup). Switching
    modes only changes what the map draws — it never hides an open map;
    Network opens the map panel if it was closed. */
 qa("[data-mapmode]").forEach(b=>b.onclick=()=>{mapMode=b.dataset.mapmode;viewBox=null;paintMode();
   const p=q("[data-mappanel]");
   if(mapMode==="network"&&p.hidden){p.hidden=false;p.scrollIntoView({behavior:"smooth",block:"start"});}
   if(!p.hidden) drawMap();
 });
 function zoomCenter(f){
   const svgEl=q("[data-mapwrap]").querySelector("svg"); if(!svgEl||!viewBox) return;
   const cx=viewBox[0]+viewBox[2]/2, cy=viewBox[1]+viewBox[3]/2;
   viewBox=clampViewBox([cx-(cx-viewBox[0])*f,cy-(cy-viewBox[1])*f,viewBox[2]*f,viewBox[3]*f]);
   svgEl.setAttribute("viewBox",viewBox.join(" "));
   applyLabelTiers();
   scheduleMapRelayout();
 }
 /* ---- map ----
    Two modes: "route" (default after Find Route) draws a simplified
    schematic of the selected route only; "network" draws the full
    network with the selected route highlighted. The map auto-fits the
    current mode's bounds — route bounds with padding, or the whole
    network — whenever a route is calculated, the map is opened, the
    mode changes, or zoom is reset; the user's pan/zoom is otherwise
    kept across redraws. */
 let viewBox=null, mapMode="network";
 function netBounds(){
   const xs=D.stations.map(s=>s.x), ys=D.stations.map(s=>s.y);
   return {minX:Math.min.apply(null,xs)-30,maxX:Math.max.apply(null,xs)+30,minY:Math.min.apply(null,ys)-30,maxY:Math.max.apply(null,ys)+30};
 }
 function routeBounds(){
   const ids=lastRoute?lastRoute.stations:[];
   if(!ids.length) return netBounds();
   const xs=ids.map(id=>ST[id].x), ys=ids.map(id=>ST[id].y);
   const minX=Math.min.apply(null,xs), maxX=Math.max.apply(null,xs), minY=Math.min.apply(null,ys), maxY=Math.max.apply(null,ys);
   const w=Math.max(maxX-minX,80), h=Math.max(maxY-minY,80);
   /* Horizontal padding fits the longest route label centred on an edge
      station (a long name must never be clipped); vertical padding fits
      the label lanes above / below the route. Widths are measured in the
      label font, not estimated from character counts. */
   const maxLabelW=Math.max.apply(null,ids.map(id=>measureLabelWidth(ST[id].n)));
   const padX=Math.max(w*0.14+40,maxLabelW/2+16), padY=h*0.14+56;
   return {minX:minX-padX,maxX:maxX+padX,minY:minY-padY,maxY:maxY+padY};
 }
 function fitBoundsForMode(){return (mapMode==="route"&&lastRoute)?routeBounds():netBounds();}
 function clampViewBox(vb){
   const f=netBounds(), fullW=f.maxX-f.minX, fullH=f.maxY-f.minY;
   let w=Math.min(Math.max(vb[2],120),fullW*1.5);
   let h=w*vb[3]/vb[2];
   if(h>fullH*1.5){h=fullH*1.5;w=h*vb[2]/vb[3];}
   const cx=vb[0]+vb[2]/2, cy=vb[1]+vb[3]/2, mX=fullW*0.25, mY=fullH*0.25;
   return [Math.min(Math.max(cx-w/2,f.minX-mX),f.maxX+mX-w),Math.min(Math.max(cy-h/2,f.minY-mY),f.maxY+mY-h),w,h];
 }
 /* Label placement: labels render at 13px in the inherited app font, so
    a label box is measured with canvas measureText in that exact font —
    never a character-count estimate (the v1.3.3 audit caught widths as
    `chars*7+6` with no measureText anywhere). Measured widths are cached
    per font+string and measured in one batch per layout on an off-DOM
    canvas, so there is no layout thrashing; where no canvas exists (the
    Node regression harness) the char-count estimate is the fallback.
    Stations are placed greedily in priority order — source and
    destination first, then interchanges, then the rest in route order —
    and each tries the beside-the-dot slots (right / left, three rows
    each) and then centred lanes above / below that slide along the lane
    into a free gap. A long name that fits nowhere in full is retried
    wrapped over two lines, then abbreviated, then truncated; only a
    non-priority label that still fits nowhere is left off the map — its
    dot stays tappable and the tap shows the full name. A label displaced
    from its dot (a sliding lane) gets a short leader line to the dot.
    Zoom only hides labels, never moves them: the visible tier follows
    how far the current view is zoomed out from the fitted bounds. In
    Network mode the same tiers apply, but non-route stations join in:
    interchanges at any zoom, other stations only once zoomed in. */
 const LABEL_CHAR_W=7, LABEL_GAP=6, LABEL_WRAP_W=135, LABEL_LINE_DY=15;
 /* Beside-the-dot slots: {dx,dy} is the first-line baseline offset from
    the dot; lanes are centred text baselines above / below the dot. */
 const LABEL_SLOTS=[
   {dx:10,dy:4,anchor:"start"},{dx:-10,dy:4,anchor:"end"},
   {dx:10,dy:-20,anchor:"start"},{dx:10,dy:28,anchor:"start"},
   {dx:-10,dy:-20,anchor:"end"},{dx:-10,dy:28,anchor:"end"}
 ];
 const LABEL_LANES=[-20,28,-44,52,-68,76,-92,100,-116,124];
 function abbrevName(name){
   if(name.length<=22) return name;
   const short=name.replace(/Rajender/g,"Raj.").replace(/Rajendra/g,"Raj.").replace(/Chowk/g,"Chk.");
   if(short.length<=22) return short;
   if(name.length>26) return name.slice(0,23).trim()+"…";
   return name;
 }
 /* Text measurer: `measureImpl(text, fontSpec)` returns a width in px or
    null to fall back to the char-count estimate. Widths are cached per
    font+string — the same label at the same font is never measured
    twice. Pure except for the injected impl, so the Node harness can
    run it with a fake measurer. */
 function createLabelMeasurer(measureImpl){
   const cache=new Map();
   return {
     width:function(text,fontSpec){
       const key=fontSpec+"|"+text;
       const hit=cache.get(key);
       if(hit!==undefined) return hit;
       let w=null;
       try{ w=measureImpl?measureImpl(text,fontSpec):null; }catch(e){ w=null; }
       if(typeof w!=="number"||!isFinite(w)||w<=0) w=text.length*LABEL_CHAR_W;
       cache.set(key,w);
       return w;
     },
     size:function(){ return cache.size; },
     clear:function(){ cache.clear(); }
   };
 }
 let labelMeasureCtx=null, labelMeasureFont="";
 const labelMeasurer=createLabelMeasurer(function(text,fontSpec){
   if(typeof document==="undefined") return null;
   try{
     if(!labelMeasureCtx){ const c=document.createElement("canvas"); labelMeasureCtx=c.getContext("2d"); }
     if(!labelMeasureCtx) return null;
     if(labelMeasureFont!==fontSpec){ labelMeasureCtx.font=fontSpec; labelMeasureFont=fontSpec; }
     return labelMeasureCtx.measureText(text).width;
   }catch(e){ return null; }
 });
 /* The exact font the SVG labels render in (13px, inherited app font);
    refreshed from computed style at the top of drawMap. */
 let labelFontSpec="13px system-ui,-apple-system,BlinkMacSystemFont,\"Segoe UI\",Roboto,\"Helvetica Neue\",Arial,sans-serif";
 let labelFontSet=false;
 function measureLabelWidth(text){ return labelMeasurer.width(text,labelFontSpec); }
 /* Greedy word split into at most two lines, each measured no wider
    than maxLineW; the most balanced split wins. Null when the name
    cannot fit in two lines at that width (single word, or too long). */
 function wrapLabelLines(name,maxLineW,measure){
   const words=name.split(/\s+/);
   if(words.length<2) return null;
   let best=null;
   for(let k=1;k<words.length;k++){
     const l1=words.slice(0,k).join(" "), l2=words.slice(k).join(" ");
     const w1=measure(l1), w2=measure(l2);
     if(w1<=maxLineW&&w2<=maxLineW){
       const score=Math.max(w1,w2)+Math.abs(w1-w2)*0.25;
       if(!best||score<best.score) best={lines:[l1,l2],score:score};
     }
   }
   return best?best.lines:null;
 }
 /* Candidate label forms, best first: full single-line, wrapped two-line
    full name, abbreviated single-line, abbreviated wrapped, truncated
    single-line. Each candidate is {lines, w, h}: w the measured width of
    the longest line, h the box height in map units (13px font, 15px line
    step, 13 units above the first baseline, 5 below the last). */
 function labelCandidates(name,measure){
   const out=[];
   const push=function(lines){
     if(!lines||!lines.length) return;
     const w=Math.max.apply(null,lines.map(measure));
     out.push({lines:lines,w:w,h:13+(lines.length-1)*LABEL_LINE_DY+5});
   };
   push([name]);
   const wrapped=wrapLabelLines(name,LABEL_WRAP_W,measure);
   if(wrapped) push(wrapped);
   const ab=abbrevName(name);
   if(ab!==name){ push([ab]); const w2=wrapLabelLines(ab,LABEL_WRAP_W,measure); if(w2) push(w2); }
   const cut=name.length>14?name.slice(0,13).trim()+"…":null;
   if(cut&&cut!==ab) push([cut]);
   return out;
 }
 /* Pure tier rule, shared by applyLabelTiers and the tests. Route mode:
    tier 2 shows everything, tier 1 hides ordinary route stations, tier 0
    shows endpoints only. Network mode: route labels stay visible (the
    v1.3.3 blanket hide is gone); tier 0 additionally shows only
    interchanges among non-route stations, tier 1 all pri<=1, tier 2 all
    placed labels. */
 function labelShown(pri,nonRoute,tier,mode){
   if(mode==="network"){
     if(tier===2) return true;
     if(tier===1) return pri<=1;
     return pri===0||(nonRoute&&pri===1);
   }
   if(tier===2) return true;
   if(tier===1) return pri<=1;
   return pri===0;
 }
 function labelTier(){
   if(!viewBox) return 2;
   /* Network mode is judged against the whole network; route mode
      against the fitted route. */
   const fit=(mapMode==="route"&&lastRoute)?routeBounds():netBounds(), fitW=fit.maxX-fit.minX;
   const ratio=fitW/viewBox[2];
   const wrapEl=q("[data-mapwrap]");
   const effPx=wrapEl&&wrapEl.clientWidth?13*(wrapEl.clientWidth/viewBox[2]):13;
   if(ratio>=0.75&&effPx>=8) return 2;
   if(ratio>=0.4&&effPx>=5.5) return 1;
   return 0;
 }
 function applyLabelTiers(){
   const wrapEl=q("[data-mapwrap]"); const svgEl=wrapEl&&wrapEl.querySelector("svg"); if(!svgEl) return;
   const t=labelTier();
   svgEl.querySelectorAll("text[data-pri]").forEach(tx=>{
     if(tx.hasAttribute("data-unplaced")) return;
     tx.style.display=labelShown(+tx.dataset.pri,tx.hasAttribute("data-nr"),t,mapMode)?"":"none";
   });
   /* Leader lines hide and show with their label. */
   svgEl.querySelectorAll("line.metro-leader").forEach(ln=>{
     ln.style.display=labelShown(+ln.dataset.pri,ln.hasAttribute("data-nr"),t,mapMode)?"":"none";
   });
 }
 let labelTierTimer=null;
 function scheduleLabelTiers(){if(labelTierTimer)clearTimeout(labelTierTimer);labelTierTimer=setTimeout(()=>{labelTierTimer=null;applyLabelTiers();},180);}
 let mapRelayoutTimer=null, lastLayoutTier=null, lastPlaceBox=null;
 function layoutNeedsRefresh(){
   /* Network mode places extra labels once zoomed in, and only for the
      region around the current view — a zoom or pan can reveal stations
      that had no label, or change the tier. Route mode never needs it:
      its labels are placed for the whole fitted route. */
   if(mapMode!=="network"||!viewBox) return false;
   if(labelTier()!==lastLayoutTier) return true;
   if(!lastPlaceBox) return true;
   return viewBox[0]<lastPlaceBox.x0||viewBox[1]<lastPlaceBox.y0
     ||viewBox[0]+viewBox[2]>lastPlaceBox.x1||viewBox[1]+viewBox[3]>lastPlaceBox.y1;
 }
 function scheduleMapRelayout(){
   /* Re-run the label layout once the gesture settles: debounced, never
      per pointer event. */
   if(mapMode!=="network") return;
   if(mapRelayoutTimer) clearTimeout(mapRelayoutTimer);
   mapRelayoutTimer=setTimeout(()=>{mapRelayoutTimer=null;if(layoutNeedsRefresh()) drawMap();},250);
 }
 /* Pure label placement (v1.3.5 Phase 6): no DOM access, so the layout is
    unit-testable. items: [{id,x,y,name,pri,nonRoute}]; opts: {placeBox,
    viewBox, measure, slideExtra, extraLanes, initialPlaced}. Returns
    {labels:{id:{lines,x,y,anchor,pri,nonRoute,box,leader}}, unplaced:[id]}.
    Pass 1 uses the normal slide cap and lanes; pass 2 (slideExtra /
    extraLanes) lets a label slide further from its dot — a longer leader
    instead of a dropped label. A placement is only accepted when its box
    is free (inside placeBox, no overlap with any placed box), so the
    relaxed pass can never force an overlap. Endpoints (pri 0) keep the
    least-overlap fallback from before. */
 function placeLabels(items,opts){
   const placeBox=opts.placeBox, viewBox=opts.viewBox, measure=opts.measure;
   const slideExtra=opts.slideExtra||0;
   const lanes=LABEL_LANES.concat(opts.extraLanes||[]);
   const placed=(opts.initialPlaced||[]).slice();
   const labels={};
   function boxFree(b){
     if(b.x0<placeBox.x0||b.y0<placeBox.y0||b.x1>placeBox.x1||b.y1>placeBox.y1) return false;
     for(const p of placed){
       if(b.x0<p.x1+LABEL_GAP&&b.x1>p.x0-LABEL_GAP&&b.y0<p.y1+LABEL_GAP&&b.y1>p.y0-LABEL_GAP) return false;
     }
     return true;
   }
   function slotBox(s,sl,w,h){
     const x=s.x+sl.dx, y=s.y+sl.dy;
     return sl.anchor==="start"?{x0:x,y0:y-13,x1:x+w,y1:y-13+h}:{x0:x-w,y0:y-13,x1:x,y1:y-13+h};
   }
   function laneCenters(s,cand){
     const out=[];
     for(const dy of lanes){
       const y0=s.y+dy-13, y1=y0+cand.h;
       const cc=new Set([s.x]);
       for(const p of placed){
         if(p.y1<y0-LABEL_GAP||p.y0>y1+LABEL_GAP) continue;
         cc.add(p.x1+LABEL_GAP+cand.w/2);
         cc.add(p.x0-LABEL_GAP-cand.w/2);
       }
       const slide=Math.max(0,cand.w/2-6+slideExtra);
       [...cc].filter(c=>Math.abs(c-s.x)<=slide).sort((a,b)=>Math.abs(a-s.x)-Math.abs(b-s.x))
         .forEach(c=>out.push({x:c,y:s.y+dy,anchor:"middle",box:{x0:c-cand.w/2,y0:y0,x1:c+cand.w/2,y1:y1}}));
     }
     return out;
   }
   function tryPlace(s,cand){
     for(const sl of LABEL_SLOTS){
       const box=slotBox(s,sl,cand.w,cand.h);
       if(boxFree(box)) return {cand:cand,x:s.x+sl.dx,y:s.y+sl.dy,anchor:sl.anchor,box:box};
     }
     for(const lane of laneCenters(s,cand)){
       if(boxFree(lane.box)) return {cand:cand,x:lane.x,y:lane.y,anchor:"middle",box:lane.box};
     }
     return null;
   }
   function leaderFor(s,box){
     const cx=Math.min(Math.max(s.x,box.x0),box.x1);
     const cy=Math.min(Math.max(s.y,box.y0),box.y1);
     if(Math.hypot(cx-s.x,cy-s.y)<=12) return null;
     return {x1:cx,y1:cy,x2:s.x,y2:s.y};
   }
   const ordered=items.slice().sort((a,b)=>a.pri-b.pri);
   for(const it of ordered){
     const s={x:it.x,y:it.y,n:it.name};
     let got=null;
     const cands=labelCandidates(s.n,measure);
     for(const cand of cands){ got=tryPlace(s,cand); if(got) break; }
     if(!got&&it.pri===0){
       const cand=cands[0];
       const all=[];
       for(const sl of LABEL_SLOTS) all.push({x:s.x+sl.dx,y:s.y+sl.dy,anchor:sl.anchor,box:slotBox(s,sl,cand.w,cand.h)});
       laneCenters(s,cand).forEach(l=>all.push(l));
       let best=null, bestScore=Infinity;
       for(const c of all){
         let ov=0;
         for(const p of placed){
           const ox=Math.max(0,Math.min(c.box.x1,p.x1)-Math.max(c.box.x0,p.x0));
           const oy=Math.max(0,Math.min(c.box.y1,p.y1)-Math.max(c.box.y0,p.y0));
           ov+=ox*oy;
         }
         const outside=(c.box.x0<viewBox[0]+4?viewBox[0]+4-c.box.x0:0)+(c.box.x1>viewBox[0]+viewBox[2]-4?c.box.x1-(viewBox[0]+viewBox[2]-4):0)+(c.box.y0<viewBox[1]+4?viewBox[1]+4-c.box.y0:0)+(c.box.y1>viewBox[1]+viewBox[3]-4?c.box.y1-(viewBox[1]+viewBox[3]-4):0);
         const score=ov+outside*1000;
         if(score<bestScore){bestScore=score;best=c;}
       }
       if(best) got={cand:cand,x:best.x,y:best.y,anchor:best.anchor,box:best.box,fallback:true};
     }
     if(got){
       labels[it.id]={lines:got.cand.lines,x:got.x,y:got.y,anchor:got.anchor,pri:it.pri,nonRoute:!!it.nonRoute,box:got.box,leader:got.box?leaderFor(s,got.box):null};
       if(got.box&&!got.fallback) placed.push(got.box);
     }
   }
   const unplaced=ordered.filter(it=>!labels[it.id]).map(it=>it.id);
   return {labels:labels,unplaced:unplaced};
 }

 function drawMap(){
   const wrap=q("[data-mapwrap]"); if(!wrap) return;
   paintMode();
   /* The font the labels render in — canvas measurement must match it
      exactly. Read once from computed style and cached: the font family
      never changes at runtime (theme/density change colours, not the
      font), and re-reading it every layout would force a style recalc
      on every zoom/pan redraw. */
   if(!labelFontSet){ try{const cs=getComputedStyle(wrap);if(cs&&cs.fontFamily){labelFontSpec="13px "+cs.fontFamily;labelFontSet=true;}}catch(e){} }
   /* Zoom/pan state lives in viewBox and must exist from the first render:
      the + / − buttons read it, so leaving it null until the first drag
      made them no-ops on a freshly opened map. A null viewBox means
      "fit the current mode" (route bounds after Find Route, else the
      whole network). */
   if(!viewBox){const f=fitBoundsForMode();viewBox=[f.minX,f.minY,f.maxX-f.minX,f.maxY-f.minY];}
   viewBox=clampViewBox(viewBox);
   const vb=viewBox;
   const routeIds=lastRoute?new Set(lastRoute.stations):new Set();
   const inRouteMode=mapMode==="route"&&!!lastRoute;
   if(mapMode==="route"&&!lastRoute){const inf=q("[data-mapinfo]");if(inf)inf.textContent="No route yet — showing the full network. Find a route to see the route view.";}
   const priOf=id=>{
     if(lastRoute){
       if(id===lastRoute.stations[0]||id===lastRoute.stations[lastRoute.stations.length-1]) return 0;
       if((LINE_OF[id]||[]).length>1) return 1;
       if(routeIds.has(id)) return 2;
     }
     /* No route, or a station off the route: interchanges rank above
        ordinary stations in Network mode. */
     return (LINE_OF[id]||[]).length>1?1:2;
   };
   /* --- measured, collision-aware label layout --- */
   /* --- measured, collision-aware label layout (pure placeLabels) --- */
   const placeBox=mapMode==="network"
     ?{x0:vb[0]-vb[2]*0.35,y0:vb[1]-vb[3]*0.35,x1:vb[0]+vb[2]*1.35,y1:vb[1]+vb[3]*1.35}
     :{x0:vb[0]+4,y0:vb[1]+4,x1:vb[0]+vb[2]-4,y1:vb[1]+vb[3]-4};
   const tierNow=labelTier();
   lastLayoutTier=tierNow; lastPlaceBox=placeBox;
   let placeIds=[];
   if(inRouteMode&&lastRoute) placeIds=lastRoute.stations.slice();
   else if(mapMode==="network"){
     placeIds=D.stations.filter(s=>routeIds.has(s.id)||(LINE_OF[s.id]||[]).length>1).map(s=>s.id);
     if(tierNow===2){
       for(const s of D.stations){
         if(routeIds.has(s.id)||(LINE_OF[s.id]||[]).length>1) continue;
         if(s.x>=placeBox.x0&&s.x<=placeBox.x1&&s.y>=placeBox.y0&&s.y<=placeBox.y1) placeIds.push(s.id);
       }
     }
   }
   const items=placeIds.map(id=>({id:id,x:ST[id].x,y:ST[id].y,name:ST[id].n,pri:priOf(id),nonRoute:!routeIds.has(id)})).filter(it=>ST[it.id]);
   const pass1=placeLabels(items,{placeBox:placeBox,viewBox:vb,measure:measureLabelWidth});
   let labels=pass1.labels;
   if(pass1.unplaced.length){
     /* Second pass, relaxed: wider slide (+40) + two extra lanes, and the
        place margin drops to the viewBox edge (the label still renders
        inside the SVG, just closer to the edge), so a label in a dense
        staircase slides further from its dot (longer leader) instead of
        being dropped. Still collision-checked — nothing is forced to
        overlap. */
     const retry=items.filter(it=>pass1.unplaced.indexOf(it.id)>=0);
     const pass2=placeLabels(retry,{placeBox:{x0:vb[0],y0:vb[1],x1:vb[0]+vb[2],y1:vb[1]+vb[3]},viewBox:vb,measure:measureLabelWidth,slideExtra:40,extraLanes:[-140,148,-164,172],initialPlaced:Object.keys(labels).map(k=>labels[k].box).filter(Boolean)});
     labels=Object.assign({},labels,pass2.labels);
   }
   let svg='<svg viewBox="'+vb.join(" ")+'" role="img" aria-label="Delhi Metro map, schematic" style="display:block;width:100%;height:auto;touch-action:none">';
   if(inRouteMode){
     if(lastRoute) lastRoute.legs.forEach(l=>{
       const col=l.walk?"#888888":LINES[l.line].color;
       const pts=l.stops.map(id=>{const s=ST[id];return s.x+","+s.y}).join(" ");
       svg+='<polyline points="'+pts+'" fill="none" stroke="'+col+'" stroke-width="6" opacity="0.95" stroke-linejoin="round" stroke-linecap="round"/>';
     });
   }else{
     Object.entries(D.lineOrder).forEach(([seq,stations])=>{
       const line=seqLine(seq);
       const pts=stations.map(id=>{const s=ST[id];return s.x+","+s.y}).join(" ");
       svg+='<polyline points="'+pts+'" fill="none" stroke="'+LINES[line].color+'" stroke-width="3" opacity="'+(lastRoute?0.3:0.9)+'" stroke-linejoin="round" stroke-linecap="round"/>';
     });
     (D.walkLinks||[]).forEach(w=>{
       const a=ST[w.a], b=ST[w.b]; if(!a||!b) return;
       svg+='<line x1="'+a.x+'" y1="'+a.y+'" x2="'+b.x+'" y2="'+b.y+'" stroke="#888888" stroke-width="2.5" stroke-dasharray="5 4" opacity="'+(lastRoute?0.5:0.8)+'"/>';
     });
     if(lastRoute) lastRoute.legs.forEach(l=>{
       const col=l.walk?"#888888":LINES[l.line].color;
       const pts=l.stops.map(id=>{const s=ST[id];return s.x+","+s.y}).join(" ");
       svg+='<polyline points="'+pts+'" fill="none" stroke="'+col+'" stroke-width="6" opacity="0.95" stroke-linejoin="round" stroke-linecap="round"/>';
     });
   }
   /* Source/destination rings go under the stations and labels, so they
      never paint over a label (the v1.3.3 audit caught a ring covering
      "Shyam P…" on the short Rajender Nagar → Arthala route). */
   if(fromId&&ST[fromId]) svg+='<circle cx="'+ST[fromId].x+'" cy="'+ST[fromId].y+'" r="11" fill="none" stroke="#2e7d32" stroke-width="2.5"/>';
   if(toId&&ST[toId]) svg+='<circle cx="'+ST[toId].x+'" cy="'+ST[toId].y+'" r="11" fill="none" stroke="#c62828" stroke-width="2.5"/>';
   const drawStations=inRouteMode?lastRoute.stations:D.stations.map(s=>s.id);
   drawStations.forEach(id=>{
     const s=ST[id]; if(!s) return;
     const on=routeIds.has(s.id);
     const inter=(LINE_OF[s.id]||[]).length>1;
     const lab=labels[s.id];
     let textSvg="";
     if(lab){
       /* Two-line labels render as two tspans on one <text> (second line
          15 units below the first); data-nr marks a non-route label so
          Network-mode tiers can treat it differently from route labels. */
       textSvg='<text data-pri="'+lab.pri+'"'+(lab.nonRoute?' data-nr="1"':"")+' x="'+lab.x+'" y="'+lab.y+'" text-anchor="'+lab.anchor+'" style="fill:var(--ink);font-size:13px;font-family:inherit;paint-order:stroke;stroke:var(--surface);stroke-width:3px;stroke-linejoin:round">'+lab.lines.map((ln,i)=>i===0?esc(ln):'<tspan x="'+lab.x+'" dy="'+LABEL_LINE_DY+'">'+esc(ln)+'</tspan>').join("")+'</text>';
     }else if(on){
       /* Route station whose label fits nowhere: keep the name in the
          DOM (hidden) so the station is still findable; the tap shows
          the full name. */
       textSvg='<text data-pri="'+priOf(s.id)+'" data-unplaced="1" x="'+(s.x+10)+'" y="'+(s.y+4)+'" text-anchor="start" style="fill:var(--ink);font-size:13px;font-family:inherit;paint-order:stroke;stroke:var(--surface);stroke-width:3px;stroke-linejoin:round;display:none">'+esc(s.n)+'</text>';
     }
     /* A leader line, when the label is displaced from its dot, is drawn
        first inside the group so the station dot paints over its end. */
     const leaderSvg=(lab&&lab.leader)?'<line class="metro-leader" data-pri="'+lab.pri+'"'+(lab.nonRoute?' data-nr="1"':"")+' x1="'+lab.leader.x1+'" y1="'+lab.leader.y1+'" x2="'+lab.leader.x2+'" y2="'+lab.leader.y2+'" stroke="var(--ink)" stroke-opacity="0.45" stroke-width="1"/>':"";
     svg+='<g data-station="'+s.id+'" style="cursor:pointer;'+((!on&&lastRoute)?"opacity:0.55;":"")+'"><title>'+esc(s.n)+'</title>'+leaderSvg+'<circle cx="'+s.x+'" cy="'+s.y+'" r="'+(on?7:(inter?6:4.5))+'" style="fill:'+(on?"#ffffff":"var(--surface)")+';stroke:'+(inter?"var(--ink)":LINES[s.l[0]].color)+'" stroke-width="'+(on?3:2)+'"/>'+textSvg+'</g>';
   });
   svg+='</svg>';
   wrap.innerHTML=svg;
   applyLabelTiers();
   const svgEl=wrap.querySelector("svg");
   /* Tap a station for details. Note: pointer capture on the svg retargets
      pointerup (and the click event) to the svg, so a tap must be detected
      in pointerup from the pointerdown target — a plain click listener on
      the station group never fires. */
   function showStation(id){
     const s=ST[id]; if(!s) return;
     const info=q("[data-mapinfo]");
     info.innerHTML=esc(s.n+(s.h?" ("+s.h+")":"")+" — "+s.l.map(l=>LINES[l].name).join(", "))+' <button class="btn small" data-setfrom>Set as From</button> <button class="btn small" data-setto>Set as To</button>';
     info.querySelector("[data-setfrom]").onclick=()=>{fromId=s.id;q("[data-from-input]").value=s.n;drawMap();};
     info.querySelector("[data-setto]").onclick=()=>{toId=s.id;q("[data-to-input]").value=s.n;drawMap();};
   }
   /* pan (drag) + wheel zoom + pinch zoom; a drag suppresses the tap */
   const pointers=new Map();
   let pinchD0=0, moved=0, downStation=null;
   svgEl.addEventListener("pointerdown",e=>{
     try{svgEl.setPointerCapture(e.pointerId)}catch(err){}
     pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
     moved=0;
     downStation=(e.target&&e.target.closest)?e.target.closest("[data-station]"):null;
     if(pointers.size===2){const p=[...pointers.values()];pinchD0=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);}
   });
   svgEl.addEventListener("pointermove",e=>{
     if(!pointers.has(e.pointerId)) return;
     const prev=pointers.get(e.pointerId);
     pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
     moved+=Math.abs(e.clientX-prev.x)+Math.abs(e.clientY-prev.y);
     const r=svgEl.getBoundingClientRect();
     if(pointers.size===1){
       vb[0]-=(e.clientX-prev.x)*vb[2]/r.width; vb[1]-=(e.clientY-prev.y)*vb[3]/r.height;
       svgEl.setAttribute("viewBox",vb.join(" "));
     }else if(pointers.size===2){
       const p=[...pointers.values()];
       const d=Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);
       if(pinchD0>0){
         const f=pinchD0/d;
         const mx=(p[0].x+p[1].x)/2, my=(p[0].y+p[1].y)/2;
         const wx=vb[0]+(mx-r.left)/r.width*vb[2], wy=vb[1]+(my-r.top)/r.height*vb[3];
         const c=clampViewBox([wx-(wx-vb[0])*f,wy-(wy-vb[1])*f,vb[2]*f,vb[3]*f]);
         vb[0]=c[0];vb[1]=c[1];vb[2]=c[2];vb[3]=c[3];
         svgEl.setAttribute("viewBox",vb.join(" "));
         scheduleLabelTiers();
       }
       pinchD0=d;
     }
   });
   function endPointer(e){
     pointers.delete(e.pointerId);
     if(pointers.size<2) pinchD0=0;
     viewBox=vb.slice();
     applyLabelTiers();
     /* A real pan (not a tap) in Network mode may have revealed stations
        that had no label — re-run the layout once, debounced. */
     if(moved>6) scheduleMapRelayout();
     if(downStation&&moved<=6&&pointers.size===0) showStation(downStation.dataset.station);
     if(pointers.size===0) downStation=null;
   }
   svgEl.addEventListener("pointerup",endPointer);
   svgEl.addEventListener("pointercancel",endPointer);
   svgEl.addEventListener("wheel",e=>{
     e.preventDefault();
     const f=e.deltaY<0?0.85:1.18;
     const r=svgEl.getBoundingClientRect();
     const mx=vb[0]+(e.clientX-r.left)/r.width*vb[2], my=vb[1]+(e.clientY-r.top)/r.height*vb[3];
     const c=clampViewBox([mx-(mx-vb[0])*f,my-(my-vb[1])*f,vb[2]*f,vb[3]*f]);
     vb[0]=c[0];vb[1]=c[1];vb[2]=c[2];vb[3]=c[3];
     svgEl.setAttribute("viewBox",vb.join(" ")); viewBox=vb.slice();
     scheduleLabelTiers();
     scheduleMapRelayout();
   },{passive:false});
 }
 renderSaved();
 syncOffpeak();
 /* Test hook (also used by the offline regression harness): pure routing
    and fare functions, callable without driving the UI. */
 RENDER["delhi-metro"]._test={dijkstra:dijkstra,findAlternatives:findAlternatives,fareFor:fareFor,slabFare:slabFare,searchStations:searchStations,resolveSelection:resolveSelection,abbrevName:abbrevName,wrapLabelLines:wrapLabelLines,labelCandidates:labelCandidates,placeLabels:placeLabels,labelShown:labelShown,measureLabelWidth:measureLabelWidth,labelCacheSize:function(){return labelMeasurer.size()},clearLabelCache:function(){labelMeasurer.clear()},data:function(){return D}};
 onToolCleanup(()=>{viewBox=null;mapMode="network";lastRoute=null;lastAlts=[];});
};
