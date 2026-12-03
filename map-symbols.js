"use strict";

const flatSymbols={fill:"分区填色",graduated:"分级点",circle:"圆点",ring:"圆环",square:"方块",triangle:"三角",label:"数值标注"};
const raisedSymbols={column:"立体柱",dome:"半球"};
const terrainPerspective=()=>mapView.mode==="3D"&&state.chapter==="terrain";
const activeSymbol=()=>mapView.mode==="2D"?mapView.symbol2D:terrainPerspective()?"fill":mapView.symbol3D;
let symbolHits=[];
const symbolSurface=document.createElement("canvas"),symbolContext=symbolSurface.getContext("2d");
let symbolFrame;

function symbolLegend(key){
  const symbol=activeSymbol();
  if(symbol==="fill")return "";
  if(symbol==="label")return key==="phase"?"文字表示作物阶段":"标注为图层数值";
  const encoding=symbol==="column"?"柱高":symbol==="dome"?"半球大小":"符号大小";
  if(key==="phase")return `颜色表示阶段 · ${encoding}表示收获面积${state.scale==="grid"?"":"密度"}`;
  if(key==="aspect")return "颜色表示坡向";
  if(symbol==="graduated")return "按图例范围分四级，点的大小和颜色随等级变化";
  const signed=symbol==="column"&&metrics[key].range[0]<0&&metrics[key].range[1]>0;
  return signed?"零值为底面 · 负值柱向下":`${encoding}按图例范围缩放`;
}

function symbolLegendRamp(key){
  const m=metrics[key];
  if(activeSymbol()!=="graduated"||key==="aspect"||key==="phase")return {gradient:m.colors.join(","),ticks:m.ticks};
  const [low,high]=m.range,ramp=m.colors.map(rgb);
  const colors=[0,1,2,3].map(level=>{
    const value=low+(high-low)*level/3;
    return `rgb(${colorFor({key},value,ramp).join(",")}) ${level*25}% ${(level+1)*25}%`;
  });
  return {gradient:colors.join(","),ticks:[0,1,2,3,4].map(i=>fmt(low+(high-low)*i/4,1))};
}

const adminValuesByLayer=new WeakMap();
function regionLayerValues(item){
  if(!adminValuesByLayer.has(item)){
    const values=new Map();
    county.forEach((unit,i)=>values.set(adminRegion(unit),item.array[i+1]));
    adminValuesByLayer.set(item,values);
  }
  return adminValuesByLayer.get(item);
}

function visibleSymbolData(item){
  if(item.admin){
    const values=regionLayerValues(item);
    return adminRegions().map(cur=>{
      const [lon,lat]=cur.center;
      return {value:values.get(cur),hit:{cur,lon,lat}};
    });
  }
  const g=item.grid,{width,height,k,pitch,distance}=mapView;
  // Sample native cells on screen for readability without resampling queried values.
  const horizon=pitch>0?height/2+(.028-Math.cos(pitch))*distance*k/Math.sin(pitch):-Infinity;
  const top=Math.max(-32,horizon), bottom=height+52;
  const corners=[[-50,top],[width+50,top],[-50,bottom],[width+50,bottom]].map(([x,y])=>lonLat(x,y));
  const longitudes=corners.map(point=>point[0]),latitudes=corners.map(point=>point[1]);
  const col0=clamp(Math.floor((Math.min(...longitudes)-g.x)/g.dx),0,g.w);
  const col1=clamp(Math.ceil((Math.max(...longitudes)-g.x)/g.dx),0,g.w);
  const row0=clamp(Math.floor((g.y-Math.max(...latitudes))/g.dy),0,g.h);
  const row1=clamp(Math.ceil((g.y-Math.min(...latitudes))/g.dy),0,g.h);
  const budget=compactMap.matches?250:520;
  const stride=Math.max(1,Math.ceil(Math.sqrt((col1-col0)*(row1-row0)/budget)));
  const results=[];
  for(let row=Math.floor(row0/stride)*stride;row<row1;row+=stride){
    for(let col=Math.floor(col0/stride)*stride;col<col1;col+=stride){
      const value=item.array[row*g.w+col];
      if(!valid(value))continue;
      const hit=gridAt(g.x+(col+.5)*g.dx,g.y-(row+.5)*g.dy);
      if(hit)results.push({value,hit});
    }
  }
  return results;
}

function symbolMeasure(item,encoded){
  if(item.key==="phase")return ((encoded%1000)/999)**2;
  if(item.key==="aspect")return .54;
  const value=encoded/(item.scale||1),[low,high]=metrics[item.key].range;
  return clamp((value-low)/(high-low),0,1);
}

