"use strict";

const plantModels={
  whea:{name:"冬小麦示例",kind:"wheat",stages:[
    [10,10,"播种",0,0],[11,1,"出苗",.23,0],[12,1,"越冬",.25,0],
    [3,5,"返青",.36,0],[4,8,"拔节",.64,0],[5,6,"抽穗",.88,.43],
    [5,25,"灌浆",1,.89],[6,16,"成熟",1,1],[7,1,"收获后",.11,0],
  ]},
  maiz:{name:"玉米示例",kind:"maize",stages:[[5,1,"播种",0,0],[5,13,"出苗",.18,0],[6,12,"拔节",.50,0],[7,16,"抽雄吐丝",.9,.52],[8,17,"灌浆",1,.85],[9,22,"成熟",1,1],[10,6,"收获后",.11,0]]},
  soyb:{name:"大豆示例",kind:"pod",stages:[[5,10,"播种",0,0],[5,25,"出苗",.2,0],[6,20,"分枝",.5,0],[7,17,"开花",.8,.32],[8,12,"结荚",1,.8],[9,20,"成熟",1,1],[10,10,"收获后",.1,0]]},
  bean:{kind:"pod",name:"菜豆示例"},grou:{kind:"root"},
  rice:{kind:"rice",stages:[[4,25,"播种",0,0],[5,14,"秧苗",.23,0],[6,12,"分蘖",.51,0],[7,21,"抽穗",.84,.55],[8,20,"灌浆",1,.86],[9,26,"成熟",1,1],[10,15,"收获后",.1,0]]},
  rape:{kind:"flower",stages:[[10,1,"播种",0,0],[11,1,"出苗",.22,0],[1,1,"越冬",.28,0],[3,1,"抽薹",.67,0],[4,2,"开花",.94,.7],[5,5,"结荚",1,1],[6,1,"收获后",.1,0]]},
  sugb:{kind:"root"},sugc:{kind:"maize"},cott:{kind:"cotton"},cass:{kind:"root"},
  toba:{kind:"leaf"},ofib:{kind:"flower",name:"亚麻示例"},vege:{kind:"leaf",name:"大白菜示例"},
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
    return {code,name,kind:plan.kind,height,fruit:yieldPart,stage:labels[local.stage],hot:local.stage,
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
  return {code,name,kind:plan.kind,stage:cur.stage,hot:entries.indexOf(cur),entries,
    height:goingBack?cur.height:cur.height+(next.height-cur.height)*unit*.76,
    fruit:goingBack?cur.fruit:cur.fruit+Math.max(0,next.fruit-cur.fruit)*unit*.65,
    dry:/成熟|收获/.test(cur.stage)?1:/灌浆/.test(cur.stage)?.45:0,
    note:code==="whea"?"冬小麦教学日历。年度汇总包含小麦全部类型。":
      "植株随教学日历变化。点选行政区可查看年度收获面积。"};
}
function botanicalIllustration(canvas) {
  const c=canvas.getContext("2d");
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const natural={green:[[45,81,35],[96,134,52],[171,187,88]],dry:[[91,70,30],[164,122,57],[216,165,83]]};
  let frame=0, target, visible=false, size=0, fruit=0, dry=0;
  const blend=(a,b,t)=>`rgb(${a.map((channel,i)=>Math.round(channel+(b[i]-channel)*t)).join(",")})`;
  const palette=amount=>natural.green.map((channels,i)=>blend(channels,natural.dry[i],amount));

  function stroke(color,width,trace) {
    c.beginPath();trace();
    c.strokeStyle=color;c.lineWidth=width;c.lineCap="round";c.stroke();
  }
  function spot(x,y,rx,ry,angle,color) {
    c.beginPath();c.ellipse(x,y,rx,ry,angle,0,2*Math.PI);c.fillStyle=color;c.fill();
  }
  function form(x,y,rx,ry,angle,light,dark) {
    c.save();c.translate(x,y);c.rotate(angle);
    const fill=c.createLinearGradient(-rx,-ry,rx,ry);
    fill.addColorStop(0,light);fill.addColorStop(.76,dark);
    spot(0,0,rx,ry,0,fill);c.restore();
  }
  function branch(x,y,x2,y2,bow,width,colors) {
    const control=(x+x2)/2+bow,mid=(y+y2)/2;
    stroke(colors[0],width,()=>{c.moveTo(x,y);c.quadraticCurveTo(control,mid,x2,y2);});
    if(width>1.4)stroke(colors[2],width*.20,()=>{
      c.moveTo(x-width*.18,y);c.quadraticCurveTo(control-width*.18,mid,x2-width*.10,y2);
    });
  }
  function blade(x,y,dx,dy,halfWidth,colors,{bow=0,broad=false,teeth=false}={}) {
    const len=Math.hypot(dx,dy);
    if(len<1 || halfWidth<.2)return;
    c.save();c.translate(x,y);c.rotate(Math.atan2(dx,-dy));
    const fill=c.createLinearGradient(-halfWidth,0,halfWidth,0);
    fill.addColorStop(0,colors[0]);fill.addColorStop(.42,colors[1]);
    fill.addColorStop(.56,colors[2]);fill.addColorStop(1,colors[0]);
    c.fillStyle=fill;c.beginPath();c.moveTo(0,0);
    if(teeth){
      for(const side of [-1,1]){
        for(let k=0;k<=12;k++){
          const t=(side<0?k:12-k)/12;
          const width=Math.sin(Math.PI*t)**.72*halfWidth*(k%2===0?1:.83);
          c.lineTo(side*width+bow*Math.sin(Math.PI*t),-len*t);
        }
      }
    }else{
      c.bezierCurveTo(bow-halfWidth*1.35,-len*(broad?.20:.32),bow-halfWidth,-len*.71,0,-len);
      c.bezierCurveTo(bow+halfWidth,-len*.79,bow+halfWidth*1.30,-len*.22,0,0);
    }
    c.closePath();c.fill();
    c.globalAlpha=.68;
    stroke(colors[2],broad?.78:.47,()=>{
      c.moveTo(0,0);c.quadraticCurveTo(bow*1.65,-len*.47,0,-len*.96);
    });
    if(halfWidth>2){
      for(let i=2;i<8;i++)for(const side of [-1,1]){
        const t=i/10, y=-len*t, curve=bow*4*t*(1-t)*.83;
        const spread=side*halfWidth*Math.sin(Math.PI*t)*.72;
        stroke(colors[2],.46,()=>{
          c.moveTo(curve,y);c.quadraticCurveTo(curve+spread*.65,y-len*.05,curve+spread,y-len*(broad?.11:.20));
        });
      }
    }
    c.restore();
  }
  function flower(x,y,r,petals,light,dark,center) {
    for(let i=0;i<petals;i++){
      const angle=i/petals*2*Math.PI;
      form(x+Math.sin(angle)*r*.74,y+Math.cos(angle)*r*.74,r*.47,r*.75,-angle,light,dark);
    }
    spot(x,y,r*.38,r*.34,0,center);
  }
  function grain(x,y,length,width,angle,ripeness){
    form(x,y,width,length,angle,blend([192,188,104],[238,201,123],ripeness),
      blend([90,113,48],[161,105,46],ripeness));
  }
  function cereal(code,h,part,colors,ripe) {
    const isRice=code==="rice";
    const shoots=h<38?3:isRice?7:6;
    for(let i=0;i<shoots;i++){
      const side=(i/(shoots-1)-.5)*2;
      const base=side*(9+9*h/120), x=side*(13+14*h/120);
      const y=-h*(.85-.18*Math.abs(side)+.13*(i%3)/2);
      branch(base,1,x,y,-side*4,Math.max(.8,h*.015),colors);
      for(const [level,direction] of [[.21,-1],[.43,1],[.68,-1]]){
        if(h<28&&level>.44)continue;
        const sign=direction*(i%2===0?1:-1);
        blade(base+(x-base)*level,y*level,sign*h*(isRice?.31:.25),-h*(.26-level*.13),
          h*(isRice?.014:.018),colors,{bow:sign*h*.025});
      }
      if(part<.22)continue;
      const strength=Math.min(1,(part-.15)*2.25);
      if(isRice){
        const tipX=x+(i%2===0?1:-1)*h*.18, neckY=y-h*.105;
        branch(x,y,tipX,neckY,h*.09,1.2,colors);
        for(let k=1;k<=8;k++){
          const t=k/9, twig=x+(tipX-x)*t, twigY=y+(neckY-y)*t-h*.071*Math.sin(Math.PI*t);
          const side=k%2===0?1:-1, tx=twig+side*h*.049*strength,ty=twigY+h*.104*strength;
          branch(twig,twigY,tx,ty,side*.6,.66,colors);
          grain(tx,ty,Math.max(.9,h*.025*strength),Math.max(.35,h*.009*strength),side*.40,ripe);
        }
      }else{
        const len=h*.27*strength;
        branch(x,y,x-1,y-len,0,1.2,colors);
        for(let k=1;k<=8;k++)for(const side of [-1,1]){
          const t=k/9, px=x+side*(1+Math.sin(Math.PI*t)*len*.115),py=y-len*t;
          grain(px,py,Math.max(.9,len*.14),Math.max(.4,len*.072),side*.43,ripe);
          stroke(ripe>.28?"#ae834a":"#8f995e",.42,()=>{
            c.moveTo(px,py);c.lineTo(px+side*len*.16,py-len*.45);
          });
        }
      }
    }
  }
  function cane(code,h,part,colors,ripe) {
    const sugar=code==="sugc";
    const count=sugar&&h>30?4:1;
    for(let i=0;i<count;i++){
      const side=count===1?0:(i/(count-1)-.5)*2;
      const x=side*29,y=-h*(1-Math.abs(side)*.20), top=x+side*10;
      branch(x,0,top,y,side*5,Math.max(1.4,h*(sugar?.043:.036)),colors);
      const nodes=h<30?3:7;
      for(let n=1;n<=nodes;n++){
        const t=n/(nodes+1), at=x+(top-x)*t, y0=y*t;
        const sign=n%2===0?1:-1, reach=h*(sugar?.43:.38)*(1-t*.43);
        stroke(colors[0],.86,()=>{c.moveTo(at-h*.022,y0);c.lineTo(at+h*.022,y0-.5);});
        blade(at,y0,sign*reach,-h*(.10+.07*t),h*(sugar?.022:.050)*(1-t*.29),
          colors,{bow:-sign*reach*.28});
      }
      if(sugar || part<.2)continue;
      for(let j=-3;j<=3;j++){
        const ex=top+j*h*.046,ey=y-h*(.095+.081*(1-Math.abs(j)/4));
        branch(top,y,ex,ey,j*.37,.77,colors);
        for(let a=1;a<=4;a++)grain(top+(ex-top)*a/4,y+(ey-y)*a/4,1.3,.50,-j*.10,.65);
      }
      if(part<.38)continue;
      const maturity=Math.min(1,part*1.12),dy=-h*.48;
      c.save();c.translate(x+4,dy);c.rotate(.31);
      form(0,-h*.05,h*.045*maturity,h*.124*maturity,.03,ripe>.5?"#e8c36e":"#a7bb66",colors[0]);
      blade(0,h*.035,-h*.052,-h*.192,h*.025,colors,{bow:h*.01});
      blade(1,h*.026,h*.06,-h*.169,h*.023,colors);
      const silk=ripe>.35?"#855027":"#cfab67";
      for(let strand=0;strand<6;strand++){
        const end=-h*.17-strand*.74;
        stroke(silk,.56,()=>{c.moveTo(0,-h*.137);c.quadraticCurveTo(strand-2,end-3,strand*1.55,end);});
      }
      c.restore();
    }
  }
  function legumes(code,h,part,colors,ripe) {
    const peanut=code==="grou",bean=code==="bean";
    const stems=peanut?5:3;
    for(let i=0;i<stems;i++){
      const direction=i%2===0?1:-1, root=(i-1.5)*5;
      const y=-h*(peanut?.46:.76)*(1-i*.095), x=(i===0?4:direction*(20+i*5))*h/105;
      branch(root,0,x,y,-direction*6,h*.014+1,colors);
      for(let j=1;j<5;j++){
        const level=j/5, sign=j%2===0?direction:-direction;
        const stemX=root+(x-root)*level,py=y*level;
        const bx=stemX+sign*h*(peanut?.25:.17)*(1-level*.42), by=py-h*.10;
        branch(stemX,py,bx,by,sign*3,1,colors);
        const leafSize=h*(peanut?.15:.226)*(1-level*.42);
        const offsets=peanut?[[-1,-.4],[1,-.4],[-.63,-1.05],[.63,-1.05]]:
          [[-.92,-.40],[.92,-.40],[.08,-1.09]];
        for(const [dx,dy] of offsets)blade(bx,by,dx*leafSize,dy*leafSize,leafSize*(bean?.37:.42),colors,{broad:true});
        if(part>.16&&j>1){
          if(part<.54 || peanut)flower(bx,by+4,peanut?2.6:2.2,5,
            peanut?"#ffda65":"#eee0f4",peanut?"#d8a332":"#a880b0","#f5deb1");
          else {
            const length=h*(bean?.157:.098)*part;
            c.save();c.translate(bx,by+3);c.rotate(sign*.35);
            form(0,length*.54,length*.22,length*.68,-.22,ripe>.45?"#c09b60":"#a6be6d",colors[0]);
            for(let n=1;n<=3;n++)spot(-.5,n*length/4,length*.13,length*.14,0,
              ripe>.45?"#e4c1788c":"#d6de9c76");
            c.restore();
          }
        }
      }
    }
    if(peanut && part>.42){
      for(let i=-2;i<=2;i++){
        const x=i*h*.14,y=10+Math.abs(i)*2;
        branch(i*2,-h*.11,x,y,i*1.9,.8,["#9a8463","#af9873","#dcc3a0"]);
        form(x,y,3.2,5.6*part,i*.28,"#ebc78b","#9f7640");
        spot(x,y,1.8,1.35,i*.28,"#e6bf7c");
      }
    }
  }
  function branched(code,h,part,colors,ripe) {
    const cotton=code==="cott",canola=code==="rape",flax=code==="ofib";
    const crown=-h*.96;
    branch(0,0,-3,crown,-3,h*.022+1,colors);
    for(let n=1;n<=6;n++){
      const level=n/7,side=n%2===0?-1:1, y=crown*level;
      const x=side*h*(flax?.13:.35)*(1-level*.48), tipY=y-h*(flax?.26:.14);
      branch(0,y,x,tipY,side*3,.9+h*.007,colors);
      if(cotton){
        for(const [dx,dy] of [[-.64,.52],[.62,.52],[-.9,-.24],[.9,-.24],[0,-1.07]]){
          blade(x,tipY,dx*h*.17,dy*h*.17,h*.047,colors,{broad:true,teeth:true});
        }
      }else{
        blade(0,y,x*.86,tipY-y,h*(flax?.009:.042),colors,{broad:!flax,teeth:canola});
        if(!flax)blade(x,tipY,x*.33,-h*.13,h*.024,colors);
      }
      if(part<.16 || n<2)continue;
      const px=x*1.10,py=tipY-h*.10;
      branch(x,tipY,px,py,side*1.5,.72,colors);
      if(cotton && part>.58){
        for(const sign of [-1,1])blade(px,py+4,sign*6,-7,2,colors,{teeth:true});
        for(const [ox,oy] of [[-3,0],[3,-1],[0,-4],[-1,1]])form(px+ox,py+oy,4.1,4.8,.18,"#fffdf2","#c9cdbb");
      }else if(canola && part>.64){
        for(let j=0;j<4;j++){
          const shift=j%2===0?1:-1,cy=py+j*3.4;
          branch(px,cy,px+shift*9,cy-10,shift*3,1.1,colors);
          spot(px+shift*9,cy-10,.75,.9,0,colors[2]);
        }
      }else if(flax && part>.68){
        form(px,py,2.5,3.0,-.1,"#d8b77a","#8e7045");
      }else{
        const pale=cotton?"#fff9dc":canola?"#ffde58":"#b0c6fc";
        const shade=cotton?"#ddbaa1":canola?"#dd941b":"#617dc1";
        flower(px,py,cotton?4.7:canola?2.05:2.75,canola?4:5,pale,shade,"#bf8a42");
        if(canola)for(let j=-1;j<=1;j++)flower(px+j*3.4,py-5-Math.abs(j),2.3,4,pale,shade,"#c99534");
      }
    }
  }
  function roots(code,h,part,colors) {
    const cassava=code==="cass";
    if(part>.32){
      if(cassava){
        for(let i=-2;i<=2;i++){
          const angle=-i*.31;
          form(i*6,7+part*5,3.6*part,13.5*part,angle,"#e6c18d","#9c6039");
        }
      }else {
        c.save();c.scale(part,part);
        const root=c.createLinearGradient(-11,0,11,12);
        root.addColorStop(0,"#eae0bb");root.addColorStop(.42,"#f9f0d1");root.addColorStop(1,"#b39a68");
        c.fillStyle=root;c.beginPath();c.moveTo(-6,-1);
        c.bezierCurveTo(-16,5,-9,15,1,26);
        c.bezierCurveTo(2,17,16,12,9,2);
        c.quadraticCurveTo(3,-2,-6,-1);c.fill();
        stroke("#92795b",.62,()=>{c.moveTo(1,24);c.quadraticCurveTo(2,27,0,30);});
        c.restore();
      }
    }
    if(cassava){
      branch(0,0,-2,-h*.83,-5,Math.max(1.4,h*.031),colors);
      for(let n=1;n<=5;n++){
        const side=n%2===0?1:-1, x=side*h*.32*(1-n/11), y=-h*n*.14;
        branch(0,y,x,y-10,side*1.8,.95,colors);
        for(let k=-3;k<=3;k++){
          const a=k*.49;
          blade(x,y-10,Math.sin(a)*h*.23,-Math.cos(a)*h*.23,h*.018,colors,{bow:k*.21});
        }
      }
    }else{
      for(let i=0;i<9;i++){
        const angle=(i-4)*.267, length=h*(.46-.036*Math.abs(i));
        const x=Math.sin(angle)*length*.83,y=-Math.cos(angle)*length*.66;
        branch(0,0,x,y,x*.13,1.5,["#66774a","#8c9f62","#b4ba7b"]);
        blade(x,y,Math.sin(angle)*length,-Math.cos(angle)*length,length*.34,colors,{broad:true,teeth:true});
      }
    }
  }
  function greens(code,h,part,colors) {
    if(code==="toba"){
      branch(0,0,2,-h*.85,3,h*.026+1,colors);
      for(let k=1;k<=8;k++){
        const t=k/10,side=k%2===0?1:-1;
        blade(1,-h*t,side*h*.41*(1-t*.57),-h*.15,h*.09*(1-t*.52),colors,{broad:true,bow:side*h*.027});
      }
      if(part>.18)for(let j=-3;j<=3;j++){
        const x=j*h*.042,y=-h*(.91+.06*(1-Math.abs(j)/3));
        branch(2,-h*.82,x,y,j*.52,.8,colors);
        flower(x,y,2.5,5,"#f7cab3","#c38590","#fff2c7");
      }
    }else{
      for(let i=0;i<13;i++){
        const side=i%2===0?-1:1, age=i/12, x=side*h*(.49-.36*age);
        const y=-h*(.17+age*.31);
        blade(0,-age*h*.064,x,y,h*(.17-.07*age),colors,{bow:side*h*.035,broad:true,teeth:i<8});
      }
    }
  }
  function ground(w,h,baseline,code) {
    const wet=code==="rice"&&target.stage!=="收获后";
    const earth=c.createLinearGradient(0,baseline,0,h);
    earth.addColorStop(0,wet?"#b1b6a5":"#cdb895");earth.addColorStop(1,wet?"#e4ddd0":"#9d7d59");
    c.fillStyle=earth;c.beginPath();c.moveTo(0,baseline+2);
    c.bezierCurveTo(w*.31,baseline-4,w*.80,baseline+2,w,baseline-3);c.lineTo(w,h);c.lineTo(0,h);c.fill();
    for(let i=0;i<34;i++){
      const x=(i*33.77+9)%w,y=baseline+5+(i*7%Math.max(1,h-baseline-4));
      spot(x,y,wet?2.7+(i%3)*1.2:.55+(i%4)*.33,.48,.13,
        i%3===0?"#f2e7c276":"#8c6b4659");
    }
  }

  function redraw() {
    if(!frame&&visible)frame=requestAnimationFrame(paint);
  }
  function paint() {
    frame=0;
    if(!visible||!target||canvas.clientWidth<1||canvas.clientHeight<1)return;
    const w=canvas.clientWidth,h=canvas.clientHeight,d=Math.min(2,devicePixelRatio||1);
    if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
      canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
    }
    const step=(value,next)=>reduced.matches||Math.abs(value-next)<.004?next:value+(next-value)*.28;
    size=step(size,target.height);fruit=step(fruit,target.fruit);dry=step(dry,target.dry);
    c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);
    const code=target.code;
    const belowGround=["grou","cass","sugb"].includes(code)&&fruit>.30;
    const baseline=h*(belowGround?.77:.87);
    ground(w,h,baseline,code);
    c.save();c.translate(w*.55,baseline);
    const zoom=Math.min(h/182,w/190);
    c.scale(zoom,zoom);
    const plantHeight=size*118;
    const shades=palette(dry*(["vege","sugc","cass","sugb","toba"].includes(code)?.26:1));
    if(target.stage==="收获后"||target.stage==="季后"){
      for(let i=-4;i<=4;i++){
        const x=i*7;
        branch(x,1,x+i*.75,-3-(i+4)%4*2,0,1.4,palette(1));
      }
    }else if(target.stage==="播种"){
      for(let i=-2;i<=2;i++)grain(i*10,3+Math.abs(i),3,.95,i*.29,.90);
    }else if(plantHeight>1&&target.stage!=="季前"){
      if(code==="whea"||code==="rice")cereal(code,plantHeight,fruit,shades,dry);
      else if(code==="maiz"||code==="sugc")cane(code,plantHeight,fruit,shades,dry);
      else if(code==="soyb"||code==="bean"||code==="grou")legumes(code,plantHeight,fruit,shades,dry);
      else if(code==="cott"||code==="rape"||code==="ofib")branched(code,plantHeight,fruit,shades,dry);
      else if(code==="cass"||code==="sugb")roots(code,plantHeight,fruit,shades);
      else greens(code,plantHeight,fruit,shades);
    }
    c.restore();
    if(size!==target.height||fruit!==target.fruit||dry!==target.dry)redraw();
  }

  new ResizeObserver(redraw).observe(canvas);
  return {
    draw(model) {
      if(target?.code!==model.code||!visible){size=model.height;fruit=model.fruit;dry=model.dry;}
      const hasChanged=!visible||target?.code!==model.code||target?.height!==model.height||
        target?.fruit!==model.fruit||target?.dry!==model.dry||target?.stage!==model.stage;
      target=model;visible=true;
      if(hasChanged)redraw();
    },
    stop(){visible=false;if(frame){cancelAnimationFrame(frame);frame=0;}},
  };
}

