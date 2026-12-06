"use strict";
/* Lazy tool module for Chirag's Toolbox — loaded on demand by openTool()
   via loadScript() only when this tool is opened. Shares the app globals
   (RENDER, helpers, library loaders) defined by index.html.
   No framework, no build step. */
/* ============ Scientific calculator ============ */
/* Safe expression engine: tokenizer + recursive-descent parser. No eval(),
   no Function() — typed and tapped input can only ever do arithmetic. */
/*CALC-CORE-START*/
function calcFactorial(n){
  if(n<0||Math.round(n)!==n)throw new Error("! needs a whole number, 0 or more");
  if(n>170)throw new Error("! is too large above 170");
  let r=1;for(let i=2;i<=n;i++)r*=i;return r;
}
function calcTokenize(s){
  const toks=[];let i=0;
  while(i<s.length){
    const ch=s[i];
    if(ch===" "||ch==="\t"){i++;continue}
    if(ch==="π"){toks.push({t:"const",v:Math.PI});i++;continue}
    if(/[0-9.]/.test(ch)){
      let j=i,num="",dot=false;
      while(j<s.length&&/[0-9.]/.test(s[j])){if(s[j]==="."){if(dot)throw new Error("Bad number");dot=true}num+=s[j];j++}
      if(num===".")throw new Error("Bad number");
      toks.push({t:"num",v:parseFloat(num)});i=j;continue;
    }
    if(/[a-zA-Z]/.test(ch)){
      let j=i,id="";
      while(j<s.length&&/[a-zA-Z]/.test(s[j])){id+=s[j];j++}
      id=id.toLowerCase();
      if(id==="pi")toks.push({t:"const",v:Math.PI});
      else if(id==="e")toks.push({t:"const",v:Math.E});
      else if(id==="ans")toks.push({t:"ans"});
      else if(["sin","cos","tan","asin","acos","atan","ln","log","sqrt"].indexOf(id)>=0)toks.push({t:"fn",v:id});
      else throw new Error("Unknown name: "+id);
      i=j;continue;
    }
    if("+-*/^%()!".indexOf(ch)>=0){toks.push({t:ch});i++;continue}
    throw new Error("Unexpected character: "+ch);
  }
  return toks;
}
function calcEval(expr,deg,ans){
  const toks=calcTokenize(expr);let pos=0;
  const peek=()=>toks[pos];
  function applyFn(name,x){
    const toRad=deg?Math.PI/180:1, fromRad=deg?180/Math.PI:1;
    switch(name){
      case "sin":return Math.sin(x*toRad);
      case "cos":return Math.cos(x*toRad);
      case "tan":{const c=Math.cos(x*toRad);if(Math.abs(c)<1e-12)throw new Error("tan is undefined here");return Math.sin(x*toRad)/c}
      case "asin":if(x<-1||x>1)throw new Error("asin needs a value from -1 to 1");return Math.asin(x)*fromRad;
      case "acos":if(x<-1||x>1)throw new Error("acos needs a value from -1 to 1");return Math.acos(x)*fromRad;
      case "atan":return Math.atan(x)*fromRad;
      case "ln":if(x<=0)throw new Error("ln needs a positive number");return Math.log(x);
      case "log":if(x<=0)throw new Error("log needs a positive number");return Math.log10(x);
      case "sqrt":if(x<0)throw new Error("√ of a negative number");return Math.sqrt(x);
    }
    throw new Error("Unknown function");
  }
  function parseExpr(){
    let v=parseTerm();
    while(peek()&&(peek().t==="+"||peek().t==="-")){const op=toks[pos++].t;const r=parseTerm();v=op==="+"?v+r:v-r}
    return v;
  }
  function startsPrimary(tk){return !!tk&&(tk.t==="num"||tk.t==="const"||tk.t==="ans"||tk.t==="fn"||tk.t==="(")}
  function parseTerm(){
    let v=parseFactor();
    for(;;){
      const tk=peek();
      if(tk&&(tk.t==="*"||tk.t==="/")){pos++;const r=parseFactor();if(tk.t==="/"&&r===0)throw new Error("Division by zero");v=tk.t==="*"?v*r:v/r}
      else if(startsPrimary(tk)){v=v*parseFactor()} /* implicit multiplication: 2π, 3(4+1), (2)(3), 2sin(30) */
      else break;
    }
    return v;
  }
  function parseFactor(){
    const base=parseUnary();
    if(peek()&&peek().t==="^"){pos++;return Math.pow(base,parseFactor())} /* right-associative */
    return base;
  }
  function parseUnary(){
    if(peek()&&peek().t==="-"){pos++;return -parseUnary()}
    if(peek()&&peek().t==="+"){pos++;return parseUnary()}
    return parsePostfix();
  }
  function parsePostfix(){
    let v=parsePrimary();
    for(;;){
      const tk=peek();
      if(tk&&tk.t==="!"){pos++;v=calcFactorial(v)}
      else if(tk&&tk.t==="%"){pos++;v=v/100}
      else break;
    }
    return v;
  }
  function parsePrimary(){
    const tk=toks[pos++];
    if(!tk)throw new Error("Incomplete expression");
    if(tk.t==="num"||tk.t==="const")return tk.v;
    if(tk.t==="ans")return ans;
    if(tk.t==="("){const v=parseExpr();const c=toks[pos++];if(!c||c.t!==")")throw new Error("Missing closing bracket");return v}
    if(tk.t==="fn"){const o=toks[pos++];if(!o||o.t!=="(")throw new Error(tk.v+" needs brackets");const v=parseExpr();const c=toks[pos++];if(!c||c.t!==")")throw new Error("Missing closing bracket");return applyFn(tk.v,v)}
    throw new Error("Unexpected: "+tk.t);
  }
  if(!toks.length)throw new Error("Nothing to calculate");
  const v=parseExpr();
  if(pos<toks.length)throw new Error("Could not read the end of the expression");
  return v;
}
function calcFormat(v){
  if(typeof v!=="number"||!isFinite(v)||isNaN(v))return null;
  if(v===0)return "0";
  const r=Number(v.toPrecision(12)); /* 12 significant digits: hides binary float noise (0.1+0.2 → 0.3) */
  if(Math.abs(r)>=1e15||Math.abs(r)<1e-9)return r.toExponential(9).replace(/(\.\d*?)0+e/,"$1e").replace(/\.e/,"e");
  return String(r);
}
/*CALC-CORE-END*/
RENDER["scicalc"]=function(root){
  root.innerHTML='<div class="panel">'
    +'<div class="calc-display"><div class="calc-expr" data-expr aria-label="Expression"></div><div class="calc-result" data-result aria-label="Result">0</div></div>'
    +'<div class="calc-hist" data-hist></div>'
    +'<div class="calc-keys" data-keys></div>'
    +'<details class="help" style="margin-top:12px"><summary>Keyboard shortcuts</summary><p>Digits, + − * / ^ % ( ) and !, Enter for =, Backspace to delete, Esc to clear. History is kept only while this page stays open.</p></details>'
    +'</div>';
  const exprEl=root.querySelector("[data-expr]"),resEl=root.querySelector("[data-result]"),histEl=root.querySelector("[data-hist]"),keysEl=root.querySelector("[data-keys]");
  let expr="",ans=0,deg=true,inv=false,justEvaled=false;
  const hist=[]; /* session only: {expr, shown, result} */
  const disp=s=>s.replace(/\*/g,"×").replace(/\//g,"÷").replace(/-/g,"−");
  function keyDefs(){
    const F=(label,ins)=>({label:label,k:"fn",v:ins,cls:"fn"});
    const N=(label,ins,cls)=>({label:label,k:"ins",v:ins,cls:cls||""});
    return [
      {label:deg?"DEG":"RAD",k:"deg",cls:"fn"+(deg?"":" on")},
      {label:"INV",k:"inv",cls:"fn"+(inv?" on":"")},
      N("(","(","fn"),N(")",")","fn"),{label:"⌫",k:"back",cls:"fn"},
      inv?F("sin⁻¹","asin("):F("sin","sin("), inv?F("cos⁻¹","acos("):F("cos","cos("), inv?F("tan⁻¹","atan("):F("tan","tan("),
      {label:"C",k:"clear",cls:"op"}, N("÷","/","op"),
      inv?F("eˣ","e^("):F("ln","ln("), N("7","7"),N("8","8"),N("9","9"), N("×","*","op"),
      inv?F("10ˣ","10^("):F("log","log("), N("4","4"),N("5","5"),N("6","6"), N("−","-","op"),
      inv?F("x²","^2"):F("√","sqrt("), N("1","1"),N("2","2"),N("3","3"), N("+","+","op"),
      N("xʸ","^","fn"), N("0","0"), N(".","."), N("π","π","fn"), {label:"=",k:"eq",cls:"eq"},
      N("x!","!","fn"), N("e","e","fn"), N("Ans","Ans","fn"), N("%","%","fn"), {label:"1/x",k:"recip",cls:"fn"},
    ];
  }
  function renderKeys(){
    keysEl.innerHTML=keyDefs().map((d,i)=>'<button type="button" class="ckey '+d.cls+'" data-key="'+i+'">'+esc(d.label)+"</button>").join("");
  }
  function renderHist(){
    histEl.innerHTML=hist.map((h,i)=>'<button type="button" class="histrow" data-hist-i="'+i+'"><span class="he">'+esc(disp(h.expr))+'</span><span class="hr">= '+esc(h.result)+"</span></button>").join("");
    histEl.querySelectorAll("[data-hist-i]").forEach(b=>b.addEventListener("click",()=>{expr=hist[+b.dataset.histI].expr;justEvaled=false;paint()}));
  }
  function preview(){
    if(!expr){resEl.textContent="0";resEl.style.color="";return}
    try{const f=calcFormat(calcEval(expr,deg,ans));resEl.textContent=f===null?"Error":f;resEl.style.color=""}
    catch(e){resEl.textContent="…";resEl.style.color="var(--ink2)"}
  }
  function paint(){exprEl.textContent=disp(expr);preview()}
  function backspace(){
    if(!expr)return;
    const m=expr.match(/(sin|cos|tan|asin|acos|atan|sqrt|log|ln)\($/);
    if(m)expr=expr.slice(0,-m[0].length);
    else if(expr.endsWith("Ans"))expr=expr.slice(0,-3);
    else expr=expr.slice(0,-1);
  }
  function equals(){
    if(!expr)return;
    try{
      const v=calcEval(expr,deg,ans);const f=calcFormat(v);
      if(f===null)throw new Error("Result is not a finite number");
      hist.unshift({expr:expr,result:f});if(hist.length>30)hist.pop();
      ans=v;expr=f;justEvaled=true;renderHist();paint();
      resEl.textContent=f;resEl.style.color="";
    }catch(e){resEl.textContent=e.message||"Error";resEl.style.color="var(--danger)"}
  }
  function press(d){
    resEl.style.color="";
    if(d.k==="deg"){deg=!deg;renderKeys();preview();return}
    if(d.k==="inv"){inv=!inv;renderKeys();return}
    if(d.k==="clear"){expr="";justEvaled=false;paint();return}
    if(d.k==="back"){justEvaled=false;backspace();paint();return}
    if(d.k==="eq"){equals();return}
    if(d.k==="recip"){if(expr)expr="1/("+expr+")";else expr="1/(";justEvaled=false;paint();return}
    /* insert */
    const ins=d.v;
    if(justEvaled){
      if(/^[0-9.]$/.test(ins)||ins==="π"||ins==="e"||ins==="Ans"||(d.k==="fn"&&ins!=="^2"))expr=""; /* fresh entry after =; operators, ^, !, % and x² continue from the answer */
      justEvaled=false;
    }
    expr+=ins;paint();
  }
  keysEl.addEventListener("click",e=>{
    const b=e.target.closest("[data-key]");if(!b)return;
    press(keyDefs()[+b.dataset.key]);
  });
  window._calcPress=function(key){
    if(key==="Enter"||key==="="){press({k:"eq"});return true}
    if(key==="Backspace"){press({k:"back"});return true}
    if(key==="Escape"){press({k:"clear"});return true}
    if(/^[0-9.]$/.test(key)){press({k:"ins",v:key});return true}
    if("+-*/^%()!".indexOf(key)>=0){press({k:"ins",v:key});return true}
    if(key==="p"){press({k:"ins",v:"π"});return true}
    return false;
  };
  renderKeys();paint();
};
