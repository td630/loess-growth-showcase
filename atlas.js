"use strict";

const $=id=>document.getElementById(id);
const meta=window.atlasMeta, years=meta.years, displayGrid=meta.displayGrid, NA=-32768;
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const valid=v=>v!==NA && v!=null && Number.isFinite(v);
const decoded=(v,scale=1)=>valid(v)?v/scale:null;
const fmt=(v,digits=1)=>valid(v)?Number(v).toLocaleString("zh-CN",{maximumFractionDigits:digits}):"—";
const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
const indexAt=(g,lon,lat)=>{
  const col=Math.floor((lon-g.x)/g.dx),row=Math.floor((g.y-lat)/g.dy);
  return Number.isFinite(row+col) && col>=0 && row>=0 && col<g.w && row<g.h?row*g.w+col:-1;
};
const monthDay=(year,day)=>{
  if(!valid(day)||day<1)return "—";
  const date=new Date(Date.UTC(year,0,Math.round(day)));
  return `${date.getUTCMonth()+1} 月 ${date.getUTCDate()} 日`;
};
const dayOfMonth=(year,month)=>(Date.UTC(year,month,1)-Date.UTC(year,0,1))/864e5+1;
const palettes={
  gsl:["#F9DAD0","#424681"],sos:["#ECF0D2","#266C79"],eos:["#F8E4BB","#93385C"],
  rain:["#F0F9F6","#ADDDDB","#4E9EB8","#174E77"],heat:["#FFF5DE","#FFC486","#DD784D","#903021"],
  crop:["#EEF0DE","#AEC692","#6A9A67","#275543"],
};
const phases=["季前","苗期","营养生长","开花结实","灌浆成熟","季后"];
const phaseColors=["#aaaa92","#98cfad","#62a26e","#d6ba56","#cd8641","#a3775c"];
const metrics={
  elevation:{name:"海拔",short:"高程",unit:"m",scale:1,range:[300,4700],ticks:["≤300","1,500","3,000","≥4,700"],colors:["#dbe7bf","#a9bd88","#d0ab72","#986d53","#625148"]},
  relief:{name:"邻域地形高差",short:"起伏",unit:"m",scale:1,range:[0,600],ticks:["0","200","400","≥600"],colors:["#f6efe4","#dfc696","#c49260","#964635","#693541"]},
  slope:{name:"地形坡度",short:"坡度",unit:"°",scale:10,range:[0,18],ticks:["0","6","12","≥18"],colors:["#f5efd9","#dec892","#c89662","#ac5c42","#74423e"]},
  aspect:{name:"下坡方向",short:"坡向",unit:"正北起顺时针",scale:10,range:[0,360],ticks:["北","东","南","西","北"],colors:["#6264a5","#529ca3","#e7b457","#c26962","#6264a5"]},
  gsl:{name:"生长季长度",short:"长度",unit:"天",index:0,scale:1,range:[80,200],ticks:["≤80","120","160","≥200"],colors:palettes.gsl},
  sos:{name:"生长季开始",short:"始期",unit:"年内日序",index:1,scale:1,range:[105,165],ticks:["≤105","125","145","≥165"],colors:palettes.sos},
  eos:{name:"生长季结束",short:"终期",unit:"年内日序",index:2,scale:1,range:[225,300],ticks:["≤225","250","275","≥300"],colors:palettes.eos},
  rain:{name:"季内累计降水",short:"季内累计",unit:"mm",index:3,scale:10,range:[0,900],ticks:["0","300","600","≥900"],colors:palettes.rain},
  temp:{name:"季内平均气温",short:"季内气温",unit:"°C",index:4,scale:100,range:[10,24],ticks:["≤10","15","20","≥24"],colors:palettes.heat},
  dayRain:{name:"逐日降水",short:"逐日降水",unit:"mm",scale:10,range:[0,40],ticks:["0","10","25","≥40"],colors:palettes.rain},
  dayTemp:{name:"逐日平均气温",short:"逐日气温",unit:"°C",scale:100,range:[-20,34],ticks:["≤−20","0","15","≥34"],colors:palettes.heat},
  solar:{name:"地表短波辐射",short:"地表辐射",unit:"MJ/m²/日",scale:100,range:[0,32],ticks:["0","10","20","≥32"],colors:["#FFF9E7","#F8D786","#E68D43","#A3472B"]},
  area:{name:"年度收获面积密度",unit:"ha/km²",scale:10,range:[0,60],ticks:["0","20","40","≥60"],colors:palettes.crop},
  phase:{name:"作物发育推演",unit:"颜色表示阶段",range:[0,5],colors:phaseColors},
};
const terrainKeys=["elevation","slope","aspect","relief"];
const seasonalKeys=["gsl","sos","eos","rain","temp"];
const chapterMetrics={terrain:["elevation","relief","slope","aspect"],season:["gsl","sos","eos"],rain:["dayRain","rain"],heat:["dayTemp","temp","solar"]};
const scaleNames={auto:"自动",terrain:"地形底图",province:"省级",city:"市级",county:"县域",region:"全域"};
const cropCodes=new Map(meta.crops);
const state={year:2010,day:201,chapter:"terrain",metric:"elevation",scale:"province",autoScale:false,crop:"whea",
  cropView:"area",trendMetric:"gsl",selected:"plateau",active:null,hover:null,timer:null,
  hour:13,particles:true};
