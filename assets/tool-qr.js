"use strict";
/* Lazy tool module for Chirag's Toolbox — loaded on demand by openTool()
   via loadScript() only when this tool is opened. Shares the app globals
   (RENDER, helpers, library loaders) defined by index.html.
   No framework, no build step. */
/* ============ QR generator ============ */
RENDER["qr"]=function(root){
  root.innerHTML='<div class="panel"><label class="f">Type</label><select data-kind><option value="text">Link / text</option><option value="vcard">Contact card</option><option value="upi">UPI payment</option></select>'
    +'<div data-textwrap><label class="f">Text or link</label><textarea data-text rows="3" placeholder="https://… or any text"></textarea></div>'
    +'<div data-vcard class="hidden"><div class="row"><div><label class="f">Name</label><input type="text" data-vname></div><div><label class="f">Phone</label><input type="text" data-vphone></div></div><label class="f">Email</label><input type="text" data-vemail></div>'
    +'<div data-upi class="hidden"><div class="row"><div><label class="f">UPI ID</label><input type="text" data-upiid placeholder="name@upi"></div><div><label class="f">Payee name</label><input type="text" data-upiname></div><div><label class="f">Amount ₹ (optional)</label><input type="number" data-upiamt min="0"></div></div></div>'
    +'<div class="row"><div><label class="f">Size</label><select data-size><option value="256">256 px</option><option value="512" selected>512 px</option><option value="1024">1024 px</option></select></div>'
    +'<div><label class="f">Error correction</label><select data-ecc><option value="M" selected>Medium</option><option value="L">Low</option><option value="Q">Quartile</option><option value="H">High</option></select></div></div>'
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Generate QR code</button></div>'
    +'<div data-out style="text-align:center;margin-top:16px"></div><div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");
  root.querySelector("[data-kind]").addEventListener("change",e=>{const k=e.target.value;
    root.querySelector("[data-textwrap]").classList.toggle("hidden",k!=="text");
    root.querySelector("[data-vcard]").classList.toggle("hidden",k!=="vcard");
    root.querySelector("[data-upi]").classList.toggle("hidden",k!=="upi")});
  function payload(){
    const k=root.querySelector("[data-kind]").value;const g=a=>root.querySelector("[data-"+a+"]").value.trim();
    if(k==="text")return g("text");
    if(k==="vcard"){if(!g("vname")&&!g("vphone"))return"";return"BEGIN:VCARD\r\nVERSION:3.0\r\nFN:"+g("vname")+"\r\nTEL:"+g("vphone")+(g("vemail")?"\r\nEMAIL:"+g("vemail"):"")+"\r\nEND:VCARD"}
    if(!g("upiid"))return"";let u="upi://pay?pa="+encodeURIComponent(g("upiid"))+"&pn="+encodeURIComponent(g("upiname")||"Payee")+"&cu=INR";if(g("upiamt"))u+="&am="+encodeURIComponent(g("upiamt"));return u;
  }
  root.querySelector("[data-go]").addEventListener("click",async()=>{
    const data=payload();if(!data){statusBox(s,"err","Enter something to encode first.");return}
    try{
      await libQR();
      const qr=qrcode(0,root.querySelector("[data-ecc]").value);qr.addData(data);qr.make();
      const n=qr.getModuleCount(),size=Number(root.querySelector("[data-size]").value),cell=size/n,pad=cell*2;
      const cv=document.createElement("canvas");cv.width=cv.height=Math.round(size+pad*2);const cx=cv.getContext("2d");
      cx.fillStyle="#fff";cx.fillRect(0,0,cv.width,cv.height);cx.fillStyle="#000";
      for(let r=0;r<n;r++)for(let c=0;c<n;c++)if(qr.isDark(r,c))cx.fillRect(pad+c*cell,pad+r*cell,Math.ceil(cell),Math.ceil(cell));
      const out=root.querySelector("[data-out]");
      const url=cv.toDataURL("image/png");
      out.innerHTML='<img src="'+url+'" alt="Generated QR code" style="width:min(280px,80%);border:1px solid var(--line);border-radius:12px;background:#fff">'
        +'<div class="row" style="margin-top:12px"><a class="btn primary" href="'+url+'" download="'+smartName("QR_Code","png")+'">Download PNG</a><button class="btn" data-svg>Download SVG</button></div>';
      out.querySelector("[data-svg]").addEventListener("click",()=>{
        const svg=qr.createSvgTag({cellSize:8,margin:16,scalable:true});
        download(new Blob([svg],{type:"image/svg+xml"}),smartName("QR_Code","svg"));
      });
      statusBox(s,"ok","QR code ready — scan it with a phone to test before printing.");
    }catch(e){statusBox(s,"err","QR generation failed (the content may be too long): "+esc(e.message||e))}
  });
};

