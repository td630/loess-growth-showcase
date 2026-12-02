"use strict";

globalThis.AtlasMath = (() => {
  const rad = Math.PI/180;
  const fixedX = Math.cos(37.5*rad);
  const world = (lon,lat) => [(lon-100)*fixedX,42-lat];
  const geographic = (x,y) => [x/fixedX+100,42-y];
  function project(view,x,y,elevation) {
    const {cx,cy,cz,bearing,pitch,k,width,height,distance,heightScale}=view;
    const cb=Math.cos(bearing),sb=Math.sin(bearing),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const dx=x-cx,dy=y-cy,h=(elevation-cz)*heightScale;
    const side=dx*cb-dy*sb, front=dx*sb+dy*cb;
    const w=1-(front*sp+h*cp)/distance;
    return [width/2+k*side/w,height/2+k*(front*cp-h*sp)/w,w];
  }
  function unproject(view,x,y,elevation) {
    const {cx,cy,cz,bearing,pitch,k,width,height,distance,heightScale}=view;
    const cb=Math.cos(bearing),sb=Math.sin(bearing),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const h=(elevation-cz)*heightScale,u=(x-width/2)/k,v=(y-height/2)/k;
    const denom=cp+v*sp/distance;
    if(denom<=.025) return [NaN,NaN];
    const front=(v*(1-h*cp/distance)+h*sp)/denom;
    const side=u*(1-(front*sp+h*cp)/distance);
    return [cx+side*cb+front*sb,cy-side*sb+front*cb];
  }
  function solarDirection(lat,day,hour) {
    const latitude=lat*rad, angle=(hour-12)*15*rad;
    const dec=23.44*rad*Math.sin((day-81)*2*Math.PI/365.2422);
    return [-Math.cos(dec)*Math.sin(angle),
      Math.sin(latitude)*Math.cos(dec)*Math.cos(angle)-Math.cos(latitude)*Math.sin(dec),
      Math.sin(latitude)*Math.sin(dec)+Math.cos(latitude)*Math.cos(dec)*Math.cos(angle)];
  }
  function rainDensity(value,max) {
    return Math.min(1,Math.max(0,(Number.isFinite(value)?value:0)/max));
  }
  return {fixedX,world,geographic,project,unproject,solarDirection,rainDensity};
})();
