"use strict";

const surface=$("map"), effects=$("effects"), ctx=surface.getContext("2d");
const layer=$("raster"), flatCanvas=$("flat-map"), flatCtx=flatCanvas.getContext("2d");
const compactMap=matchMedia("(max-width: 650px), (pointer: coarse)");
const zoneGrid=displayGrid;
let flatGrid, touchOrbit=false, visibleMap=true;
const homePitch=46*Math.PI/180;
const mapView={width:0,height:0,dpr:1,cx:0,cy:0,cz:0,k:1,home:1,layoutScale:1,bearing:0,pitch:0,mode:"2D",symbol2D:"fill",symbol3D:"column",elevationBase:false,distance:1,heightScale:0,relief:28};
const cities=[
  [101.78,36.62,"西宁"],[103.83,36.06,"兰州"],[106.24,38.49,"银川"],
  [109.73,38.29,"榆林"],[109.49,36.59,"延安"],[108.94,34.34,"西安"],
  [112.55,37.87,"太原"],[111.52,36.09,"临汾"],[112.43,34.67,"洛阳"],
];
let terrain, raster, frameRequested=false, hoverAt, sceneKey, scene;
let rainFrame=0, drops=[], rainStamp="";
const rainContext=effects.getContext("2d");
const reducedMotion=matchMedia("(prefers-reduced-motion: reduce)");