function drawMapSymbols(item){
  const symbol=activeSymbol();
  if(symbol==="fill"){symbolHits=[];symbolFrame=null;return;}
  const {width,height,k,dpr,cx,cy,pitch,bearing}=mapView;
  const key=[symbol,width,height,k,dpr,cx,cy,pitch,bearing].join("/");
  if(symbolFrame?.item===item&&symbolFrame.key===key){
    ctx.drawImage(symbolSurface,0,0,width,height);
    return;
  }
  symbolFrame={item,key};symbolHits=[];
  const screenWidth=Math.round(width*dpr),screenHeight=Math.round(height*dpr);
  if(symbolSurface.width!==screenWidth||symbolSurface.height!==screenHeight){
    symbolSurface.width=screenWidth;symbolSurface.height=screenHeight;
  }
  const painter=symbolContext;
  painter.setTransform(dpr,0,0,dpr,0,0);painter.clearRect(0,0,width,height);
  const raised=mapView.mode==="3D";
  const projectView=raised?{...mapView,heightScale:1}:null;
  const size=state.scale==="province"?(compactMap.matches?16:26):state.scale==="city"?14:9;
  const maxHeight=Math.min(height*.44,state.scale==="province"?132:state.scale==="city"?91:64);
  const ramp=metrics[item.key].colors.map(rgb), layout=[];
  for(const {value,hit} of visibleSymbolData(item)){
    if(!valid(value)||(item.key==="gsl"&&value===0))continue;
    const [x,y,depth]=viewPoint(hit.lon,hit.lat);
    if(depth<=.16 || x< -50 || x>width+50 || y< -24 || y>height+35)continue;
    layout.push({x,y,depth,value,hit});
  }
  layout.sort((a,b)=>raised?b.depth-a.depth:b.value-a.value);
  const occupied=new Set();
  for(const {x,y,value,hit} of layout){
    const weight=symbolMeasure(item,value), graded=symbol==="graduated"&&item.key!=="aspect";
    const level=Math.min(3,Math.floor(weight*4));
    const [low,high]=metrics[item.key].range;
    const encoded=graded&&item.key!=="phase"?
      (low+(high-low)*level/3)*(item.scale||1):value;
    const color=colorFor(item,encoded,ramp),tone=`rgb(${color.join(",")})`;
    const radius=2+size*Math.sqrt(graded?(level+1)/4:weight);
    if(raised){
      const world=AtlasMath.world(hit.lon,hit.lat);
      const project=(a,b,z)=>AtlasMath.project(projectView,world[0]+a,world[1]+b,z);
      let polygon;
      if(symbol==="column"){
        const signed=low<0&&high>0, decoded=value/(item.scale||1);
        const extent=signed?clamp(decoded/(decoded<0?-low:high),-1,1)*maxHeight:
          1+weight*(maxHeight-1);
        polygon=drawColumn(project,(3+size*.34)/k,extent/k,color);
      }else polygon=drawDome(project,(2+size*1.48*Math.sqrt(weight))/k,color);
      if(polygon)symbolHits.push({...polygon,hit});
      continue;
    }
    if(symbol==="label"){
      const cell=`${Math.floor(x/44)}/${Math.floor(y/20)}`;
      if(occupied.has(cell))continue;
      occupied.add(cell);
      const title=item.key==="phase"?phases[Math.floor(value/1000)]:fmt(value/(item.scale||1),1);
      painter.font='750 12px "Microsoft YaHei",sans-serif';painter.textAlign="center";painter.textBaseline="middle";
      const w=painter.measureText(title).width/2+5;
      painter.strokeStyle="#fffef7";painter.lineWidth=4;painter.strokeText(title,x,y);
      painter.fillStyle="#223635";painter.fillText(title,x,y);
      symbolHits.push({bounds:[x-w,y-9,x+w,y+9],anchor:[x,y],hit});
      continue;
    }
    const path=new Path2D();
    if(symbol==="square")path.rect(x-radius*.86,y-radius*.86,radius*1.72,radius*1.72);
    else if(symbol==="triangle"){
      path.moveTo(x,y-radius);path.lineTo(x+radius,y+radius*.74);path.lineTo(x-radius,y+radius*.74);path.closePath();
    }else path.arc(x,y,radius,0,2*Math.PI);
    painter.lineJoin="round";
    painter.strokeStyle="#394959b5";painter.lineWidth=symbol==="ring"?4:1.1;painter.stroke(path);
    if(symbol==="ring"){
      painter.strokeStyle=tone;painter.lineWidth=2.2;painter.stroke(path);
    }else{painter.fillStyle=tone;painter.fill(path);}
    symbolHits.push({bounds:[x-radius,y-radius,x+radius,y+radius],anchor:[x,y],paths:[path],hit});
  }
  ctx.drawImage(symbolSurface,0,0,width,height);
}

