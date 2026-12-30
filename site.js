"use strict";
const $=id=>document.getElementById(id);
const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const real=value=>value==null?"—":money.format(value);
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date());
const showDate=iso=>iso.slice(0,10).split("-").reverse().join("/");
const decode=value=>Uint8Array.from(atob(value.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0));
const access=location.hash.slice(1).match(/^([a-f0-9]{24})\.([\w-]{43})$/);
let items=[],done=new Set(),posted=false,busy=false;
const storageKey=access && "garimpo.postados."+access[1];

function element(tag,text){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  return node;
}
function statusText(text,error=false){
  $("status").textContent=text;
  $("status").className=error?"error":"";
}
function readMarks(){
  try{done=new Set(JSON.parse(localStorage.getItem(storageKey)||"[]"));}
  catch{statusText("O navegador bloqueou as marcações. Libere os dados deste site.",true);}
}
function move(item){
  readMarks();
  if(posted)done.delete(item.id);else done.add(item.id);
  try{localStorage.setItem(storageKey,JSON.stringify([...done]));}
  catch{readMarks();statusText("Não foi possível salvar. Confira o espaço e os dados do navegador.",true);return;}
  render();
  statusText(posted?"Produto devolvido aos pendentes.":"Produto movido para Vídeos postados.");
}
// Catálogos antigos podem chegar sem categoria até a próxima sincronização.
function categoryFor(p){
  const saved=(p.category||"").trim();
  if(saved && (p.categoryManual || !/^(outros|sem categoria)$/i.test(saved)))return saved;
  const title=p.name.normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase()
    .replace(/(\d)(?=[a-z])/g,"$1 ").replace(/[^a-z0-9]+/g," ").trim();
  if(/\bpanelas? (?:(?!sem )\w+ ){0,4}pressao\b/.test(title))return "Panela de pressão";
  if(/\bclimatizador(?:es)?\b/.test(title))return "Climatizador";
  if(/\bfrigideiras?\b/.test(title))return "Frigideira";
  if(/\b(panelas?|cacarolas?)\b/.test(title))return "Panela";
  return "Outros";
}
function card(p){
  const node=element("article");
  if(posted)node.className="done";
  node.append(element("small",(posted?"Vídeo postado · ":"")+showDate(p.savedAt)+" às "+p.savedAt.slice(11,16)),element("h2",p.name));
  const tag=element("span",p.category);
  tag.className="categoryTag";
  node.append(tag);
  const metrics=element("dl");
  const aff=p.affiliates??(p.affiliatesLower==null?"—":p.affiliatesLower+"+");
  for(const [key,value] of [["Preço",real(p.priceMin)],["Comissão",real(p.commission)],["Vendas",p.sales??"—"],["Afiliados",aff]]){
    const group=element("div");
    if(key==="Comissão")group.className="earned";
    group.append(element("dt",key),element("dd",value));
    metrics.append(group);
  }
  const actions=element("div");
  actions.className="actions";
  const open=element("a","Ver oferta ↗"),copy=element("button","Copiar link");
  open.href=p.url;open.rel="noopener noreferrer";open.target="_blank";
  copy.onclick=async()=>{
    try{await navigator.clipboard.writeText(p.url);copy.textContent="Copiado!";}
    catch{window.prompt("Copie o link da oferta",p.url);}
  };
  const mark=element("button",posted?"Voltar para pendentes":"Vídeo postado");
  mark.onclick=()=>move(p);
  actions.append(open,copy,mark);
  node.append(metrics,actions);
  return node;
}
function render(){
  const day=$("date").value==="today"?today():$("date").value;
  const query=$("search").value.toLowerCase().trim();
  const category=$("category").value;
  const visible=items.filter(p=>(!category||p.category===category)&&(day==="all"||p.savedAt.startsWith(day))&&p.name.toLowerCase().includes(query));
  const rows=visible.filter(p=>done.has(p.id)===posted);
  for(const key of ["posted","pending"]){
    const active=(key==="posted")===posted;
    $(key).setAttribute("aria-pressed",String(active));
    $(key).querySelector("span").textContent=active?rows.length:visible.length-rows.length;
  }
  $("cards").replaceChildren(...rows.map(card));
  $("empty").hidden=!!rows.length;
  $("empty").textContent=query?"Nenhum resultado para a busca.":posted?"Nenhum vídeo postado neste período.":"Nenhum produto pendente neste período.";
}
async function refresh(){
  if(!access||busy)return;
  busy=true;
  $("locked").hidden=true;
  $("refresh").hidden=false;
  $("refresh").disabled=true;
  if($("catalog").hidden)statusText("Buscando as ofertas…");
  try{
    const url="https://raw.githubusercontent.com/CristianoB86/garimposhopee-mobile/dados/"+access[1]+".json?t="+Math.floor(Date.now()/60000);
    const response=await fetch(url,{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(20000)});
    if(!response.ok){
      statusText(response.status===404?"Aguardando a primeira publicação. Confira o painel no PC e toque em Atualizar.":"O site não conseguiu buscar a lista. Tente atualizar.",true);
      return;
    }
    const payload=await response.json();
    const secret=await crypto.subtle.importKey("raw",decode(access[2]),"AES-GCM",false,["decrypt"]);
    const data=await crypto.subtle.decrypt({name:"AES-GCM",iv:decode(payload.iv)},secret,decode(payload.data));
    const catalog=JSON.parse(new TextDecoder().decode(data));
    items=catalog.items.filter(p=>/^https:\/\/(?:[a-z0-9-]+\.)*shopee\.com\.br\//i.test(p.url));
    for(const p of items)p.category=categoryFor(p);
    const filter=$("category"),previous=filter.value;
    const names=[...new Set(items.map(p=>p.category))].sort((a,b)=>a.localeCompare(b,"pt-BR"));
    filter.replaceChildren(new Option("Todas as categorias",""),...names.map(name=>new Option(name,name)));
    if(names.includes(previous))filter.value=previous;
    const date=$("date"),current=date.value;
    date.options.length=2;
    for(const day of new Set(items.map(p=>p.savedAt.slice(0,10)))){
      if(day!==today())date.add(new Option(showDate(day),day));
    }
    date.value=current;
    if(!date.value)date.value="today";
    statusText("Atualizado em "+showDate(catalog.at)+" às "+catalog.at.slice(11,16));
    readMarks();
    $("catalog").hidden=false;
    render();
  }catch(e){
    statusText(e.name==="OperationError"?"Link inválido. Leia novamente o QR Code do painel.":"Falha ao atualizar. Confira a conexão e tente novamente.",true);
  }finally{busy=false;$("refresh").disabled=false;}
}
$("search").oninput=$("date").onchange=$("category").onchange=render;
$("posted").onclick=()=>{posted=true;render();};
$("pending").onclick=()=>{posted=false;render();};
$("refresh").onclick=refresh;
if(access){
  window.addEventListener("storage",()=>{readMarks();render();});
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
  setInterval(()=>{if(!document.hidden)refresh();},60000);
  refresh();
}
window.addEventListener("hashchange",()=>location.reload());