const registry=window.atlasAssets=new Map(),loaded=new Map(),pendingYears=new Map();
const chapterDays=new Map(), chapterLayers={terrain:"elevation",season:"gsl",rain:"dayRain",heat:"dayTemp"};
let regions,regionById,county,provinces,byLevel,countyRaster,plantDrawing;
let sequence=0,sceneSections;


async function unpack(encoded, Typed) {
  const bytes = Uint8Array.fromBase64?Uint8Array.fromBase64(encoded):Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const buffer = await new Response(stream).arrayBuffer();
  return Typed ? new Typed(buffer) : JSON.parse(new TextDecoder().decode(buffer));
}
async function readYear(year) {
  if (loaded.has(year)) return loaded.get(year);
  if (!pendingYears.has(year)) {
    pendingYears.set(year, loadYearAsset(year).finally(()=>pendingYears.delete(year)));
  }
  return pendingYears.get(year);
}
async function loadYearAsset(year) {
  const script=document.createElement("script");
  await new Promise((resolve,reject)=>{
    script.onload=resolve;
    script.onerror=()=>reject(new Error(`缺少 ${year} 年的地区汇总`));
    script.src=`data/a${year}.js`;
    document.head.append(script);
  });
  script.remove();
  const source=registry.get(year);
  registry.delete(year);
  const [daily,solar,cropAreas]=await Promise.all([
    unpack(source.regionalDaily,Int16Array),unpack(source.regionalSolar,Int16Array),
    unpack(source.cropAreas,Int32Array),
  ]);
  const days=source.days, stride=days+1, n=regions.length;
  const heatSum=new Float32Array(stride*n);
  for(let region=0;region<n;region++){
    const offset=region*stride;
    for(let day=0;day<days;day++){
      const value=decoded(daily[region*days+day],100);
      heatSum[offset+day+1]=heatSum[offset+day]+(value==null?0:Math.max(0,value-10));
    }
  }
  const data={year,days,stats:source.stats,daily,solar,cropAreas,heatSum};
  loaded.set(year,data);
  if(loaded.size>3)loaded.delete(loaded.keys().next().value);
  return data;
}
async function setYear(year) {
  if (year === state.active?.year && state.year === year) return;
  const turn = ++sequence;
  state.year = year;
  $("year").value = year;
  $("status").hidden = false;
  $("status").textContent = `正在读取 ${year} 年数据…`;
  try {
    const data = await readYear(year);
    if(turn !== sequence) return;
    state.active = data;
    state.day = clamp(state.day,1,data.days);
    $("day").max = data.days;
    $("status").hidden = true;
    if(state.chapter==="rain" && !chapterDays.has("rain")) state.day=rainExampleDay();
    update(false);
  } catch(error) {
    if(turn !== sequence) return;
    $("status").textContent = `${error.message}。请检查数据目录后重新选择年份。`;
    console.error(error);
  }
}