// The sheet contains four developmental views in each crop row.
const photoRows={whea:0,maiz:1,soyb:2,rice:3};

function photoStage(model){
  if(photoRows[model.code]===undefined || /播种|季前|季后|收获后/.test(model.stage))return null;
  if(model.stage==="成熟")return 3;
  if(/灌浆|鼓粒/.test(model.stage))return model.dry>=.65?3:2;
  if(/抽穗|抽雄|开花|结荚/.test(model.stage))return 2;
  if(/拔节|分枝|分蘖/.test(model.stage))return 1;
  return 0;
}

function botanicalRenderer(canvas){
  const c=canvas.getContext("2d"), illustration=botanicalIllustration(canvas);
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  let model, sheet, request=0, photoCode, position=0;

  function queue(){
    if(!request)request=requestAnimationFrame(paint);
  }
  function paint(){
    request=0;
    if(!model||!canvas.clientWidth||!canvas.clientHeight)return;
    const goal=photoStage(model);
    if(goal===null||!sheet?.naturalWidth)return;
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio||1);
    const width=Math.round(w*dpr), height=Math.round(h*dpr);
    if(canvas.width!==width||canvas.height!==height){
      canvas.width=width;canvas.height=height;
    }
    if(photoCode!==model.code||reduced.matches||Math.abs(goal-position)<.02)position=goal;
    else position+=(goal-position)*.37;
    photoCode=model.code;

    const cell=sheet.naturalWidth/4, span=cell-4, top=photoRows[photoCode]*cell+2;
    const side=Math.min(w,h), left=(w-side)/2, low=Math.floor(position);
    c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
    function paintCell(col,alpha){
      const x=col*cell+2;
      c.globalAlpha=alpha;
      // Continue the studio backdrop at either side so plant proportions stay natural.
      if(left>0){
        const strip=Math.min(26,span*left/side), soil=span*.90, ground=h*.90;
        c.drawImage(sheet,x,top+5,8,8,0,0,left,ground);
        c.drawImage(sheet,x+span-8,top+5,8,8,left+side,0,left,ground);
        c.drawImage(sheet,x,top+soil,strip,span-soil,0,ground,left,h-ground);
        c.drawImage(sheet,x+span-strip,top+soil,strip,span-soil,left+side,ground,left,h-ground);
      }
      c.drawImage(sheet,x,top,span,span,left,0,side,h);
    }
    paintCell(low,1);
    if(position>low)paintCell(low+1,position-low);
    c.globalAlpha=1;
    if(position!==goal)queue();
  }
  function draw(next){
    model=next;
    if(photoStage(model)!==null){
      if(!sheet){
        sheet=new Image();
        sheet.onload=()=>{if(model)draw(model);};
        sheet.src="crop-stage-photos.webp";
      }
      if(sheet.naturalWidth){
        illustration.stop();
        queue();
        return;
      }
    }
    photoCode=null;
    illustration.draw(model);
  }
  new ResizeObserver(()=>{
    if(model&&sheet?.naturalWidth&&photoStage(model)!==null)queue();
  }).observe(canvas);
  return {
    draw,
    stop(){
      illustration.stop();
      model=null;photoCode=null;
      if(request){cancelAnimationFrame(request);request=0;}
    },
  };
}
