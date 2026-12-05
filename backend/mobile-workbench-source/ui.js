"use strict";
(() => {
  const $=id=>document.getElementById(id);
  const data=JSON.parse($("sample").textContent);
  let groups=data.groups, label="Northwind Group · synthetic sample", generation=0;
  const money=new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:2});
  const num=new Intl.NumberFormat("en-US",{maximumFractionDigits:2});
  function element(tag, text, cls) {
    const el=document.createElement(tag);
    if(text!==undefined) el.textContent=text;
    if(cls) el.className=cls;
    return el;
  }
  function options(id, values, all) {
    const select=$(id); select.textContent="";
    if(all) select.add(new Option(all,""));
    for(const [v,t] of values) select.add(new Option(t,v));
  }
  function refreshFilters(){
    for(const [id,n,title] of [["period",0,"All months"],["category",1,"All categories"]]){
      const vals=Array.from(new Set(groups.map(g=>g[n]))).sort();
      options(id,vals.map(v=>[v,v]),title);
    }
    $("datasetTitle").textContent=$("active").textContent=label;
    overview(); signals(); model();
  }
  function ranking(id,pairs) {
    const box=$(id); box.textContent="";
    if(!pairs.length){box.textContent="No transactions match these filters.";return;}
    for(const [name,value] of pairs.slice(0,10)){
      const line=element("div",undefined,"line");
      line.append(element("span",name),element("strong",money.format(value/100)));
      const bar=element("div",undefined,"bar"), fill=element("i");
      fill.style.width=Math.max(0,Math.min(100,value/Math.max(1,pairs[0][1])*100))+"%";
      bar.append(fill); box.append(line,bar);
    }
  }
  function overview(){
    const t=Lens.summary(groups,$("period").value,$("category").value);
    const attrs=[["Total spend",money.format(t.spend/100)],["Modeled footprint",num.format(t.carbon/100000)+" t"],["Transactions",num.format(t.count)],["Vendors",num.format(t.vendors.length)]];
    const box=$("kpis"); box.textContent="";
    for(const [name,v] of attrs){const card=element("div",undefined,"card");card.append(element("span",name),element("strong",v));box.append(card);}
    ranking("mix",t.cats);ranking("vendors",t.vendors);
  }
  function signals(){
    const box=$("alerts");box.textContent="";
    $("severity").disabled=groups!==data.groups;
    if(groups!==data.groups){box.textContent="The imported ledger has no precomputed findings. Select the Northwind sample to explore its recorded signals.";return;}
    for(const a of data.alerts.filter(a=>!$("severity").value || a.severity===$("severity").value)){
      const item=element("details");item.append(element("summary",a.title),element("p",money.format(a.amount_at_stake)+" at stake"),element("small",a.severity.toUpperCase()+" · "+a.formula));box.append(item);
    }
  }
  let travel;
  function model(){
    const latest=groups.reduce((v,g)=>v>g[0]?v:g[0],"");
    const start=new Date(latest+"-01T00:00:00Z");start.setUTCMonth(start.getUTCMonth()-11);
    const first=start.toISOString().slice(0,7);
    travel=Lens.summary(groups.filter(g=>g[0]>=first && g[1].toLowerCase()==="travel"),"","");
    $("travelBase").textContent=first+" to "+latest+" · Travel spend "+money.format(travel.spend/100);
    travelOutput();electric();
  }
  function travelOutput(){
    const p=Number($("pct").value);
    $("pctText").textContent=p+"%";
    $("travelResult").textContent=money.format(travel.spend*p/10000)+" estimated savings · "+num.format(travel.carbon*p/10000000)+" t CO₂e avoided.";
  }
  function electric(){
    const r=data.regions.find(r=>r.egrid_code===$("region").value), field=$("kwh");
    $("electric").textContent=field.value!=="" && field.validity.valid ? num.format(Number(field.value)*Number(r.co2e_kg_per_kwh))+" kg CO₂e" : "Enter a valid electricity quantity.";
    $("factor").textContent="Factor: "+r.co2e_kg_per_kwh+" kg CO₂e/kWh · "+r.egrid_code;
  }
  for(const b of document.querySelectorAll("[data-page]")) b.onclick=()=>{
    for(const other of document.querySelectorAll("[data-page]")){
      $(other.dataset.page).hidden=other!==b;
      if(other===b) other.setAttribute("aria-current","page"); else other.removeAttribute("aria-current");
    }
    window.scrollTo(0,0);
  };
  $("reset").onclick=()=>{generation++; groups=data.groups;label="Northwind Group · synthetic sample";$("notice").textContent="Sample restored.";refreshFilters();};
  $("file").onchange=()=>{
    const file=$("file").files[0]; if(!file)return;
    const run=++generation; $("file").value="";
    if(file.size>12*1024*1024){$("notice").textContent="File exceeds 12 MiB.";return;}
    $("notice").textContent="Reading file…";
    const reader=new FileReader();
    reader.onerror=()=>{if(run===generation)$("notice").textContent="Could not read this file.";};
    reader.onload=()=>{if(run!==generation)return;try{
      const imported=Lens.importLedger(reader.result);groups=imported;label=file.name;refreshFilters();
      $("notice").textContent="Ledger opened. View its totals in Overview.";
    }catch(e){$("notice").textContent=e.message+" The previous ledger is still active.";}};
    reader.readAsText(file,"UTF-8");
  };
  $("period").onchange=$("category").onchange=overview;
  $("pct").oninput=travelOutput;$("region").onchange=$("kwh").oninput=electric;
  $("severity").onchange=signals;
  options("region",data.regions.map(r=>[r.egrid_code,r.egrid_code+" · "+r.region_name]));
  options("severity",Array.from(new Set(data.alerts.map(a=>a.severity))).map(v=>[v,v]),"All severities");
  refreshFilters();
})();