function regionalDay(regionIndex,day) {
  const {daily,days} = state.active;
  const offset = regionIndex*days+day-1;
  return [decoded(daily[offset],100),decoded(daily[regions.length*days+offset],10)];
}
function phaseAt(index,day) {
  const {stats,days,heatSum}=state.active;
  const [,sos,eos]=stats[index];
  if(!valid(sos)||!valid(eos))return null;
  const start=clamp(Math.round(sos),1,days),end=clamp(Math.round(eos),1,days);
  if(start>end)return null;
  const row=index*(days+1), offset=heatSum[row+start-1];
  const total=heatSum[row+end]-offset;
  if(total<=0)return null;
  const sum=clamp(heatSum[row+clamp(day,start-1,end)]-offset,0,total);
  const p=sum/total;
  const stage=day<start?0:day>end?5:p<.18?1:p<.48?2:p<.75?3:4;
  return {stage,p,sum,total,start,end};
}
let cachedSchedule;
function phaseSchedule(index) {
  const key = state.active.year+"/"+index;
  if(cachedSchedule?.key===key) return cachedSchedule.days;
  const days = new Array(phases.length).fill(null);
  const window = phaseAt(index,1);
  if(window) {
    for(let day=1;day<=state.active.days;day++) {
      const stage=phaseAt(index,day).stage;
      if(days[stage]===null) days[stage]=day;
    }
  }
  cachedSchedule={key,days};
  return days;
}
function cropAreas(){
  const i=meta.crops.findIndex(([code])=>code===state.crop),n=regions.length;
  return state.active.cropAreas.subarray(i*n,(i+1)*n);
}
function chosenCropIndex(){
  return selectedRegion().index;
}
function orientation(v){
  if(!valid(v))return "—";
  return ["北","东北","东","东南","南","西南","西","西北"][Math.round(v/45)%8]+" "+fmt(v,1)+"°";
}
function selectedRegion(){
  return regionById.get(state.selected) || regions[0];
}
function currentValues(){
  return state.active.stats[selectedRegion().index];
}
function currentDay(d){
  return regionalDay(selectedRegion().index,d);
}
function regionalValue(region,key=state.metric){
  if(terrainKeys.includes(key))return terrain.stats[region.index]?.[terrainKeys.indexOf(key)];
  if(key==="dayRain"||key==="dayTemp")return regionalDay(region.index,state.day)[key==="dayRain"?1:0];
  if(key==="solar")return decoded(state.active.solar[region.index*state.active.days+state.day-1],100);
  if(key==="area"||key==="phase"){
    const area=cropAreas()[region.index];
    if(area<0)return null;
    if(key==="area")return region.areaKm2>0 ? area/region.areaKm2 : null;
    return area>0 ? phaseAt(region.index,state.day)?.stage : null;
  }
  return state.active.stats[region.index][metrics[key].index];
}
function sunValue(){
  return regionalValue(selectedRegion(),"solar");
}
function renderLegend(){
  const key=currentLayer(),m=metrics[key];
  const base=`<div class="legend-label"><span>${m.name}</span><small>${m.unit}</small></div>`;
  $("legend").innerHTML=key==="phase"?base+`<div class="legend-classes">${phases.map((text,i)=>
    `<span><i style="background:${phaseColors[i]}"></i>${text}</span>`).join("")}</div>`:
    base+`<div class="legend-gradient" style="background:linear-gradient(90deg,${m.colors.join(",")})"></div>
      <div class="legend-ticks">${m.ticks.map(t=>`<span>${t}</span>`).join("")}</div>`;
  $("map-resolution").textContent=state.scale==="terrain"?
    (key==="elevation"?"0.025° 高程底图":"县域 · 区内面积加权"):
    `${scaleNames[state.scale]} · 区内面积加权`;
}
function numberWithUnit(id,value,unit){
  const strong=$(id), number=document.createTextNode(fmt(value));
  if(!unit || !valid(value)) {strong.replaceChildren(number);return;}
  const suffix=document.createElement("small");suffix.textContent=unit;
  strong.replaceChildren(number,suffix);
}
let plantStamp;
function cropInspector() {
  const a=state.active,code=state.crop,id=chosenCropIndex();
  const area=cropAreas()[id];
  const local=area>0 && modeledCrops.has(code)?phaseAt(id,state.day):null;
  const example=plantExample(code,a.year,state.day,local,local?phaseSchedule(id):null);
  $("plant-type").textContent=example.name;
  $("plant-stage").textContent=example.stage;
  $("plant-note").textContent=example.note;
  const steps=$("plant-steps");
  const signature=example.entries.map(e=>`${e.stage}:${e.day}`).join("|");
  if(signature!==plantStamp) {
    plantStamp=signature;
    steps.replaceChildren(...example.entries.map(({stage,day})=>{
      const b=document.createElement("button");b.type="button";
      b.textContent=stage;b.dataset.plantDay=day??"";b.disabled=!day;
      if(day) b.title=monthDay(a.year,day);
      return b;
    }));
  }
  [...steps.children].forEach((b,i)=>b.setAttribute("aria-current",String(i===example.hot)));
  const values=$("crop-values");
  values.className="crop-amount";
  values.textContent=area<0?"该地区年度收获面积缺测":
    `年度收获面积 ${fmt(area,0)} ha${local?` · 积温进度 ${fmt(local.p*100,0)}%`:""}`;
  plantDrawing.draw(example);
}
function renderInspector(){
  const place=selectedRegion(),a=state.active;
  const titles=[];
  if(place.parent && place.parent!=="plateau")titles.push(regionById.get(place.parent).name);
  titles.push(scaleNames[place.level]);
  if(state.chapter!=="terrain")titles.push(`${a.year} 年`);
  $("place-title").textContent=place.name;
  $("place-meta").textContent=titles.join(" · ");
  $("series-location").textContent=`${place.name} · ${scaleNames[place.level]}`;
  $("detail-kind").textContent=state.chapter==="terrain"?"DEM 地形":state.chapter==="crop"?"作物观察":state.chapter==="rain"?"降水详情":state.chapter==="heat"?"水热与光照":"区域详情";
  $("clear").disabled=state.selected==="plateau";
  for(const key of ["terrain","season","rain","heat","crop"]) $(key+"-detail").hidden=key!==state.chapter;
  $("drill").hidden=!["province","city"].includes(place.level);
  if(!$("drill").hidden)$("drill").textContent=place.level==="province"?"下钻到市级":"下钻到县域";
  if(state.chapter==="crop"){cropInspector();return;}
  plantDrawing.stop();
  if(state.chapter==="terrain"){
    const [elevation,slope,aspect,relief,low,high]=terrain.stats[place.index]||[];
    $("elevation-value").textContent=fmt(elevation,0);
    numberWithUnit("slope-value",slope,"°");
    $("aspect-value").textContent=valid(aspect)?orientation(aspect):valid(slope)?"无主导方向":"—";
    numberWithUnit("relief-value",relief,"m");
    $("terrain-range").textContent=valid(low)&&valid(high)?fmt(low,0)+"–"+fmt(high,0)+" m":"—";
    $("terrain-detail-note").textContent="按地形格与所选行政区的交叠面积汇总。";
    return;
  }
  const [length,sos,eos,rain,temp]=currentValues();
  if(state.chapter==="season") {
    $("stat-gsl").textContent=fmt(length);
    $("stat-sos").textContent=monthDay(a.year,sos);
    $("stat-eos").textContent=monthDay(a.year,eos);
    numberWithUnit("stat-rain",rain,"mm");
    numberWithUnit("stat-temp",temp,"°C");
    $("season-band").innerHTML=valid(sos)&&valid(eos)?
      `<i style="left:${(sos-1)/a.days*100}%;width:${(eos-sos+1)/a.days*100}%"></i>`:"";
  } else if(state.chapter==="rain"){
    const daily=currentDay(state.day)[1],byDay=state.metric==="dayRain";
    $("rain-primary-label").textContent=byDay?"当日降水":"季内累计降水";
    $("rain-primary").textContent=fmt(byDay?daily:rain);
    $("rain-secondary-label").textContent=byDay?"季内累计降水":"当日降水";
    numberWithUnit("rain-secondary",byDay?rain:daily,"mm");
    $("rain-date").textContent=monthDay(a.year,state.day);
  } else {
    const daily=currentDay(state.day)[0],sun=sunValue(),isRadiation=state.metric==="solar";
    $("heat-primary-label").textContent=isRadiation?"当日地表短波辐射":state.metric==="temp"?"季内平均气温":"当日平均气温";
    $("heat-unit").textContent=isRadiation?"MJ/m²/日":"°C";
    $("heat-primary").textContent=fmt(isRadiation?sun:state.metric==="temp"?temp:daily);
    $("solar-value").textContent=fmt(sun);
    $("heat-season").textContent=fmt(temp);
    const hour=Math.floor(state.hour), mins=Math.round((state.hour-hour)*60);
    $("sun-hour-value").textContent=`${String(hour).padStart(2,"0")}:${String(mins).padStart(2,"0")}`;
  }
}
function renderTime() {
  const [temp,rain]=currentDay(state.day);
  $("day").value=state.day;
  const date=monthDay(state.year,state.day);
  $("day").setAttribute("aria-valuetext",`${state.year} 年 ${date}`);
  $("date-label").textContent=date;
  $("day-temp").textContent=fmt(temp);
  $("day-rain").textContent=fmt(rain);
  const month=new Date(Date.UTC(state.year,0,state.day)).getUTCMonth();
  [...$("months").children].forEach((btn,i)=>btn.setAttribute("aria-current",String(i===month)));
  $("chart-readout").textContent=`${date} · 平均气温 ${valid(temp)?fmt(temp)+" °C":"缺测"} · 降水 ${valid(rain)?fmt(rain)+" mm":"缺测"}`;
}
function canvasMetrics(canvas) {
  const bw=canvas.clientWidth,bh=canvas.clientHeight,d=Math.min(2,devicePixelRatio||1);
  if(!bw || !bh) return null;
  if(canvas.width!==Math.round(bw*d) || canvas.height!==Math.round(bh*d)){
    canvas.width=Math.round(bw*d);canvas.height=Math.round(bh*d);
  }
  const c=canvas.getContext("2d");
  c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,bw,bh);
  c.lineWidth=1;c.font='12px "Microsoft YaHei", sans-serif';c.textBaseline="middle";
  return {c,w:bw,h:bh};
}
let dailyCache;
function fullDaily() {
  const a=state.active;
  const key=`${a.year}/${state.selected}/`;
  if(dailyCache?.key===key) return dailyCache.values;
  const values=Array.from({length:a.days},(_,i)=>currentDay(i+1));
  dailyCache={key,values};
  return values;
}
const dailyPadding = {left:40,right:16,top:15,bottom:27};
function drawDaily() {
  if(!$("profiles").open || $("profiles").hidden)return;
  const m=canvasMetrics($("daily-chart"));
  if(!m) return;
  const {c,w,h}=m,{left,right,top,bottom}=dailyPadding;
  const a=state.active, series=fullDaily();
  let [,sos,eos]=currentValues();
  const cropIndex=chosenCropIndex();
  const cropPhase=state.chapter==="crop" && state.cropView==="phase" && cropIndex>=0 && cropAreas()[cropIndex]>0 ? phaseAt(cropIndex,state.day) : null;
  if(cropPhase) ({start:sos,end:eos}=cropPhase);
  const plotW=w-left-right, split=h*.6, low=h-bottom, zero=split-11;
  const temperatures=series.map(d=>d[0]).filter(valid);
  const rains=series.map(d=>d[1]).filter(valid);
  const min=Math.min(-10,Math.floor(Math.min(...temperatures)/10)*10);
  const max=Math.max(20,Math.ceil(Math.max(...temperatures)/10)*10);
  const maxRain=Math.max(15,Math.ceil(Math.max(...rains)/15)*15);
  const x=d=>left+(d-1)/(a.days-1)*plotW;
  const yt=t=>zero-(t-min)/(max-min)*(zero-top);
  const yr=r=>low-r/maxRain*(low-split);
  if(valid(sos)&&valid(eos)){
    c.fillStyle="#e7ead866";c.fillRect(x(sos),top,Math.max(1,x(eos)-x(sos)),low-top);
  }
  if(cropPhase) {
    const dates=phaseSchedule(cropIndex);
    for(let i=1;i<=4;i++){
      if(!dates[i]) continue;
      const end=dates.slice(i+1).find(d=>d!==null) || cropPhase.end+1;
      c.fillStyle=phaseColors[i];
      c.fillRect(x(dates[i]),top,Math.max(1,x(end)-x(dates[i])),4);
    }
  }
  c.strokeStyle="#d6ddd5";c.fillStyle="#5e7268";
  for(const temp of [max,0,min]){
    const y=yt(temp);
    c.beginPath();c.moveTo(left,y);c.lineTo(w-right,y);c.stroke();
    c.fillText(`${temp}°`,2,y);
  }
  c.strokeStyle="#d2dad3";
  c.beginPath();c.moveTo(left,low);c.lineTo(w-right,low);c.stroke();
  c.fillText(`${maxRain}`,4,split);c.fillText("0",15,low);
  c.fillStyle="#4e9eb8bd";
  for(let i=0;i<series.length;i++){
    const rain=series[i][1];
    if(valid(rain) && rain>0) c.fillRect(x(i+1)-.7,yr(rain),Math.max(1,plotW/a.days*.86),low-yr(rain));
  }
  c.strokeStyle="#b65d38";c.lineWidth=1.4;c.beginPath();
  let connect=false;
  for(let i=0;i<series.length;i++){
    const temp=series[i][0];
    if(!valid(temp)){connect=false;continue;}
    c[connect?"lineTo":"moveTo"](x(i+1),yt(temp));connect=true;
  }
  c.stroke();
  c.fillStyle="#596f64";
  for(let month=0;month<12;month+=(w<440?3:2)) c.fillText(`${month+1} 月`,x(dayOfMonth(state.year,month)),h-12);
  const today=x(state.day);
  c.strokeStyle="#5c7067";c.setLineDash([4,3]);c.lineWidth=1;
  c.beginPath();c.moveTo(today,top);c.lineTo(today,low);c.stroke();c.setLineDash([]);
  const [temp,rain]=series[state.day-1];
  for(const [value,py,color] of [[temp,yt,"#923d22"],[rain,yr,"#226784"]]){
    if(!valid(value)) continue;
    c.fillStyle=color;c.beginPath();c.arc(today,py(value),3.1,0,2*Math.PI);c.fill();
  }
}
const trendPad={left:39,right:18,top:16,bottom:30};
let trendHovered=null;
function drawTrend() {
  if(!$("profiles").open || $("profiles").hidden)return;
  const m=canvasMetrics($("trend"));
  if(!m || !window.atlasHistory) return;
  const {c,w,h}=m,{left,right,top,bottom}=trendPad;
  const id=selectedRegion().index, metric=metrics[state.trendMetric];
  const values=years.map(year=>window.atlasHistory[year]?.[id]?.[metric.index]);
  $("trend-readout").textContent="按所选行政区汇总";
  const validValues=values.filter(valid);
  if(!validValues.length) return;
  const min=Math.min(...validValues),max=Math.max(...validValues);
  const low=min-(max-min||5)*.14, high=max+(max-min||5)*.14;
  const bh=h-top-bottom;
  const x=i=>left+i/(years.length-1)*(w-left-right);
  const y=v=>top+(high-v)/(high-low)*bh;
  c.strokeStyle="#d5dbd2";c.fillStyle="#596f64";
  for(const row of [0,.5,1]){
    const line=top+row*bh;
    c.beginPath();c.moveTo(left,line);c.lineTo(w-right,line);c.stroke();
    c.fillText(fmt(high-row*(high-low),metric.index===4?1:0),2,line);
  }
  [0,5,10,15,20].filter(i=>w>360 || i%10===0).forEach(i=>c.fillText(String(years[i]),x(i)-16,h-13));
  c.lineWidth=1.6;c.strokeStyle="#545682";c.beginPath();
  let connect=false;
  values.forEach((v,i)=>{
    if(!valid(v)){connect=false;return;}
    c[connect?"lineTo":"moveTo"](x(i),y(v));connect=true;
  });
  c.stroke();
  const current=years.indexOf(state.year);
  const inspect=trendHovered==null ? current : trendHovered;
  values.forEach((v,i)=>{
    if(!valid(v))return;
    c.fillStyle=i===current?"#bb653b":i===inspect?"#bd803f":"#7376a2";
    c.beginPath();c.arc(x(i),y(v),i===current || i===inspect ? 4.4 : 2.2,0,2*Math.PI);c.fill();
  });
  const v=values[inspect];
  const formatted=valid(v) ? ["sos","eos"].includes(state.trendMetric)
    ? monthDay(years[inspect],v) : `${fmt(v)} ${metric.unit}` : "缺测";
  $("trend-readout").textContent=`${selectedRegion().name} · ${years[inspect]} 年 · ${formatted}`;
}
function refreshControls(){
  const crops=state.chapter==="crop";
  $("metrics").hidden=crops;
  const showingTerrain=state.chapter==="terrain";
  $("timeline").hidden=showingTerrain;
  $("profiles").hidden=showingTerrain;
  $("year-control").hidden=showingTerrain;
  $("crop-tools").hidden=!crops;
  $("particle-toggle").hidden=state.chapter!=="rain";
  $("particle-toggle").setAttribute("aria-pressed",String(state.particles));
  const keys=chapterMetrics[state.chapter] || [];
  const buttons=$("metrics");
  if(buttons.dataset.chapter!==state.chapter){
    buttons.dataset.chapter=state.chapter;
    buttons.replaceChildren(...keys.map(key=>{
      const b=document.createElement("button");b.type="button";
      b.dataset.metric=key;b.textContent=metrics[key].short;b.title=metrics[key].name;
      b.onclick=()=>{state.metric=key;chapterLayers[state.chapter]=key;update(false);};
      return b;
    }));
  }
  for(const b of buttons.children)b.setAttribute("aria-pressed",String(b.dataset.metric===state.metric));
  for(const b of $("scales").children){
    const key=b.dataset.scale;
    b.hidden=key==="terrain" && !showingTerrain;
    b.setAttribute("aria-pressed",String(key==="auto"?state.autoScale:state.scale===key));
  }
  for(const b of $("crop-view").children){
    b.disabled=b.dataset.cropView==="phase" && !modeledCrops.has(state.crop);
    b.title=b.disabled?"玉米与大豆可按地区积温推演":"";
    b.setAttribute("aria-pressed",String(b.dataset.cropView===state.cropView));
  }
}
function update(dayOnly=false) {
  loadTerrainLayer();
  if(!state.active || state.active.year!==state.year) return;
  if(!dayOnly){
    refreshControls();
    renderLegend();
    drawTrend();
  }
  if(!dayOnly || !["terrain","season"].includes(state.chapter)) renderInspector();
  if(state.chapter!=="terrain"){
    renderTime();
    drawDaily();
  }
  if(state.hover && hoverAt) renderTooltip(state.hover,...hoverAt);
  scheduleMap();
}
function stopPlaying(){
  if(state.timer!==null)clearInterval(state.timer);
  state.timer=null;
  $("play").textContent="▶";
  $("play").setAttribute("aria-label","播放年内时间轴");
  $("play").title="播放年内时间轴";
}
function setDay(day){
  if(!state.active || state.active.year!==state.year)return;
  state.day=clamp(Math.round(day),1,state.active.days);
  chapterDays.set(state.chapter,state.day);
  update(true);
}
function applyScale(next,auto=false){
  state.autoScale=auto;
  if(next==="auto"){
    state.autoScale=true;
    cameraChanged();
    update(false);return;
  }
  const r=selectedRegion();
  if(r.level==="county" && (next==="province"||next==="city")) state.selected=next==="province"?r.id.slice(0,2):r.parent;
  if(r.level==="city" && next==="province")state.selected=r.id.slice(0,2);
  state.scale=next;
  state.hover=null;
  $("map-tooltip").hidden=true;
  update(false);
}
let scroller=0;
function rainExampleDay(){
  if(!state.active)return 201;
  let max=-1,day=201;
  for(let d=120;d<=290;d++){
    const value=regionalDay(0,d)[1];
    if(valid(value)&&value>max){max=value;day=d;}
  }
  return day;
}
function showChapter(key){
  if(key===state.chapter || !chapterMetrics[key] && key!=="crop")return;
  stopPlaying();
  chapterDays.set(state.chapter,state.day);

  state.chapter=key;state.metric=chapterLayers[key] || "gsl";
  if(state.scale==="terrain" && key!=="terrain")state.scale="province";
  const fallback=key==="rain"?rainExampleDay():key==="crop"?dayOfMonth(state.year,4)+25:201;
  state.day=clamp(chapterDays.get(key)??fallback,1,state.active?.days || 365);
  state.hover=null;$("map-tooltip").hidden=true;
  const board=$("explorer"), previous=board.parentElement;
  previous.style.minHeight=previous.getBoundingClientRect().height+"px";
  const next=$(key).querySelector(".scene-mount");
  next.append(board);
  next.style.minHeight="";
  for(const link of document.querySelectorAll("[data-nav]")){
    if(link.dataset.nav===key)link.setAttribute("aria-current","location");
    else link.removeAttribute("aria-current");
  }
  resizeMap();update(false);
}
function followScroll(){
  scroller=0;
  if($("map-frame").classList.contains("expanded"))return;
  const limit=Math.min(innerHeight*.33,230);
  const active=sceneSections.find(element=>{
    const rect=element.getBoundingClientRect();
    return rect.top<=limit && rect.bottom>limit;
  });
  if(active)showChapter(active.dataset.chapter);
}
function setupControls(){
  const makeOption=(label,value)=>new Option(label,value);
  years.toReversed().forEach(year=>$("year").add(makeOption(year+" 年",year)));
  for(const [code,label] of meta.crops)$("crop-select").add(makeOption(label,code));
  $("crop-select").value=state.crop;
  seasonalKeys.forEach(key=>$("trend-metric").add(makeOption(metrics[key].name,key)));
  for(const key of ["terrain","auto","province","city","county"]){
    const b=document.createElement("button");b.type="button";b.dataset.scale=key;
    b.textContent=scaleNames[key];b.onclick=()=>applyScale(key);
    $("scales").append(b);
  }
  for(let month=0;month<12;month++){
    const b=document.createElement("button");b.type="button";b.textContent=(month+1)+"月";
    b.onclick=()=>setDay(dayOfMonth(state.year,month));
    $("months").append(b);
  }
  const list=document.createDocumentFragment();
  for(const r of regions.slice(1))list.append(makeOption(r.name,`${r.name} · ${r.id}`));
  $("place-options").append(list);
  $("locate").onsubmit=event=>{
    event.preventDefault();
    const input=$("place-input"),text=input.value.trim();
    if(!text)return;
    const rs=regions.slice(1);
    const r=rs.find(r=>`${r.name} · ${r.id}`===text||r.id===text)
      || rs.find(r=>r.name===text) || rs.find(r=>r.name.includes(text));
    if(!r){input.setCustomValidity("没有查到该地名或行政区代码");input.reportValidity();return;}
    input.value="";$("locate-message").textContent="已定位 "+r.name;
    state.selected=r.id;state.hover=null;state.autoScale=false;
    state.scale=r.level;
    fit(r.bounds,.90);update(false);
  };
  $("place-input").oninput=()=>$("place-input").setCustomValidity("");
  $("clear").onclick=()=>{state.selected="plateau";state.hover=null;resetMap();update(false);};
  $("drill").onclick=()=>{const r=selectedRegion();fit(r.bounds,.93);applyScale(r.level==="province"?"city":"county");};
  $("year").onchange=()=>{stopPlaying();setYear(Number($("year").value));};
  $("crop-select").onchange=()=>{
    state.crop=$("crop-select").value;
    if(!modeledCrops.has(state.crop))state.cropView="area";
    update(false);
  };
  for(const b of $("crop-view").children)b.onclick=()=>{state.cropView=b.dataset.cropView;update(false);};
  $("plant-steps").onclick=event=>{
    const b=event.target.closest("[data-plant-day]");
    if(b?.dataset.plantDay){stopPlaying();setDay(Number(b.dataset.plantDay));}
  };
  $("particle-toggle").onclick=()=>{state.particles=!state.particles;update(false);};
  $("sun-hour").oninput=()=>{state.hour=Number($("sun-hour").value);renderInspector();scheduleMap();};
  $("trend-metric").onchange=()=>{state.trendMetric=$("trend-metric").value;drawTrend();};
  $("day").oninput=()=>setDay(Number($("day").value));
  $("play").onclick=()=>{
    if(!state.active)return;
    if(state.timer!==null){stopPlaying();return;}
    if(state.day>=state.active.days)setDay(1);
    $("play").textContent="Ⅱ";$("play").title="暂停年内时间轴";
    $("play").setAttribute("aria-label","暂停年内时间轴");
    state.timer=setInterval(()=>{
      if(state.day>=state.active.days){stopPlaying();return;}
      setDay(state.day+1);
    },state.chapter==="crop"?100:80);
  };
  const daily=$("daily-chart");
  function chartDay(event){
    if(!state.active)return;
    const x=eventXY(event,daily)[0],d=dailyPadding,w=daily.clientWidth-d.left-d.right;
    setDay((x-d.left)/w*(state.active.days-1)+1);
  }
  daily.addEventListener("pointerdown",e=>{daily.setPointerCapture(e.pointerId);chartDay(e);});
  daily.addEventListener("pointermove",e=>{if(daily.hasPointerCapture(e.pointerId))chartDay(e);});
  const trend=$("trend");
  const trendIndex=e=>clamp(Math.round((eventXY(e,trend)[0]-trendPad.left)/(trend.clientWidth-trendPad.left-trendPad.right)*(years.length-1)),0,years.length-1);
  trend.addEventListener("pointermove",e=>{if(state.active){trendHovered=trendIndex(e);drawTrend();}});
  trend.addEventListener("pointerleave",()=>{trendHovered=null;if(state.active)drawTrend();});
  trend.addEventListener("click",e=>{stopPlaying();setYear(years[trendIndex(e)]);});
  trend.addEventListener("keydown",e=>{
    if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
    e.preventDefault();stopPlaying();
    setYear(clamp(state.year+(e.key==="ArrowLeft"?-1:1),years[0],years.at(-1)));
  });
  $("profiles").addEventListener("toggle",()=>{if(state.active){drawDaily();drawTrend();}});
  new ResizeObserver(()=>{if(state.active){drawDaily();drawTrend();}}).observe($("series"));
  sceneSections=[...document.querySelectorAll("[data-chapter]")];
  addEventListener("scroll",()=>{if(!scroller)scroller=requestAnimationFrame(followScroll);},{passive:true});
}
let terrainLoading;
const isRasterScale=()=>state.scale==="terrain" && state.metric==="elevation";
function prepareTerrain(){
  if(terrain.heights)return Promise.resolve();
  terrainLoading??=(async()=>{
    if(!window.atlasTerrain){
      const script=document.createElement("script");
      script.src="data/terrain.js";
      try{
        await new Promise((resolve,reject)=>{
          script.onload=resolve;script.onerror=()=>reject(new Error("地形文件读取失败"));
          document.head.append(script);
        });
      }finally{script.remove();}
    }
    const source=window.atlasTerrain;
    Object.assign(terrain,{grid:source.grid,heights:await unpack(source.elevation,Int16Array)});
    sceneKey=null;
  })().finally(()=>{terrainLoading=null;});
  return terrainLoading;
}
function loadTerrainLayer(){
  if(state.chapter!=="terrain"||!isRasterScale()||terrain.heights||terrainLoading)return;
  const notice=$("view-status");
  notice.hidden=false;notice.textContent="正在读取地形栅格…";
  prepareTerrain().then(()=>{
    notice.hidden=true;
    if(state.chapter==="terrain"&&isRasterScale())update(false);
  },error=>{notice.textContent="地形栅格读取失败";console.warn(error);});
}
async function init(){
  const [shape,mask]=await Promise.all([unpack(meta.regions),unpack(meta.regionMask,Uint16Array)]);
  regions=shape;countyRaster=mask;terrain={stats:window.atlasTerrainSummary};
  regions.forEach((r,i)=>{r.index=i;});
  regionById=new Map(regions.map(r=>[r.id,r]));
  byLevel=Object.fromEntries(["province","city","county"].map(level=>[level,regions.filter(r=>r.level===level)]));
  provinces=byLevel.province;county=byLevel.county;
  plantDrawing=botanicalRenderer($("plant"));
  setupControls();setupMap();resizeMap();
  new ResizeObserver(resizeMap).observe($("map-frame"));
  await setYear(state.year);
  const anchor=location.hash.slice(1);
  if(["season","rain","heat","crop"].includes(anchor)){
    showChapter(anchor);document.getElementById(anchor).scrollIntoView({behavior:"instant"});
  } else followScroll();
}
window.addEventListener("DOMContentLoaded",()=>init().catch(error=>{
  $("status").textContent="地图加载失败。请使用最新版浏览器，并保留 HTML 旁的数据目录。";
  console.error(error);
}));