function paintSymbolFaces(faces,color,anchor){
  const visible=faces.filter(({points})=>points.every(p=>Number.isFinite(p[0]+p[1])&&p[2]>.13));
  if(!visible.length)return null;
  const depth=points=>points.reduce((sum,p)=>sum+p[2],0)/points.length;
  visible.sort((a,b)=>depth(b.points)-depth(a.points));
  const paths=[],bounds=[Infinity,Infinity,-Infinity,-Infinity];
  for(const {points,light} of visible){
    const face=new Path2D();
    points.forEach(([x,y],i)=>{
      face[i?"lineTo":"moveTo"](x,y);
      bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);
      bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],y);
    });
    face.closePath();paths.push(face);
    symbolContext.fillStyle=`rgb(${color.map(value=>clamp(Math.round(value*light),0,255)).join(",")})`;
    symbolContext.fill(face);
    symbolContext.strokeStyle="#30424942";symbolContext.lineWidth=.6;symbolContext.stroke(face);
  }
  return {paths,bounds,anchor:anchor.slice(0,2)};
}

function drawColumn(project,riseWidth,height,color){
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const base=corners.map(([a,b])=>project(a*riseWidth,b*riseWidth,0));
  const top=corners.map(([a,b])=>project(a*riseWidth,b*riseWidth,height));
  const faces=[{points:top,light:1.12},{points:base,light:.78}];
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    faces.push({points:[base[i],base[j],top[j],top[i]],light:[.76,.91,.96,.81][i]});
  }
  return paintSymbolFaces(faces,color,project(0,0,height*.58));
}

function drawDome(project,radius,color){
  const dense=state.scale==="county"||state.scale==="grid";
  const sectors=dense?8:10, bands=dense?2:3, rings=[];
  for(let band=0;band<bands;band++){
    const angle=band*Math.PI/(2*bands);
    rings.push(Array.from({length:sectors},(_,i)=>{
      const azimuth=2*Math.PI*i/sectors, span=radius*Math.cos(angle);
      return project(span*Math.cos(azimuth),span*Math.sin(azimuth),radius*Math.sin(angle));
    }));
  }
  const apex=project(0,0,radius),faces=[];
  for(let b=0;b<bands;b++)for(let i=0;i<sectors;i++){
    const j=(i+1)%sectors, next=rings[b+1];
    const points=next?[rings[b][i],rings[b][j],next[j],next[i]]:[rings[b][i],rings[b][j],apex];
    faces.push({points,light:.80+.10*b+.12*Math.cos((i+.5)*2*Math.PI/sectors+1.6)});
  }
  return paintSymbolFaces(faces,color,project(0,0,radius*.55));
}

function pickSymbol(x,y){
  ctx.save();ctx.resetTransform();
  const entry=symbolHits.findLast(({bounds:b,paths})=>x>=b[0]-2&&x<=b[2]+2&&y>=b[1]-2&&y<=b[3]+2&&
    (!paths||paths.some(path=>ctx.isPointInPath(path,x,y))));
  ctx.restore();
  return entry?.hit;
}

let elevationImage;
function paintElevationBase(context,view){
  if(view.mode!=="2D"||!view.elevationBase||!terrain.heights)return false;
  const {grid:g,heights}=terrain;
  if(!elevationImage){
    elevationImage=document.createElement("canvas");
    const step=Math.max(1,Math.ceil(g.w/740));
    const w=elevationImage.width=Math.ceil(g.w/step);
    const h=elevationImage.height=Math.ceil(g.h/step);
    const painter=elevationImage.getContext("2d"),image=painter.createImageData(w,h);
    const pixels=new Uint32Array(image.data.buffer);
    for(let y=0;y<h;y++){
      const row=Math.min(g.h-1,Math.floor((y+.5)*g.h/h));
      const lat=g.y-(row+.5)*g.dy;
      for(let x=0;x<w;x++){
        const col=Math.min(g.w-1,Math.floor((x+.5)*g.w/w));
        const lon=g.x+(col+.5)*g.dx, cell=indexAt(zoneGrid,lon,lat);
        if(cell<0||!countyRaster[cell])continue;
        const i=row*g.w+col,elev=heights[i];
        const dx=heights[row*g.w+Math.min(g.w-1,col+step)]-heights[row*g.w+Math.max(0,col-step)];
        const dy=heights[Math.min(g.h-1,row+step)*g.w+col]-heights[Math.max(0,row-step)*g.w+col];
        const shade=clamp((dx-dy)/(145*step),-1,1)*29;
        const high=clamp((elev-300)/3900,0,1);
        const red=clamp(Math.round(224-high*45+shade),0,255);
        const green=clamp(Math.round(232-high*61+shade),0,255);
        const blue=clamp(Math.round(211-high*55+shade),0,255);
        pixels[y*w+x]=(255<<24)|(blue<<16)|(green<<8)|red;
      }
    }
    painter.putImageData(image,0,0);
  }
  const [x,y]=viewPoint(g.x,g.y,0);
  context.imageSmoothingEnabled=true;
  context.drawImage(elevationImage,x,y,g.w*g.dx*AtlasMath.fixedX*view.k,g.h*g.dy*view.k);
  return true;
}
