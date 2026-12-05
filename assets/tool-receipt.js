"use strict";
/* Lazy tool module for Chirag's Toolbox — loaded on demand by openTool()
   via loadScript() only when this tool is opened. Shares the app globals
   (RENDER, helpers, library loaders) defined by index.html.
   No framework, no build step. */
/* ============ Receipt generator ============ */
function amountWords(n){
  const ones=["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine","Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
  const tens=["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];
  function two(x){return x<20?ones[x]:tens[Math.floor(x/10)]+(x%10?" "+ones[x%10]:"")}
  function three(x){return (x>=100?ones[Math.floor(x/100)]+" Hundred"+(x%100?" ":""):"")+(x%100?two(x%100):"")}
  n=Math.floor(Math.abs(n));if(n===0)return"Zero";
  let out="";const cr=Math.floor(n/1e7);n%=1e7;const lk=Math.floor(n/1e5);n%=1e5;const th=Math.floor(n/1e3);n%=1e3;
  if(cr)out+=three(cr)+" Crore ";if(lk)out+=two(lk)+" Lakh ";if(th)out+=two(th)+" Thousand ";if(n)out+=three(n);
  return out.trim();
}
RENDER["receipt"]=function(root){
  const today=new Date();const iso=today.toISOString().slice(0,10);
  root.innerHTML='<div class="panel">'
    +'<div class="row"><div><label class="f">Centre name</label><input type="text" data-centre value="Lalit Tuition Centre"></div>'
    +'<div><label class="f">Receipt no.</label><input type="text" data-no value="LTC-'+dateStamp()+'-01"></div></div>'
    +'<div class="row"><div><label class="f">Student name</label><input type="text" data-student placeholder="e.g. Himanshu"></div>'
    +'<div><label class="f">Class</label><input type="text" data-class placeholder="e.g. Class 12"></div></div>'
    +'<div class="row"><div><label class="f">Fee for (month / period)</label><input type="text" data-month placeholder="e.g. December 2026"></div>'
    +'<div><label class="f">Date</label><input type="date" data-date value="'+iso+'"></div></div>'
    +'<div class="row"><div><label class="f">Amount (₹)</label><input type="number" data-amt min="0" step="any" placeholder="0"></div>'
    +'<div><label class="f">Payment mode</label><select data-mode><option>Cash</option><option>UPI</option><option>Bank transfer</option><option>Cheque</option></select></div>'
    +'<div><label class="f">Received by</label><input type="text" data-by value="Chirag Jaiswal"></div></div>'
    +'<label class="f">Amount in words</label><input type="text" data-words placeholder="Auto-filled from the amount — you can edit it">'
    +'<label class="f">Note (optional)</label><input type="text" data-note placeholder="">'
    +outNameRow("Fee_Receipt","pdf")
    +'<div style="margin-top:14px"><button class="btn primary block" data-go>Create receipt PDF</button></div><div class="status" data-status></div></div>';
  const s=root.querySelector("[data-status]");
  root.querySelector("[data-amt]").addEventListener("input",e=>{const n=Number(e.target.value);root.querySelector("[data-words]").value=isFinite(n)&&n>0?("Rupees "+amountWords(n)+" Only"):""});
  root.querySelector("[data-go]").addEventListener("click",async()=>{
    const g=a=>root.querySelector("[data-"+a+"]").value.trim();
    if(!g("student")){statusBox(s,"err","Enter the student name.");return}
    const amt=Number(g("amt"));if(!isFinite(amt)||amt<=0){statusBox(s,"err","Enter a valid amount.");return}
    try{
      await libJsPDF();const {jsPDF}=window.jspdf;
      const doc=new jsPDF({unit:"mm",format:"a5",orientation:"landscape"});
      const W=doc.internal.pageSize.getWidth(),H=doc.internal.pageSize.getHeight();
      doc.setDrawColor(12,107,88);doc.setLineWidth(0.9);doc.rect(8,8,W-16,H-16);
      doc.setFont("times","bold");doc.setFontSize(19);doc.setTextColor(20,20,20);
      doc.text(g("centre")||"Tuition Centre",W/2,22,{align:"center"});
      doc.setFont("helvetica","normal");doc.setFontSize(9);doc.setTextColor(110);
      doc.text("FEE RECEIPT",W/2,29,{align:"center"});
      doc.setFontSize(10.5);doc.setTextColor(30);
      doc.text("Receipt No.: "+g("no"),14,42);doc.text("Date: "+g("date"),W-14,42,{align:"right"});
      doc.setDrawColor(200);doc.line(14,46,W-14,46);
      const rows=[["Received from",g("student")],["Class",g("class")||"—"],["Fee for",g("month")||"—"],["Payment mode",g("mode")],["Amount in words",g("words")||("Rupees "+amountWords(amt)+" Only")]];
      let y=55;doc.setFontSize(11);
      rows.forEach(r=>{doc.setFont("helvetica","bold");doc.text(r[0],14,y);doc.setFont("helvetica","normal");doc.text(doc.splitTextToSize(r[1],W-70),52,y);y+=8});
      if(g("note")){doc.setFontSize(9.5);doc.setTextColor(110);doc.text(doc.splitTextToSize("Note: "+g("note"),W-28),14,y+2);doc.setTextColor(30)}
      doc.setFillColor(226,240,235);doc.rect(14,H-34,62,14,"F");
      doc.setFont("helvetica","bold");doc.setFontSize(14);doc.text("Rs. "+amt.toLocaleString("en-IN"),20,H-24.5);
      doc.setFontSize(10.5);doc.text("Received by: "+(g("by")||""),W-14,H-26,{align:"right"});
      doc.setFont("helvetica","normal");doc.setFontSize(8.5);doc.setTextColor(120);doc.text("This is a computer-generated receipt.",W-14,H-20,{align:"right"});
      const blob=doc.output("blob");download(blob,outName(root,"pdf"));
      statusBox(s,"ok","Receipt PDF ready.");
    }catch(e){statusBox(s,"err","Could not create the receipt: "+esc(e.message||e))}
  });
};

