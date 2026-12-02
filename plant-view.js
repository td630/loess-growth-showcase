"use strict";

const plantModels={
  whea:{name:"冬小麦示例",kind:"wheat",stages:[
    [10,10,"播种",0,0],[11,1,"出苗",.23,0],[12,1,"越冬",.25,0],
    [3,5,"返青",.36,0],[4,8,"拔节",.64,0],[5,6,"抽穗",.88,.43],
    [5,25,"灌浆",1,.89],[6,16,"成熟",1,1],[7,1,"收获后",.11,0],
  ]},
  maiz:{name:"玉米示例",kind:"maize",stages:[[5,1,"播种",0,0],[5,13,"出苗",.18,0],[6,12,"拔节",.50,0],[7,16,"抽雄吐丝",.9,.52],[8,17,"灌浆",1,.85],[9,22,"成熟",1,1],[10,6,"收获后",.11,0]]},
  soyb:{name:"大豆示例",kind:"pod",stages:[[5,10,"播种",0,0],[5,25,"出苗",.2,0],[6,20,"分枝",.5,0],[7,17,"开花",.8,.32],[8,12,"结荚",1,.8],[9,20,"成熟",1,1],[10,10,"收获后",.1,0]]},
  bean:{kind:"pod"},grou:{kind:"root"},
  rice:{kind:"rice",stages:[[4,25,"播种",0,0],[5,14,"秧苗",.23,0],[6,12,"分蘖",.51,0],[7,21,"抽穗",.84,.55],[8,20,"灌浆",1,.86],[9,26,"成熟",1,1],[10,15,"收获后",.1,0]]},
  rape:{kind:"flower",stages:[[10,1,"播种",0,0],[11,1,"出苗",.22,0],[1,1,"越冬",.28,0],[3,1,"抽薹",.67,0],[4,2,"开花",.94,.7],[5,5,"结荚",1,1],[6,1,"收获后",.1,0]]},
  sugb:{kind:"root"},sugc:{kind:"maize"},cott:{kind:"cotton"},cass:{kind:"root"},
  toba:{kind:"leaf"},ofib:{kind:"flower"},vege:{kind:"leaf"},
};
const genericStages=[[4,28,"播种",0,0],[5,18,"出苗",.23,0],[6,22,"营养生长",.57,0],[7,24,"器官发育",.89,.54],[9,7,"成熟",1,1],[10,2,"收获后",.13,0]];
const modeledCrops=new Set(["maiz","soyb"]);

