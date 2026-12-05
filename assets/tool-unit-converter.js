"use strict";
/* Lazy tool module — Unit Converter + Scientific Constants (Stage 3).
   Loaded on demand by openTool(). All factors and constant values are
   baked in from the SI / CODATA 2018 published dataset — no network, no
   external data. Pure data + conversion maths live between the
   UNITS-CORE markers for Node testing. Favourites are stored locally
   only (same device-only preference pattern as tool favourites). */
/*UNITS-CORE-START*/
function ucU(name,sym,factor){return{name:name,sym:sym,f:factor}}
const UC_CATS=[
 {id:"length",name:"Length",base:"metre",units:{mm:ucU("Millimetre","mm",0.001),cm:ucU("Centimetre","cm",0.01),m:ucU("Metre","m",1),km:ucU("Kilometre","km",1000),inch:ucU("Inch","in",0.0254),ft:ucU("Foot","ft",0.3048),yd:ucU("Yard","yd",0.9144),mi:ucU("Mile","mi",1609.344),nmi:ucU("Nautical mile","nmi",1852),ang:ucU("Ångström","Å",1e-10),au:ucU("Astronomical unit","AU",1.495978707e11),ly:ucU("Light-year","ly",9.4607304725808e15),pc:ucU("Parsec","pc",3.0856775814913673e16)}},
 {id:"area",name:"Area",base:"square metre",units:{cm2:ucU("Square centimetre","cm²",1e-4),m2:ucU("Square metre","m²",1),ha:ucU("Hectare","ha",1e4),km2:ucU("Square kilometre","km²",1e6),in2:ucU("Square inch","in²",6.4516e-4),ft2:ucU("Square foot","ft²",0.09290304),yd2:ucU("Square yard","yd²",0.83612736),acre:ucU("Acre","acre",4046.8564224),mi2:ucU("Square mile","mi²",2589988.110336)}},
 {id:"volume",name:"Volume",base:"cubic metre",units:{ml:ucU("Millilitre","mL",1e-6),l:ucU("Litre","L",1e-3),cm3:ucU("Cubic centimetre","cm³",1e-6),m3:ucU("Cubic metre","m³",1),in3:ucU("Cubic inch","in³",1.6387064e-5),ft3:ucU("Cubic foot","ft³",0.028316846592),galUS:ucU("Gallon (US)","gal",3.785411784e-3),galUK:ucU("Gallon (UK)","gal UK",4.54609e-3)}},
 {id:"mass",name:"Mass",base:"kilogram",units:{mg:ucU("Milligram","mg",1e-6),g:ucU("Gram","g",1e-3),kg:ucU("Kilogram","kg",1),t:ucU("Tonne","t",1000),oz:ucU("Ounce","oz",0.028349523125),lb:ucU("Pound","lb",0.45359237),u:ucU("Atomic mass unit","u",1.66053906660e-27)}},
 {id:"time",name:"Time",base:"second",units:{ns:ucU("Nanosecond","ns",1e-9),us:ucU("Microsecond","µs",1e-6),ms:ucU("Millisecond","ms",1e-3),s:ucU("Second","s",1),min:ucU("Minute","min",60),h:ucU("Hour","h",3600),day:ucU("Day","day",86400),week:ucU("Week","week",604800),yr:ucU("Year (Julian)","yr",31557600)}},
 {id:"temperature",name:"Temperature",base:"kelvin",temp:true,units:{K:{name:"Kelvin",sym:"K"},C:{name:"Degree Celsius",sym:"°C"},F:{name:"Degree Fahrenheit",sym:"°F"}}},
 {id:"pressure",name:"Pressure",base:"pascal",units:{Pa:ucU("Pascal","Pa",1),kPa:ucU("Kilopascal","kPa",1e3),bar:ucU("Bar","bar",1e5),atm:ucU("Atmosphere","atm",101325),torr:ucU("Torr","Torr",101325/760),mmHg:ucU("Millimetre of mercury","mmHg",133.322387415),psi:ucU("Pounds per square inch","psi",6894.757293168)}},
 {id:"energy",name:"Energy",base:"joule",units:{J:ucU("Joule","J",1),kJ:ucU("Kilojoule","kJ",1e3),cal:ucU("Calorie","cal",4.184),kcal:ucU("Kilocalorie","kcal",4184),kWh:ucU("Kilowatt-hour","kWh",3.6e6),eV:ucU("Electronvolt","eV",1.602176634e-19),BTU:ucU("British thermal unit","BTU",1055.05585262),erg:ucU("Erg","erg",1e-7)}},
 {id:"power",name:"Power",base:"watt",units:{W:ucU("Watt","W",1),kW:ucU("Kilowatt","kW",1e3),MW:ucU("Megawatt","MW",1e6),hp:ucU("Horsepower","hp",745.69987158227022)}},
 {id:"force",name:"Force",base:"newton",units:{N:ucU("Newton","N",1),kN:ucU("Kilonewton","kN",1e3),dyn:ucU("Dyne","dyn",1e-5),kgf:ucU("Kilogram-force","kgf",9.80665),lbf:ucU("Pound-force","lbf",4.4482216152605)}},
 {id:"speed",name:"Speed",base:"metre per second",units:{ms:ucU("Metre per second","m/s",1),kmh:ucU("Kilometre per hour","km/h",1/3.6),mph:ucU("Mile per hour","mph",0.44704),kn:ucU("Knot","kn",0.514444444444),fts:ucU("Foot per second","ft/s",0.3048)}},
 {id:"frequency",name:"Frequency",base:"hertz",units:{Hz:ucU("Hertz","Hz",1),kHz:ucU("Kilohertz","kHz",1e3),MHz:ucU("Megahertz","MHz",1e6),GHz:ucU("Gigahertz","GHz",1e9),rpm:ucU("Revolutions per minute","rpm",1/60)}},
 {id:"density",name:"Density",base:"kilogram per cubic metre",units:{kgm3:ucU("Kilogram per cubic metre","kg/m³",1),gcm3:ucU("Gram per cubic centimetre","g/cm³",1000),gl:ucU("Gram per litre","g/L",1),kgl:ucU("Kilogram per litre","kg/L",1000),lbft3:ucU("Pound per cubic foot","lb/ft³",16.01846337396)}},
 {id:"angle",name:"Angle",base:"radian",units:{rad:ucU("Radian","rad",1),deg:ucU("Degree","°",Math.PI/180),arcmin:ucU("Arcminute","′",Math.PI/10800),arcsec:ucU("Arcsecond","″",Math.PI/648000),grad:ucU("Gradian","gon",Math.PI/200),rev:ucU("Revolution","rev",2*Math.PI)}},
 {id:"charge",name:"Electric charge",base:"coulomb",units:{C:ucU("Coulomb","C",1),mC:ucU("Millicoulomb","mC",1e-3),uC:ucU("Microcoulomb","µC",1e-6),nC:ucU("Nanocoulomb","nC",1e-9),Ah:ucU("Ampere-hour","Ah",3600),mAh:ucU("Milliampere-hour","mAh",3.6),e:ucU("Elementary charges","e",1.602176634e-19)}},
 {id:"current",name:"Electric current",base:"ampere",units:{uA:ucU("Microampere","µA",1e-6),mA:ucU("Milliampere","mA",1e-3),A:ucU("Ampere","A",1),kA:ucU("Kiloampere","kA",1e3)}},
 {id:"bfield",name:"Magnetic field",base:"tesla",units:{uT:ucU("Microtesla","µT",1e-6),mT:ucU("Millitesla","mT",1e-3),T:ucU("Tesla","T",1),G:ucU("Gauss","G",1e-4)}},
 {id:"data",name:"Data storage",base:"byte",units:{bit:ucU("Bit","bit",0.125),B:ucU("Byte","B",1),KB:ucU("Kilobyte (10³ B)","KB",1e3),MB:ucU("Megabyte (10⁶ B)","MB",1e6),GB:ucU("Gigabyte (10⁹ B)","GB",1e9),TB:ucU("Terabyte (10¹² B)","TB",1e12),KiB:ucU("Kibibyte (1024 B)","KiB",1024),MiB:ucU("Mebibyte","MiB",1048576),GiB:ucU("Gibibyte","GiB",1073741824),TiB:ucU("Tebibyte","TiB",1099511627776)}}
];
function ucCat(id){return UC_CATS.find(c=>c.id===id)}
function ucToK(v,from){if(from==="K")return v;if(from==="C")return v+273.15;return (v+459.67)*5/9}
function ucFromK(k,to){if(to==="K")return k;if(to==="C")return k-273.15;return k*9/5-459.67}
function ucConvert(catId,from,to,v){
  const cat=ucCat(catId);if(!cat||!isFinite(v))return NaN;
  if(cat.temp)return ucFromK(ucToK(v,from),to);
  const fu=cat.units[from],tu=cat.units[to];if(!fu||!tu)return NaN;
  return v*fu.f/tu.f;
}
function ucSciStr(x){
  if(x===0)return"0";
  const a=Math.abs(x);
  if(a>=1e-4&&a<1e7)return String(Number(x.toPrecision(8)));
  const e=Math.floor(Math.log10(a));const m=x/Math.pow(10,e);
  return Number(m.toPrecision(8))+" × 10^"+e;
}
/* CODATA 2018 values; constants marked exact are exact by SI definition
   (2019 SI redefinition). Uncertainties are the CODATA standard
   uncertainties, shown so students quote values honestly. */