function elevation(lon,lat) {
  if(!terrain.heights || !Number.isFinite(lon+lat)) return mapView.cz;
  const g=terrain.grid,a=terrain.heights;
  const x=clamp((lon-g.x)/g.dx-.5,0,g.w-1),y=clamp((g.y-lat)/g.dy-.5,0,g.h-1);
  const col=Math.floor(x),row=Math.floor(y),right=Math.min(g.w-1,col+1),bottom=Math.min(g.h-1,row+1);
  const u=x-col,v=y-row;
  return (a[row*g.w+col]*(1-u)+a[row*g.w+right]*u)*(1-v)+(a[bottom*g.w+col]*(1-u)+a[bottom*g.w+right]*u)*v;
}
function viewPoint(lon,lat,h=terrainPerspective()&&raster?elevation(lon,lat):0) {
  return AtlasMath.project(mapView,...AtlasMath.world(lon,lat),h);
}
function lonLat(x,y,iterations=6) {
  if(!terrainPerspective()||!raster)return AtlasMath.geographic(...AtlasMath.unproject(mapView,x,y,0));
  let height=mapView.cz, world;
  for(let i=0;i<iterations;i++) {
    world=AtlasMath.unproject(mapView,x,y,height);
    if(!Number.isFinite(world[0]+world[1])) return [NaN,NaN];
    const candidate=elevation(...AtlasMath.geographic(...world));
    if(Math.abs(candidate-height)<4) break;
    height=(height+candidate)*.5;
  }
  return AtlasMath.geographic(...world);
}
function recomputeCamera() {
  const v=mapView;
  const threeD=terrainPerspective()&&Boolean(raster);
  v.cz=threeD?elevation(...AtlasMath.geographic(v.cx,v.cy)):0;
  v.heightScale=threeD?v.relief/111200/Math.sqrt(Math.max(1,v.k/v.home/4)):0;
  v.distance=Math.max(v.height,v.width*.66)/v.k*(2.15+.4*Math.sin(v.pitch));

}
function fitScale(bounds){
  const sw=AtlasMath.world(bounds[0],bounds[1]), ne=AtlasMath.world(bounds[2],bounds[3]);
  const width=Math.max(ne[0]-sw[0],.015),height=Math.max(sw[1]-ne[1],.015);
  return Math.min(mapView.width*.84/width,mapView.height*.84/height);
}
function fit(bounds,factor=1) {
  const [lon,lat]=[(bounds[0]+bounds[2])/2,(bounds[1]+bounds[3])/2];
  [mapView.cx,mapView.cy]=AtlasMath.world(lon,lat);
  mapView.k=clamp(fitScale(bounds)*factor,mapView.home*.57,mapView.home*420);
  recomputeCamera();cameraChanged();
}
function resetMap() {
  const v=mapView,r=regions[0],b=r.bounds;
  v.bearing=0;
  v.pitch=v.mode==="3D"?homePitch:0;
  [v.cx,v.cy]=AtlasMath.world((b[0]+b[2])/2,(b[1]+b[3])/2);
  v.layoutScale=v.home=v.k=fitScale(b);
  recomputeCamera();
  for(let step=0;step<3;step++){
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    for(const polygon of r.shape)for(const ring of polygon)for(const [lon,lat] of ring){
      const [x,y,w]=viewPoint(lon,lat);
      if(w<=.12)continue;
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    if(!Number.isFinite(left+right+top+bottom))break;
    const [x,y]=AtlasMath.unproject(v,(left+right)/2,(top+bottom)/2,v.cz);
    if(Number.isFinite(x+y))[v.cx,v.cy]=[x,y];
    v.k*=Math.min(v.width*.93/(right-left),v.height*.86/(bottom-top));
    v.home=v.k;
    recomputeCamera();
  }
  cameraChanged();
}
function zoom(factor,x=mapView.width/2,y=mapView.height/2) {
  const anchor=lonLat(x,y,4);
  mapView.k=clamp(mapView.k*factor,mapView.home*.57,mapView.home*420);
  recomputeCamera();
  const next=lonLat(x,y,4);
  if(Number.isFinite(anchor[0]+next[0])) {
    mapView.cx+=(anchor[0]-next[0])*AtlasMath.fixedX;
    mapView.cy+=next[1]-anchor[1];
  }
  recomputeCamera();cameraChanged();
}
function cameraChanged(){
  const ratio=mapView.k/mapView.home;
  if(compactMap.matches && state.hover){
    state.hover=null;hoverAt=null;$("map-tooltip").hidden=true;
  }
  if(state.autoScale) {
    const scale=ratio<1.65?"province":ratio<3.6?"city":"county";
    if(scale!==state.scale) applyScale(scale,true);
  }
  scheduleMap();
}
function resizeMap(){
  const rect=surface.getBoundingClientRect();
  if(rect.width<=1 || rect.height<=1) return;
  const v=mapView, was=v.width;
  v.width=rect.width;v.height=rect.height;v.dpr=Math.min(compactMap.matches?1.25:1.75,devicePixelRatio||1);
  for(const canvas of [surface,flatCanvas,effects]) {
    const w=Math.round(v.width*v.dpr),h=Math.round(v.height*v.dpr);
    if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h;}
  }
  if(terrainPerspective()&&raster)resizeTerrain();
  if(!was) resetMap();
  else {
    const next=fitScale(regions[0].bounds), ratio=next/v.layoutScale;
    v.home*=ratio;v.k*=ratio;v.layoutScale=next;recomputeCamera();
  }
  scheduleMap();
}
function resizeTerrain(){
  const {width,height,dpr}=mapView;
  const multiplier=compactMap.matches?1:dpr;
  const w=Math.round(width*multiplier),h=Math.round(height*multiplier);
  if(layer.width!==w)layer.width=w;
  if(layer.height!==h)layer.height=h;
}
function gridAt(lon,lat){
  if(!Number.isFinite(lon+lat)) return null;
  const fine=indexAt(displayGrid,lon,lat);
  return hitFor(fine,lon,lat);
}
function hitFor(fine,lon,lat) {
  if(fine<0||!countyRaster[fine]) return null;
  const location=county[countyRaster[fine]-1];
  const cur=state.scale==="province"?regionById.get(location.id.slice(0,2)):
    state.scale==="city"?regionById.get(location.parent):location;
  return {fine,location,cur,lon,lat};
}
function currentLayer(){
  return state.chapter==="crop"?state.cropView:state.metric;
}
function adminRegion(r) {
  if(state.scale==="county" || state.scale==="terrain") return r;
  return regionById.get(state.scale==="city"?r.parent:r.id.slice(0,2));
}
function layersFor(){
  const a=state.active,key=currentLayer(),m=metrics[key];
  const daily=["dayRain","dayTemp","solar","phase"].includes(key);
  const signature=[a?.year,key,state.scale,state.crop,daily?state.day:0].join("/");
  if(signature===sceneKey)return scene;
  sceneKey=signature;
  if(key==="elevation" && state.scale==="terrain" && terrain.heights){
    scene={grid:terrain.grid,array:terrain.heights,admin:false,key,scale:1};
    return scene;
  }
  const scale=m.scale||1;
  scene={grid:displayGrid,array:adminValues(key,scale,"area"),admin:true,key,scale};
  return scene;
}
function adminValues(key,scale,densityKey){
  const array=new Int16Array(county.length+1).fill(NA);
  if(!state.active && !terrainKeys.includes(key))return array;
  const values=new Map();
  county.forEach((unit,i)=>{
    const region=adminRegion(unit);
    if(!values.has(region)){
      const value=regionalValue(region,key);
      let encoded=NA;
      if(valid(value)){
        encoded=key==="phase"?value*1000+Math.round(999*Math.sqrt(clamp(regionalValue(region,densityKey)/60,0,1))):
          clamp(Math.round(value*scale),-32767,32767);
      }
      values.set(region,encoded);
    }
    array[i+1]=values.get(region);
  });
  return array;
}
function scheduleMap(){
  if(frameRequested || !regions) return;
  frameRequested=true;
  requestAnimationFrame(()=>{frameRequested=false;drawMap();});
}
function drawOutline(region,context=ctx,closed=false){
  for(const poly of region.shape) for(const ring of poly) {
    let started=false;
    for(const [lon,lat] of ring) {
      const [x,y,w]=viewPoint(lon,lat);
      if(w<=.12) {started=false;continue;}
      if(!started){context.moveTo(x,y);started=true;}
      else context.lineTo(x,y);
    }
    if(closed&&started)context.closePath();
  }
}
const regionPaths=new WeakMap();
function regionPath(region){
  if(!regionPaths.has(region)){
    const path=new Path2D();
    for(const polygon of region.shape)for(const ring of polygon){
      ring.forEach(([lon,lat],i)=>path[i?"lineTo":"moveTo"](...AtlasMath.world(lon,lat)));
      path.closePath();
    }
    regionPaths.set(region,path);
  }
  return regionPaths.get(region);
}
function adminRegions(){
  return state.scale==="county"||state.scale==="terrain"?county:state.scale==="city"?byLevel.city:provinces;
}
function flatHit(lon,lat){
  const [x,y]=AtlasMath.world(lon,lat);
  ctx.save();ctx.resetTransform();
  const cur=adminRegions().find(unit=>{
    const [west,south,east,north]=unit.bounds;
    return lon>=west && lon<=east && lat>=south && lat<=north &&
      ctx.isPointInPath(regionPath(unit),x,y,"evenodd");
  });
  ctx.restore();
  return cur?{cur,lon,lat}:null;
}
function colorFor(item,value,ramp){
  if(!valid(value)||(item.key==="gsl"&&value===0))return [209,209,204];
  if(item.key==="phase")return ramp[Math.floor(value/1000)];
  const [min,max]=metrics[item.key].range, scale=item.scale||1;
  const position=clamp((value/scale-min)/(max-min),0,1)*(ramp.length-1);
  const i=Math.min(ramp.length-2,Math.floor(position));
  return ramp[i].map((c,j)=>Math.round(c+(ramp[i+1][j]-c)*(position-i)));
}
let flatStamp;
function drawFlatRegions(item,view){
  const {width,height,dpr,k,cx,cy}=view;
  const symbol=activeSymbol();
  const key=[width,height,dpr,k,cx,cy,symbol,view.elevationBase&&Boolean(terrain.heights)].join("/");
  if(flatStamp?.item===item && flatStamp.key===key)return;
  flatStamp={item,key};
  const c=flatCtx;
  c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,width,height);
  const hasRelief=paintElevationBase(c,view);
  c.translate(width/2,height/2);c.scale(k,k);c.translate(-cx,-cy);
  const west=100+(cx-width/(2*k))/AtlasMath.fixedX,east=100+(cx+width/(2*k))/AtlasMath.fixedX;
  const south=42-cy-height/(2*k),north=42-cy+height/(2*k);
  const ramp=metrics[item.key].colors.map(rgb), values=regionLayerValues(item);
  c.strokeStyle="#384b6b94";c.lineWidth=(state.scale==="county"?.6:.8)/k;c.lineJoin="round";
  const paths=[];
  for(const unit of adminRegions()){
    const [left,bottom,right,top]=unit.bounds;
    if(right<west||left>east||top<south||bottom>north)continue;
    const path=regionPath(unit);
    if(symbol==="fill"){
      c.fillStyle=`rgb(${colorFor(item,values.get(unit),ramp).join(",")})`;
      c.globalAlpha=hasRelief?.57:1;
      c.fill(path,"evenodd");c.globalAlpha=1;
    }else if(!hasRelief){
      c.fillStyle="#e4e9dd";
      c.fill(path,"evenodd");
    }
    paths.push(path);
  }
  for(const path of paths)c.stroke(path);
}
function drawSymbolBase(view){
  const {width,height,dpr,k,cx,cy,pitch,bearing}=view;
  const key=["base",width,height,dpr,k,cx,cy,pitch,bearing,view.elevationBase&&Boolean(terrain.heights)].join("/");
  if(flatStamp?.key===key)return;
  flatStamp={item:null,key};
  const c=flatCtx;
  c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,width,height);
  if(!paintElevationBase(c,view)){
    c.beginPath();drawOutline(regions[0],c,true);c.fillStyle="#e3e9dc";c.fill("evenodd");
  }
}
function drawMap(){
  const v=mapView,{dpr:d,width:w,height:h,k}=v;
  if(!w||!h)return;
  const item=layersFor();
  const relief3D=terrainPerspective()&&Boolean(raster);
  const flatAdmin=v.mode==="2D"&&item.admin;
  layer.hidden=!relief3D;flatCanvas.hidden=relief3D;
  if(relief3D)raster.draw(item,v,null);
  else if(flatAdmin)drawFlatRegions(item,v);
  else if(v.mode==="3D"||activeSymbol()!=="fill")drawSymbolBase(v);
  else {
    flatStamp=null;
    flatGrid??=flatGridSurface();
    flatGrid.draw(item,v);
  }
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);

  if(!flatAdmin){
    const lineList=state.scale==="county"?county:state.scale==="city"?byLevel.city:provinces;
    ctx.strokeStyle=state.scale==="county"?"#313c5360":"#384b6b94";
    ctx.lineWidth=state.scale==="county"?.60:.8;ctx.lineJoin="round";
    ctx.beginPath();
    const mid=AtlasMath.geographic(v.cx,v.cy),span=Math.hypot(w,h)/k*2.4;
    for(const r of lineList){
      if(r.bounds[0]>mid[0]+span || r.bounds[2]<mid[0]-span || r.bounds[1]>mid[1]+span || r.bounds[3]<mid[1]-span) continue;
      drawOutline(r);
    }
    ctx.stroke();
  }
  ctx.beginPath();drawOutline(regions[0]);ctx.strokeStyle="#536574b0";ctx.lineWidth=1.25;ctx.stroke();
  const selected=regionById.get(state.selected);
  if(selected && selected.id!=="plateau") {
    ctx.beginPath();drawOutline(selected);
    ctx.lineWidth=3;ctx.strokeStyle="#fffef1";ctx.stroke();
    ctx.lineWidth=1.45;ctx.strokeStyle="#32335c";ctx.stroke();
  }
  if(state.hover && state.hover.cur!==selected){
    ctx.beginPath();drawOutline(state.hover.cur);ctx.strokeStyle="#fffcee";ctx.lineWidth=2.35;ctx.stroke();
  }

  drawMapSymbols(item);
  const symbol=activeSymbol();
  const labels=state.scale==="province"?provinces.map(r=>[...r.center,r.name.replace(/省|回族自治区|自治区/g,"")]):
    symbol==="fill"?cities:[];
  ctx.font='700 12px "Microsoft YaHei", sans-serif';ctx.textBaseline="middle";
  for(const [lon,lat,name] of labels){
    const [x,anchorY,depth]=viewPoint(lon,lat);
    const y=anchorY+(symbol==="fill"?0:24);
    if(depth<=.12 || x<21 || x>w-42 || y<30 || y>h-34) continue;
    if(state.scale!=="province"){
      ctx.beginPath();ctx.arc(x,y,2.7,0,2*Math.PI);ctx.fillStyle="#fffbef";ctx.fill();
      ctx.strokeStyle="#4b4a60";ctx.lineWidth=.9;ctx.stroke();
    }
    ctx.lineWidth=2.5;ctx.strokeStyle="#fff9ecee";ctx.strokeText(name,x+6,y-4);
    ctx.fillStyle="#3b4154";ctx.fillText(name,x+6,y-4);
  }
  updateScaleBar();
  updateRain();
}
function updateScaleBar(){
  const kmPerPixel=111.2/mapView.k;
  const distance=[.1,.2,.5,1,2,5,10,20,50,100,200,500].findLast(v=>v/kmPerPixel<=83)||.1;
  $("scale-bar").style.width=`${distance/kmPerPixel}px`;
  $("scale-distance").textContent=`${distance<1?distance*1000+" m":distance+" km"}`;
  const north=$("north-mark");
  north.style.transform=`rotate(${mapView.bearing*180/Math.PI}deg)`;
}
function valueUnder(hit,key){
  return regionalValue(hit.cur,key);
}
function renderTooltip(hit,x,y) {
  const tip=$("map-tooltip");
  if(!hit||!state.active){tip.hidden=true;return;}
  const key=currentLayer(),m=metrics[key],v=valueUnder(hit,key);
  const output=valid(v)?key==="sos"||key==="eos"?monthDay(state.year,v):key==="phase"?phases[v]:key==="aspect"?orientation(v):`${fmt(v)} ${m.unit}`:"缺测";
  const title=document.createElement("strong"),text=document.createElement("span");
  title.textContent=hit.cur.name;text.textContent=`${m.name} · ${output}`;
  tip.replaceChildren(title,text);tip.hidden=false;
  tip.style.left=`${clamp(x+12,5,mapView.width-tip.offsetWidth-5)}px`;
  tip.style.top=`${clamp(y+12,5,mapView.height-tip.offsetHeight-5)}px`;
}
function eventXY(event,element=surface) {
  const box=element.getBoundingClientRect();
  return [event.clientX-box.left,event.clientY-box.top];
}
function hitAt(x,y) {
  const approx=lonLat(x,y);
  if(!terrainPerspective()||!raster)return pickSymbol(x,y)||(isRasterScale()?gridAt(...approx):flatHit(...approx));
  raster.draw(layersFor(),mapView,null);
  const index=raster.pick(x,y);
  return index<0?null:hitFor(index,...approx);
}
function selectHit(hit,deep=false){
  if(!hit)return;
  state.selected=hit.cur.id;
  if(deep)fit(hit.cur.bounds,.94);
  update(false);
}
function pan(start,end){
  const v=mapView,cos=Math.cos(v.bearing),sin=Math.sin(v.bearing);
  // Use the view center's scale so steep views pan smoothly near the horizon.
  const side=(start[0]-end[0])/v.k;
  const front=(start[1]-end[1])/(v.k*Math.cos(v.pitch));
  v.cx+=side*cos+front*sin;
  v.cy+=front*cos-side*sin;
  recomputeCamera();cameraChanged();
}
function orbit(dx,dy){
  if(mapView.mode!=="3D")return;
  const circle=Math.PI*2;
  mapView.bearing=((mapView.bearing+dx*.007)%circle+circle)%circle;
  mapView.pitch=clamp(mapView.pitch+dy*.006,6*Math.PI/180,76*Math.PI/180);
  recomputeCamera();
  scheduleMap();
}
function syncMapView(){
  const threeD=mapView.mode==="3D";
  const button=$("view-toggle"), touch=$("touch-orbit");
  button.textContent=mapView.mode;
  button.title=threeD?"切换到 2D 平面":state.chapter==="terrain"?"切换到 3D 高程":"切换到 3D 专题符号";
  button.setAttribute("aria-label",`当前 ${mapView.mode}，${button.title}`);
  touch.hidden=!(threeD&&compactMap.matches);
  $("relief-scale").closest(".pitch-label").hidden=!terrainPerspective();
  $("elevation-base").closest("label").hidden=threeD;
  const select=$("map-symbol"),group=threeD?"raised":"flat";
  select.closest("label").hidden=terrainPerspective();
  if(select.dataset.group!==group){
    const options=threeD?raisedSymbols:flatSymbols;
    select.replaceChildren(...Object.entries(options).map(([key,label])=>new Option(label,key)));
    select.dataset.group=group;
  }
  select.value=threeD?mapView.symbol3D:mapView.symbol2D;
  $("map-help").textContent=compactMap.matches?
    (threeD?`点按选区 · 双指缩放 · 单指${touchOrbit?"旋转和俯仰":"平移"}`:"点按选区 · 单指平移 · 双指缩放"):
    (threeD?"左键平移 · 右键拖动旋转和俯仰 · 滚轮缩放":"拖动平移 · 滚轮缩放 · 双击聚焦");
}
let preparingTerrainView=false;
async function ensureTerrainView(){
  if(!terrainPerspective()||raster||preparingTerrainView)return;
  preparingTerrainView=true;
  const notice=$("view-status");
  notice.textContent="正在加载 3D 高程…";notice.hidden=false;
  try{
    await prepareTerrain();
    if(!terrainPerspective())return;
    raster=createTerrainSurface(layer,terrain,countyRaster,zoneGrid,compactMap.matches);
    if(!raster)throw new Error("WebGL 2 unavailable");
    resizeTerrain();recomputeCamera();scheduleMap();notice.hidden=true;
  }catch(error){
    if(!terrainPerspective())return;
    console.warn(error);
    setMapView("2D");
    notice.textContent="当前设备无法打开 3D 高程，仍可使用二维高程底图";
    notice.hidden=false;
  }finally{preparingTerrainView=false;}
}
function mapChapterChanged(){
  $("view-status").hidden=true;
  syncMapView();recomputeCamera();
  ensureTerrainView();
}
function setMapView(mode){
  mapView.mode=mode;
  mapView.bearing=0;mapView.pitch=mode==="3D"?homePitch:0;
  state.hover=null;hoverAt=null;$("map-tooltip").hidden=true;
  mapChapterChanged();
  if(terrainPerspective()&&raster)resizeTerrain();
  renderLegend();scheduleMap();
}
async function setElevationBase(){
  const input=$("elevation-base"),notice=$("view-status");
  mapView.elevationBase=input.checked;
  scheduleMap();
  if(!input.checked||terrain.heights){
    if(mapView.mode==="2D")notice.hidden=true;
    return;
  }
  notice.textContent="正在读取高程底图…";notice.hidden=false;
  try{
    await prepareTerrain();
    if(mapView.mode==="2D")notice.hidden=true;
  }catch(error){
    console.warn(error);
    mapView.elevationBase=false;input.checked=false;
    if(mapView.mode==="2D"){
      notice.textContent="高程底图读取失败";notice.hidden=false;
    }
  }finally{scheduleMap();}
}
function setupMap(){
  const pointers=new Map();
  let moving;

  surface.addEventListener("contextmenu",e=>e.preventDefault());
  surface.addEventListener("pointerdown",e=>{
    if(e.pointerType==="mouse" && ![0,2].includes(e.button))return;
    const p=eventXY(e);
    pointers.set(e.pointerId,p);surface.setPointerCapture(e.pointerId);
    if(pointers.size===1) moving={start:p,changed:false,selectable:e.button===0 && !e.shiftKey,
      orbit:mapView.mode==="3D" && (e.button===2 || e.shiftKey || (e.pointerType==="touch" && touchOrbit))};
    else if(moving) moving.changed=true;
    $("map-tooltip").hidden=true;state.hover=null;
  });
  surface.addEventListener("pointermove",e=>{
    const p=eventXY(e);
    if(pointers.has(e.pointerId)) {
      const last=pointers.get(e.pointerId);
      pointers.set(e.pointerId,p);
      if(pointers.size===2){
        const other=[...pointers].find(([id])=>id!==e.pointerId)[1];
        const dx=p[0]-other[0],dy=p[1]-other[1],lx=last[0]-other[0],ly=last[1]-other[1];
        const before=Math.hypot(lx,ly);
        if(before>8){
          const center=[(p[0]+other[0])/2,(p[1]+other[1])/2];
          pan([(last[0]+other[0])/2,(last[1]+other[1])/2],center);
          zoom(Math.hypot(dx,dy)/before,...center);

        }
      } else if(moving && (moving.changed || Math.hypot(p[0]-moving.start[0],p[1]-moving.start[1])>4)) {
        const from=moving.changed?last:moving.start;
        moving.changed=true;surface.classList.add("dragging");
        if(moving.orbit)orbit(p[0]-from[0],p[1]-from[1]);
        else pan(from,p);
      }
      return;
    }
    if(e.pointerType==="touch")return;
    const geo=lonLat(...p);
    hoverAt=p;state.hover=pickSymbol(...p)||(!terrainPerspective()&&!isRasterScale()?flatHit(...geo):gridAt(...geo));
    renderTooltip(state.hover,...p);scheduleMap();
  });
  const release=(e,canceled)=>{
    if(!pointers.delete(e.pointerId))return;
    if(!pointers.size){
      surface.classList.remove("dragging");
      if(moving && !moving.changed && moving.selectable && !canceled){
        const at=eventXY(e),hit=hitAt(...at);
        selectHit(hit);
        if(hit && e.pointerType==="touch"){
          hoverAt=at;state.hover=hit;renderTooltip(hit,...at);
        }
      }
      moving=null;
    }
  };
  surface.addEventListener("pointerup",e=>release(e,false));
  surface.addEventListener("pointercancel",e=>release(e,true));
  surface.addEventListener("pointerleave",e=>{
    if(e.pointerType==="touch")return;
    hoverAt=null;state.hover=null;$("map-tooltip").hidden=true;scheduleMap();
  });
  surface.addEventListener("dblclick",e=>{
    e.preventDefault();
    selectHit(hitAt(...eventXY(e)),true);
  });
  surface.addEventListener("wheel",e=>{
    e.preventDefault();
    if(e.shiftKey&&mapView.mode==="3D"){orbit(e.deltaX||e.deltaY*.4,e.deltaY*.22);return;}
    zoom(Math.exp(-clamp(e.deltaY,-420,420)*.0027),...eventXY(e));
  },{passive:false});
  surface.addEventListener("keydown",e=>{
    const arrows={ArrowLeft:[30,0],ArrowRight:[-30,0],ArrowUp:[0,30],ArrowDown:[0,-30]};
    if(e.key==="+" || e.key==="=") zoom(1.35);
    else if(e.key==="-") zoom(1/1.35);
    else if(e.key==="Home") resetMap();
    else if(e.key==="Enter") selectHit(hitAt(mapView.width/2,mapView.height/2),e.shiftKey);
    else if(arrows[e.key]){const p=arrows[e.key];if(e.shiftKey)orbit(...p);else pan([mapView.width/2,mapView.height/2],[mapView.width/2+p[0],mapView.height/2+p[1]]);}
    else return;
    e.preventDefault();
  });
  $("zoom-in").onclick=()=>zoom(1.42);
  $("zoom-out").onclick=()=>zoom(1/1.42);
  $("reset").onclick=resetMap;
  $("view-toggle").onclick=()=>setMapView(mapView.mode==="2D"?"3D":"2D");
  $("map-symbol").onchange=event=>{
    const mode=mapView.mode==="2D"?"symbol2D":"symbol3D";
    mapView[mode]=event.target.value;
    state.hover=null;hoverAt=null;$("map-tooltip").hidden=true;
    renderLegend();scheduleMap();
  };
  $("elevation-base").onchange=setElevationBase;
  $("touch-orbit").onclick=()=>{
    touchOrbit=!touchOrbit;
    $("touch-orbit").setAttribute("aria-pressed",String(touchOrbit));
    $("touch-orbit").textContent=touchOrbit?"旋转中":"旋转";
    syncMapView();
  };
  compactMap.addEventListener("change",()=>{syncMapView();resizeMap();});
  new IntersectionObserver(([entry])=>{visibleMap=entry.isIntersecting;updateRain();}).observe(surface);
  syncMapView();
  $("relief-scale").oninput=()=>{
    mapView.relief=Number($("relief-scale").value);
    $("relief-scale-value").textContent=`${mapView.relief}×`;
    recomputeCamera();scheduleMap();
  };
  const frame=$("map-frame"),expand=$("expand-map"),resize=$("map-resize");
  const setExpanded=expanded=>{
    frame.classList.toggle("expanded",expanded);
    document.documentElement.classList.toggle("map-expanded",expanded);
    const label=expanded?"恢复地图大小":"铺满浏览器窗口";
    expand.setAttribute("aria-pressed",String(expanded));
    expand.setAttribute("aria-label",label);expand.title=label;
  };
  expand.onclick=()=>setExpanded(!frame.classList.contains("expanded"));
  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&frame.classList.contains("expanded"))setExpanded(false);
  });
  const setHeight=height=>{frame.style.height=`${clamp(Math.round(height),290,1100)}px`;};
  let start;
  resize.onpointerdown=event=>{
    if(event.button!==0)return;
    start={y:event.clientY,height:frame.offsetHeight};resize.setPointerCapture(event.pointerId);
  };
  resize.onpointermove=event=>{
    if(start&&resize.hasPointerCapture(event.pointerId))setHeight(start.height+event.clientY-start.y);
  };
  resize.onlostpointercapture=()=>{start=null;};
  resize.onkeydown=event=>{
    if(event.key!=="ArrowUp"&&event.key!=="ArrowDown")return;
    event.preventDefault();setHeight(frame.offsetHeight+(event.key==="ArrowUp"?-30:30));
  };
  resize.onclick=event=>{if(event.detail===0)setHeight(frame.offsetHeight+60);};
}
function updateRain(){
  const on=visibleMap && state.chapter==="rain" && state.particles && state.active;
  if(!on){
    if(rainFrame)cancelAnimationFrame(rainFrame);
    rainFrame=0;rainStamp="";drops=[];
    rainContext.clearRect(0,0,effects.width,effects.height);
    return;
  }
  const {width:w,height:h,k,cx,cy,pitch,bearing}=mapView;
  const key=state.metric,m=metrics[key];
  const stamp=[state.year,key,key==="dayRain"?state.day:0,state.scale,k,cx,cy,pitch,bearing,w,h].join("|");
  if(stamp!==rainStamp) {
    rainStamp=stamp;drops=[];
    const gap=Math.max(12,Math.sqrt(w*h/(compactMap.matches?320:950)));
    let seed=4246701;
    const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/2**32;};
    for(let y=5;y<h;y+=gap)for(let x=5;x<w;x+=gap){
      const logical=gridAt(...lonLat(x+(random()-.5)*gap,y+(random()-.5)*gap,3));
      if(!logical) continue;
      const mm=valueUnder(logical,key);
      const density=AtlasMath.rainDensity(mm,m.range[1]);
      if(random()>=density) continue;
      const p=viewPoint(logical.lon,logical.lat);
      if(p[2]<.15 || p[0]<0 || p[0]>w || p[1]<0 || p[1]>h)continue;
      drops.push([p[0],p[1],random(),.8+random()*.6,density]);
    }
  }
  if(!rainFrame)rainFrame=requestAnimationFrame(drawRain);
}
function drawRain(t){
  rainFrame=0;
  const {dpr:d,width:w,height:h}=mapView;
  rainContext.setTransform(d,0,0,d,0,0);rainContext.clearRect(0,0,w,h);
  rainContext.lineWidth=1.05;rainContext.lineCap="round";
  for(const [x,y,offset,speed,intensity] of drops){
    const progress=reducedMotion.matches?offset:(t*.0011*speed+offset)%1;
    const high=14+22*speed, a=1-progress;
    const color=intensity>.48?"222,250,252":"23,98,141";
    rainContext.strokeStyle=`rgba(${color},${.35+.51*intensity})`;
    rainContext.beginPath();rainContext.moveTo(x+9*a,y-high*a);rainContext.lineTo(x+9*a-3,y-high*a+8+2*intensity);rainContext.stroke();
    if(progress>.91) {
      rainContext.beginPath();rainContext.ellipse(x,y,2.2+9*(progress-.91),1.2,0,0,Math.PI*2);
      rainContext.stroke();
    }
  }
  if(!reducedMotion.matches && drops.length)rainFrame=requestAnimationFrame(drawRain);
}
function flatGridSurface(){
  const c=flatCtx, tmp=document.createElement("canvas"), buffer=tmp.getContext("2d");
  let prior;
  return {
    draw(item,view){
      const g=item.grid;
      if(prior!==item){
        tmp.width=g.w;tmp.height=g.h;
        const image=buffer.createImageData(g.w,g.h), pixels=new Uint32Array(image.data.buffer);
        const colors=new Uint32Array(65536), ramp=metrics[item.key].colors.map(rgb);
        const cols=Array.from({length:g.w},(_,col)=>Math.floor((g.x+(col+.5)*g.dx-zoneGrid.x)/zoneGrid.dx));
        for(let row=0;row<g.h;row++){
          const zoneRow=Math.floor((zoneGrid.y-g.y+(row+.5)*g.dy)/zoneGrid.dy);
          if(zoneRow<0||zoneRow>=zoneGrid.h)continue;
          for(let col=0;col<g.w;col++){
            const zoneCol=cols[col],i=row*g.w+col,value=item.array[i];
            if(zoneCol<0||zoneCol>=zoneGrid.w||!countyRaster[zoneRow*zoneGrid.w+zoneCol]||!valid(value))continue;
            const index=value+32768;
            if(!colors[index]){
              const [r,green,b]=colorFor(item,value,ramp);
              colors[index]=(255<<24)|(b<<16)|(green<<8)|r;
            }
            pixels[i]=colors[index];
          }
        }
        buffer.putImageData(image,0,0);prior=item;
      }
      const d=view.dpr;
      c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,view.width,view.height);
      if(paintElevationBase(c,view))c.globalAlpha=.58;
      c.imageSmoothingEnabled=false;
      c.drawImage(tmp,...viewPoint(g.x,g.y).slice(0,2),g.w*g.dx*AtlasMath.fixedX*view.k,g.h*g.dy*view.k);
      c.globalAlpha=1;
    },
  };
}