function plantExample(code,year,day,local,localDates) {
  const plan=plantModels[code] || {kind:"leaf"};
  const name=plan.name || `${cropCodes.get(code)}示例`;
  if(local && localDates && modeledCrops.has(code)) {
    const labels=code==="maiz"?["季前","出苗","拔节","抽雄吐丝","灌浆成熟","季后"]:
      ["季前","出苗","分枝","开花结荚","鼓粒成熟","季后"];
    const height=[0,.25,.55,.83,1,.11][local.stage];
    const yieldPart=[0,0,0,.55,.94,0][local.stage];
    return {name,kind:plan.kind,height,fruit:yieldPart,stage:labels[local.stage],hot:local.stage,
      entries:labels.map((stage,i)=>({stage,day:localDates[i]})),dry:local.stage===5?1:Math.max(0,(local.p-.73)/.27),
      note:"阶段随所选地区面积加权日均气温的积温推演。"};
  }
  const days=(Date.UTC(year+1,0,1)-Date.UTC(year,0,1))/864e5;
  const entries=(plan.stages || genericStages).map(([month,d,stage,height,fruit])=>
    ({stage,day:dayOfMonth(year,month-1)+d-1,height,fruit}));
  const sorted=entries.toSorted((a,b)=>a.day-b.day);
  const index=sorted.findLastIndex(x=>x.day<=day);
  const cur=sorted.at(index), next=sorted[(index+1)%sorted.length];
  const span=(next.day-cur.day+days)%days || days;
  const unit=clamp(((day-cur.day+days)%days)/span,0,1);
  const goingBack=next.height<cur.height;
  return {name,kind:plan.kind,stage:cur.stage,hot:entries.indexOf(cur),entries,
    height:goingBack?cur.height:cur.height+(next.height-cur.height)*unit*.76,
    fruit:goingBack?cur.fruit:cur.fruit+Math.max(0,next.fruit-cur.fruit)*unit*.65,
    dry:/成熟|收获/.test(cur.stage)?1:/灌浆/.test(cur.stage)?.45:0,
    note:code==="whea"?"冬小麦教学日历。年度汇总包含小麦全部类型。":
      "植株随教学日历变化。点选行政区可查看年度收获面积。"};
}
function botanicalRenderer(canvas) {
  const c=canvas.getContext("2d");
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  let frame=0, target, size=0, fruit=0, dry=0, running=false;
  const decimal=(v)=>Math.round(v*10)/10;
  const mix=(a,b,t)=>`rgb(${a.map((q,i)=>decimal(q+(b[i]-q)*t)).join(",")})`;
  const ellipse=(x,y,a,b,rotation,color)=>{
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,a,b,rotation,0,Math.PI*2);c.fill();
  };
  function stem(x,y,x2,y2,bend,color,width) {
    c.strokeStyle=color;c.lineWidth=width;c.lineCap="round";c.beginPath();
    c.moveTo(x,y);c.quadraticCurveTo(x+bend,(y+y2)/2,x2,y2);c.stroke();
  }
  function leaf(x,y,len,spread,angle,color) {
    c.save();c.translate(x,y);c.rotate(angle);
    c.fillStyle=color;c.beginPath();c.moveTo(0,0);
    c.bezierCurveTo(-spread,-len*.40,-spread*.46,-len*.78,0,-len);
    c.bezierCurveTo(spread*.67,-len*.76,spread*.8,-len*.47,0,0);c.fill();
    c.strokeStyle="#e8edce80";c.lineWidth=.6;c.beginPath();c.moveTo(0,0);c.lineTo(0,-len*.82);c.stroke();
    c.restore();
  }
  function wheatHead(x,y,len,angle,dryness) {
    c.save();c.translate(x,y);c.rotate(angle);
    const gold=mix([129,150,78],[194,140,66],dryness);
    stem(0,0,0,-len,0,gold,1.1);
    for(let i=1;i<=8;i++){
      const yr=-len*i/9, spread=1+4.1*Math.sin(Math.PI*i/9);
      for(const side of [-1,1]){
        c.strokeStyle=mix([162,177,108],[199,159,80],dryness);c.lineWidth=.65;
        c.beginPath();c.moveTo(side*spread*.6,yr);c.lineTo(side*spread*1.7,yr-len*.22);c.stroke();
        ellipse(side*spread*.55,yr,spread*.42,Math.max(1,len*.087),side*.56,mix([168,182,102],[211,164,76],dryness));
      }
    }
    c.restore();
  }
  function details(kind,x,y,h,phase,stemColor,dryness,lean) {
    if(phase<.16) return;
    if(kind==="wheat"){wheatHead(x,y,Math.max(13,h*.29)*Math.min(1,phase*2.4),lean,dryness);return;}
    if(kind==="rice"){
      const fill=mix([159,170,84],[206,163,71],dryness);
      for(const s of [-1,1]){
        c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+s*h*.15,y-h*.26,x+s*h*.25,y+h*.02);
        c.strokeStyle=stemColor;c.lineWidth=1;c.stroke();
        for(let j=1;j<=6;j++) ellipse(x+s*h*.25*j/6,y-h*.16*Math.sin(j*Math.PI/7),1.6,3.1,s*.44,fill);
      }
      return;
    }
    if(kind==="maize"){
      for(let i=-2;i<=2;i++) stem(x,y,x+i*4,y-9-Math.abs(i)*2,i*1.6,"#9f8240",.8);
      if(phase>.43) {
        c.save();c.translate(x-h*.02,y+h*.43);c.rotate(-.39);
        ellipse(0,0,h*.053,h*.152,0,mix([128,152,68],[220,169,66],dryness));
        if(dryness>.2) for(let a=-1;a<2;a++) for(let b=-2;b<=2;b++)
          ellipse(a*h*.023,b*h*.039,h*.013,h*.019,0,"#e4bd68");
        c.restore();
      }
      return;
    }
    if(kind==="pod") {
      if(phase<.42) for(const x0 of [-7,2,8]) ellipse(x+x0,y+4,2.1,2,0,"#e7d8ee");
      else for(const [s,dy] of [[-1,.28],[1,.40],[-1,.52]]) {
        const px=x+s*h*.11, py=y+h*dy;
        ellipse(px,py,h*.079,h*.024,s*.86,mix([140,160,68],[171,125,62],dryness));
        for(let k=-1;k<=1;k++) ellipse(px+k*2.5,py+k*s*2.1,2.1,2.1,0,"#c6ba70");
      }
      return;
    }
    if(kind==="flower" || kind==="cotton") {
      for(const t of [-1,0,1]) {
        const px=x+t*h*.11, py=y+Math.abs(t)*h*.075;
        stem(x,y+h*.17,px,py,t*3,stemColor,1);
        const head=kind==="cotton"?"#fcfcf2":"#eac250";
        for(let k=0;k<5;k++) {
          const a=k*2*Math.PI/5;
          ellipse(px+3.7*Math.sin(a),py+3.7*Math.cos(a),3.4,2.8,a,head);
        }
        ellipse(px,py,2,2,0,"#a68c55");
      }
    }
  }
  function paint(time) {
    frame=0;
    if(!running || !target || canvas.clientWidth<1) return;
    const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(2,devicePixelRatio||1);
    if(canvas.width!==Math.round(w*d) || canvas.height!==Math.round(h*d)) {
      canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
    }
    size+=(target.height-size)*.20;fruit+=(target.fruit-fruit)*.18;dry+=(target.dry-dry)*.17;
    c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);
    const baseline=h*.87;
    const {kind}=target;
    c.fillStyle="#dbc89c";
    c.beginPath();c.moveTo(0,baseline+4);
    c.bezierCurveTo(w*.25,baseline-5,w*.71,baseline+2,w,baseline-2);c.lineTo(w,h);c.lineTo(0,h);c.fill();
    c.lineWidth=1;c.strokeStyle="#ad9e73";c.beginPath();c.moveTo(0,baseline+4);
    c.bezierCurveTo(w*.25,baseline-5,w*.71,baseline+2,w,baseline-2);c.stroke();
    for(let j=0;j<19;j++){
      const x=(j*37.3+15)%w, y=baseline+7+(j*5%12);
      ellipse(x,y,.85+(j%3)*.38,.75,.17,"#bca57a7c");
    }
    const stems=kind==="wheat" || kind==="rice"?5:kind==="maize"?2:3;
    const color=mix([63,113,61],[142,111,51],dry);
    const headroom=h*.64;
    for(let i=0;i<stems;i++){
      const side = stems>1 ? 2*i/(stems-1)-1 : 0;
      const sway=reduced.matches?0:Math.sin(time/850+i*.83)*2;
      const root=w*.54+side*w*.1;
      const len=Math.max(0,size*headroom*(1-Math.abs(side)*.22+(i%2)*.04));
      const topX=root+side*(17+len*.12)+sway*size, topY=baseline-len;
      if(len<4) {
        if(i%2===0) ellipse(root,baseline+2,3.6,1.75,.24,"#9e753d");
        continue;
      }
      if(kind==="root"&&fruit>.30) ellipse(root,baseline+5,Math.min(10,len*.10)*fruit,7*fruit,.12,dry>.55?"#be875e":"#934966");
      stem(root,baseline,topX,topY,side*6,color,len*.025+1.05);
      const nLeaves=Math.min(5,Math.max(1,Math.floor(len/18)));
      for(let k=0;k<nLeaves;k++){
        const v=(k+1)/(nLeaves+2), dir=(i+k)%2===0?1:-1;
        const fromX=root+(topX-root)*v, fromY=baseline-len*v;
        const broad=["pod","leaf","cotton","root","flower"].includes(kind);
        const length=len*(broad?.29:.39)*(1-v*.32);
        const green=mix(k%2===0?[90,143,72]:[111,157,83],[191,151,73],dry);
        leaf(fromX,fromY,length,length*(broad?.46:.21),dir*(broad?1.02:.73),green);
        if(kind==="pod" && len>32) leaf(fromX,fromY,length*.75,length*.33,dir*.38,green);
      }
      details(kind,topX,topY,len,fruit,color,dry,side*.11);
    }
    if(running && (!reduced.matches || Math.abs(target.height-size)>.003)) frame=requestAnimationFrame(paint);
  }
  return {
    draw(model) {
      if(target?.kind!==model.kind){size=model.height;fruit=model.fruit;dry=model.dry;}
      target=model;running=true;
      if(!frame) frame=requestAnimationFrame(paint);
    },
    stop(){running=false;if(frame){cancelAnimationFrame(frame);frame=0;}},
  };
}