const UC_CONSTANTS=[
 {id:"c",name:"Speed of light in vacuum",sym:"c",value:299792458,unit:"m s⁻¹",note:"Exact — SI defining constant"},
 {id:"h",name:"Planck constant",sym:"h",value:6.62607015e-34,unit:"J s",note:"Exact — SI defining constant"},
 {id:"e",name:"Elementary charge",sym:"e",value:1.602176634e-19,unit:"C",note:"Exact — SI defining constant"},
 {id:"k",name:"Boltzmann constant",sym:"k",value:1.380649e-23,unit:"J K⁻¹",note:"Exact — SI defining constant"},
 {id:"na",name:"Avogadro constant",sym:"Nₐ",value:6.02214076e23,unit:"mol⁻¹",note:"Exact — SI defining constant"},
 {id:"g0",name:"Standard gravitational acceleration",sym:"g",value:9.80665,unit:"m s⁻²",note:"Exact conventional value"},
 {id:"r",name:"Universal gas constant",sym:"R",value:8.31446261815324,unit:"J mol⁻¹ K⁻¹",note:"Exact — equals Nₐ × k"},
 {id:"grav",name:"Newtonian gravitational constant",sym:"G",value:6.67430e-11,unit:"m³ kg⁻¹ s⁻²",note:"CODATA 2018 · standard uncertainty 0.00015 × 10⁻¹¹ (rel. 2.2 × 10⁻⁵)"},
 {id:"me",name:"Electron mass",sym:"mₑ",value:9.1093837015e-31,unit:"kg",note:"CODATA 2018 · rel. uncertainty 3.0 × 10⁻¹⁰"},
 {id:"mp",name:"Proton mass",sym:"mₚ",value:1.67262192369e-27,unit:"kg",note:"CODATA 2018 · rel. uncertainty 3.1 × 10⁻¹⁰"},
 {id:"mn",name:"Neutron mass",sym:"mₙ",value:1.67492749804e-27,unit:"kg",note:"CODATA 2018 · rel. uncertainty 2.8 × 10⁻¹⁰"},
 {id:"eps0",name:"Vacuum permittivity",sym:"ε₀",value:8.8541878128e-12,unit:"F m⁻¹",note:"CODATA 2018 · rel. uncertainty 1.5 × 10⁻¹⁰"},
 {id:"mu0",name:"Vacuum permeability",sym:"μ₀",value:1.25663706212e-6,unit:"N A⁻²",note:"CODATA 2018 · rel. uncertainty 1.5 × 10⁻¹⁰"}
];
/*UNITS-CORE-END*/
RENDER["unit-converter"]=function(root){
  const FKEY="ptb-uc-favs";
  function getFavsC(){try{return JSON.parse(localStorage.getItem(FKEY)||"[]")}catch(e){return[]}}
  function setFavsC(a){try{localStorage.setItem(FKEY,JSON.stringify(a))}catch(e){}}
  function copyText(t,s){
    const done=()=>statusBox(s,"ok","Copied to clipboard.");
    if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(t).then(done,()=>fallback())}else fallback();
    function fallback(){const ta=document.createElement("textarea");ta.value=t;ta.setAttribute("aria-hidden","true");document.body.appendChild(ta);ta.select();try{document.execCommand("copy");done()}catch(e){statusBox(s,"err","Copy failed — select the text manually.")}ta.remove()}
  }
  function sciHTML(x){
    if(x===0)return"0";
    const a=Math.abs(x);
    if(a>=1e-4&&a<1e7)return esc(String(Number(x.toPrecision(8))));
    const e=Math.floor(Math.log10(a));const m=x/Math.pow(10,e);
    return esc(String(Number(m.toPrecision(8))))+" × 10<sup>"+e+"</sup>";
  }
  root.innerHTML=
  '<div class="seg" role="group" aria-label="Converter or constants"><button type="button" data-uc-tab="conv" aria-pressed="true">Unit Converter</button><button type="button" data-uc-tab="const" aria-pressed="false">Scientific Constants</button></div>'
  +'<div data-uc-convpanel><div class="panel"><h2>Convert</h2>'
  +'<label class="f">Search units (jump to a unit)</label><input type="text" data-uc-usearch placeholder="e.g. gauss, litre, knot" aria-label="Search units">'
  +'<div data-uc-uhits></div>'
  +'<label class="f">Category</label><select data-uc-cat aria-label="Unit category">'+UC_CATS.map(c=>'<option value="'+c.id+'">'+c.name+'</option>').join("")+'</select>'
  +'<div class="row"><div><label class="f">Value</label><input type="number" step="any" data-uc-val value="1"></div>'
  +'<div><label class="f">From</label><select data-uc-from aria-label="From unit"></select></div></div>'
  +'<div class="row" style="margin-top:8px"><button type="button" class="btn small" data-uc-swap>⇅ Swap units</button><button type="button" class="btn small" data-uc-copyres>Copy result</button></div>'
  +'<label class="f">To</label><select data-uc-to aria-label="To unit"></select>'
  +'<div data-uc-result style="margin-top:12px"></div>'
  +'<div class="status" data-status></div></div></div>'
  +'<div data-uc-constpanel class="hidden"><div class="panel"><h2>Scientific constants</h2>'
  +'<p class="kbd-note">Values from the SI / CODATA 2018 published dataset. Constants marked “Exact” are fixed by the 2019 SI definitions; the others carry the CODATA standard uncertainty noted under each value. Everything is stored in the app — fully offline.</p>'
  +'<label class="f">Search constants</label><input type="text" data-uc-csearch placeholder="e.g. planck, electron, gravity" aria-label="Search constants">'
  +'<label class="checkline"><input type="checkbox" data-uc-favonly> Show favourites only</label>'
  +'<div data-uc-constlist></div>'
  +'<div class="status" data-status2></div></div></div>';
  const s=root.querySelector("[data-status]"),s2=root.querySelector("[data-status2]");
  const q=a=>root.querySelector("[data-uc-"+a+"]");
  function fillUnits(sel,catId,keep){
    const cat=ucCat(catId);const cur=keep?sel.value:null;
    sel.innerHTML=Object.keys(cat.units).map(k=>'<option value="'+k+'">'+esc(cat.units[k].name)+" ("+esc(cat.units[k].sym)+')</option>').join("");
    if(cur&&cat.units[cur])sel.value=cur;
  }
  function convert(){
    const catId=q("cat").value,from=q("from").value,to=q("to").value;
    const v=parseFloat(q("val").value);
    const cat=ucCat(catId);
    if(!isFinite(v)){q("result").innerHTML='<p class="empty-note">Enter a value to convert.</p>';return}
    const r=ucConvert(catId,from,to,v);
    const fu=cat.units[from],tu=cat.units[to];
    let formula;
    if(cat.temp)formula="via kelvin: K = "+(from==="C"?"°C + 273.15":from==="F"?"(°F + 459.67) × 5/9":"K");
    else formula="1 "+fu.sym+" = "+ucSciStr(fu.f)+" "+cat.base+" · result = value × "+ucSciStr(fu.f)+" ÷ "+ucSciStr(tu.f);
    q("result").innerHTML='<div class="statgrid"><div class="stat"><b>'+esc(ucSciStr(r))+'</b><span>'+esc(tu.name)+" ("+esc(tu.sym)+')</span></div>'
      +'<div class="stat"><b>'+esc(ucSciStr(v))+'</b><span>'+esc(fu.name)+" ("+esc(fu.sym)+')</span></div></div>'
      +'<p style="margin-top:10px">'+esc(ucSciStr(v))+" "+esc(fu.sym)+" = <b>"+esc(ucSciStr(r))+" "+esc(tu.sym)+"</b></p>"
      +'<p class="kbd-note">'+esc(formula)+'</p>';
    q("result").dataset.plain=v+" "+fu.sym+" = "+ucSciStr(r)+" "+tu.sym;
  }
  function onCat(){fillUnits(q("from"),q("cat").value);fillUnits(q("to"),q("cat").value);
    const keys=Object.keys(ucCat(q("cat").value).units);if(keys.length>1)q("to").value=keys[1];convert()}
  q("cat").addEventListener("change",onCat);
  ["val","from","to"].forEach(k=>{q(k).addEventListener("input",convert);q(k).addEventListener("change",convert)});
  q("swap").addEventListener("click",()=>{const a=q("from").value;q("from").value=q("to").value;q("to").value=a;convert()});
  q("copyres").addEventListener("click",()=>{const t=q("result").dataset.plain;if(t)copyText(t,s);else statusBox(s,"info","Nothing to copy yet.")});
  q("usearch").addEventListener("input",()=>{
    const term=q("usearch").value.trim().toLowerCase();const box=q("uhits");
    if(term.length<2){box.innerHTML="";return}
    const hits=[];
    UC_CATS.forEach(c=>Object.keys(c.units).forEach(k=>{const u=c.units[k];if((u.name+" "+u.sym+" "+c.name).toLowerCase().includes(term))hits.push({cat:c,k:k,u:u})}));
    box.innerHTML=hits.length?'<div class="chips">'+hits.slice(0,10).map((h,i)=>'<button type="button" class="chip" data-uc-hit="'+i+'">'+esc(h.u.name)+" · "+esc(h.cat.name)+'</button>').join("")+"</div>":'<p class="kbd-note">No unit matches.</p>';
    hits.slice(0,10).forEach((h,i)=>{box.querySelector('[data-uc-hit="'+i+'"]').addEventListener("click",()=>{q("cat").value=h.cat.id;onCat();q("from").value=h.k;convert();box.innerHTML=""})});
  });
  /* constants */
  function renderConsts(){
    const term=q("csearch").value.trim().toLowerCase(),favOnly=q("favonly").checked,favs=getFavsC();
    const list=UC_CONSTANTS.filter(c=>(!favOnly||favs.includes(c.id))&&(!term||(c.name+" "+c.sym+" "+c.unit).toLowerCase().includes(term)));
    q("constlist").innerHTML=list.length?'<div class="tablewrap"><table class="data"><thead><tr><th>Constant</th><th>Value</th><th>Unit</th><th></th></tr></thead><tbody>'
      +list.map(c=>{const fav=favs.includes(c.id);return '<tr><td><b>'+esc(c.name)+'</b> ('+esc(c.sym)+')<br><span style="color:var(--ink2);font-size:12.5px">'+esc(c.note)+'</span></td><td style="white-space:nowrap">'+sciHTML(c.value)+'</td><td>'+esc(c.unit)+'</td><td style="white-space:nowrap"><button type="button" class="btn small" data-uc-ccopy="'+c.id+'">Copy</button> <button type="button" class="btn small" data-uc-cfav="'+c.id+'" aria-label="'+(fav?"Remove ":"Add ")+esc(c.name)+' from favourites" aria-pressed="'+fav+'">'+(fav?"★":"☆")+'</button></td></tr>'}).join("")
      +"</tbody></table></div>":'<p class="empty-note">No constants match.</p>';
    q("constlist").querySelectorAll("[data-uc-ccopy]").forEach(b=>b.addEventListener("click",()=>{const c=UC_CONSTANTS.find(x=>x.id===b.dataset.ucCcopy);copyText(c.name+" ("+c.sym+") = "+ucSciStr(c.value)+" "+c.unit+" — SI/CODATA 2018",s2)}));
    q("constlist").querySelectorAll("[data-uc-cfav]").forEach(b=>b.addEventListener("click",()=>{let f=getFavsC();f=f.includes(b.dataset.ucCfav)?f.filter(x=>x!==b.dataset.ucCfav):f.concat(b.dataset.ucCfav);setFavsC(f);renderConsts()}));
  }
  q("csearch").addEventListener("input",renderConsts);
  q("favonly").addEventListener("change",renderConsts);
  root.querySelectorAll("[data-uc-tab]").forEach(b=>b.addEventListener("click",()=>{
    root.querySelectorAll("[data-uc-tab]").forEach(x=>x.setAttribute("aria-pressed",x===b?"true":"false"));
    q("convpanel").classList.toggle("hidden",b.dataset.ucTab!=="conv");
    q("constpanel").classList.toggle("hidden",b.dataset.ucTab!=="const");
  }));
  onCat();renderConsts();
};
