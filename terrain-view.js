"use strict";

function createTerrainSurface(canvas,terrain,mask,season,compact=false) {
  const gl=canvas.getContext("webgl2",{alpha:true,antialias:!compact,depth:true,premultipliedAlpha:false});
  if(!gl) return null;
  const vertex=`#version 300 es
  precision highp float; precision highp isampler2D;
  in vec2 vertex;
  uniform isampler2D elev;
  uniform vec4 dem,tileBounds;
  uniform vec4 camera, projection;
  uniform vec2 rotation, tilt, viewport;
  out vec2 geo;
  float heightAt(vec2 xy){
    vec2 pt=(xy-dem.xy)/dem.zw*vec2(textureSize(elev,0))-0.5;
    ivec2 maxAt=textureSize(elev,0)-1;
    ivec2 i=ivec2(floor(pt));vec2 f=fract(pt);
    float a=float(texelFetch(elev,clamp(i,ivec2(0),maxAt),0).r);
    float b=float(texelFetch(elev,clamp(i+ivec2(1,0),ivec2(0),maxAt),0).r);
    float c=float(texelFetch(elev,clamp(i+ivec2(0,1),ivec2(0),maxAt),0).r);
    float d=float(texelFetch(elev,clamp(i+ivec2(1,1),ivec2(0),maxAt),0).r);
    return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
  }
  void main(){
    geo=tileBounds.xy+vertex*tileBounds.zw;
    vec2 world=vec2((geo.x-100.0)*projection.w,42.0-geo.y)-camera.xy;
    float z=(heightAt(geo)-camera.z)*projection.x;
    float side=world.x*rotation.x-world.y*rotation.y;
    float front=world.x*rotation.y+world.y*rotation.x;
    float w=1.0-(front*tilt.y+z*tilt.x)/projection.y;
    vec2 p=vec2(2.0*camera.w*side/viewport.x,-2.0*camera.w*(front*tilt.x-z*tilt.y)/viewport.y);
    gl_Position=vec4(p,0.83*w-0.20,w);
  }`;
  const fragment=`#version 300 es
  precision highp float; precision highp isampler2D; precision highp usampler2D;
  in vec2 geo; out vec4 outColor;
  uniform isampler2D elev, dataTex, sunshine;
  uniform usampler2D areas;
  uniform vec4 dem, zone, layerBox, solarBox;
  uniform vec2 range;
  uniform vec3 ramp[6], direction;
  uniform int steps, type, byArea, solarArea, lightMode, pick, showGrid;
  uniform float reliefStyle;
  bool inside(vec2 p){return all(greaterThanEqual(p,vec2(0)))&&all(lessThan(p,vec2(1)));}
  vec3 palette(float p){
    float f=float(steps-1)*clamp(p,0.0,1.0);
    int i=min(int(f),steps-2);
    return mix(ramp[i],ramp[i+1],f-float(i));
  }
  void main(){
    vec2 zoneUV=(geo-zone.xy)/zone.zw;
    ivec2 bounds=textureSize(areas,0);
    ivec2 cell=ivec2(zoneUV*vec2(bounds));
    uint area=inside(zoneUV)?texelFetch(areas,cell,0).r:0u;
    if(area==0u){discard;}
    vec2 uv=(geo-layerBox.xy)/layerBox.zw;
    if(pick>0){
      uint i=uint(cell.y*bounds.x+cell.x+1);
      if(pick==2 && byArea==0){
        if(!inside(uv)){discard;}
        ivec2 dimensions=textureSize(dataTex,0);
        ivec2 pixel=ivec2(uv*vec2(dimensions));
        i=uint(pixel.y*dimensions.x+pixel.x+1);
      }
      outColor=vec4(float(i&255u),float((i>>8u)&255u),float((i>>16u)&255u),255.0)/255.0;
      return;
    }
    int v=-32768;
    if(byArea==1) v=texelFetch(dataTex,ivec2(int(area),0),0).r;
    else if(inside(uv)) v=texture(dataTex,uv).r;
    vec2 demUV=(geo-dem.xy)/dem.zw;
    vec2 delta=1.0/vec2(textureSize(elev,0));
    float dx=float(texture(elev,demUV+vec2(delta.x,0)).r)-float(texture(elev,demUV-vec2(delta.x,0)).r);
    float dy=float(texture(elev,demUV+vec2(0,delta.y)).r)-float(texture(elev,demUV-vec2(0,delta.y)).r);
    vec3 normal=normalize(vec3(dx/(dem.z*delta.x*-176800.0),dy/(dem.w*delta.y*222400.0),1.0));
    vec3 hue=vec3(0.91,0.89,0.83);
    float alpha=1.0;
    if(v==-32768 || (type==2 && v==0)){
      hue=vec3(0.82,0.82,0.80);alpha=0.82;
    }else if(type==1){
      int i=v/1000;
      hue=ramp[i];
      alpha=0.40+0.60*float(v-i*1000)/999.0;
    }else{
      hue=palette((float(v)-range.x)/(range.y-range.x));alpha=1.0;
    }
    vec3 displayNormal=normalize(vec3(normal.xy*reliefStyle,normal.z));
    float shade=clamp(dot(displayNormal,normalize(vec3(-0.52,-0.44,0.78))),0.0,1.0);
    if(lightMode==1){
      vec2 suv=(geo-solarBox.xy)/solarBox.zw;
      int sr=-32768;
      if(solarArea==1) sr=texelFetch(sunshine,ivec2(int(area),0),0).r;
      else if(inside(suv)) sr=texture(sunshine,suv).r;
      float energy=sr<0?0.0:float(sr)/2900.0;
      float illumination=max(0.0,dot(normal,direction))*clamp(energy,0.0,1.2);
      hue=mix(hue*(0.86+0.12*shade),vec3(1.0,0.86,0.58),0.33*illumination);
      hue*=0.91+0.19*illumination;
    }else{
      hue*=0.53+0.55*shade;
    }
    if(showGrid==1 && inside(uv) && area>0u){
      vec2 px=uv*vec2(textureSize(dataTex,0));
      vec2 distance=min(fract(px),1.0-fract(px));
      float visible=1.0-smoothstep(0.0,0.047,min(distance.x,distance.y));
      hue=mix(hue,vec3(.24,.25,.31),0.28*visible);
    }
    outColor=vec4(hue,alpha);
  }`;

  function compile(type,source) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }
  const program=gl.createProgram();
  gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));
  gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const u=name=>gl.getUniformLocation(program,name);
  const uniforms=Object.fromEntries(["dem","zone","tileBounds","camera","projection","rotation","tilt","viewport","layerBox","solarBox",
    "range","ramp[0]","direction","steps","type","byArea","solarArea","lightMode","pick","showGrid","reliefStyle"].map(name=>[name,u(name)]));
  const gridX=compact?128:244,gridY=compact?104:200,vertexCount=(gridX+1)*(gridY+1);
  const vertices=new Float32Array(vertexCount*2);
  const indices=new Uint16Array(gridX*gridY*6);
  let offset=0;
  for(let y=0;y<=gridY;y++) for(let x=0;x<=gridX;x++){
    const i=y*(gridX+1)+x;
    vertices[i*2]=x/gridX;vertices[i*2+1]=y/gridY;
    if(x<gridX && y<gridY){
      const bottom=i+gridX+1;
      indices.set([i,i+1,bottom,i+1,bottom+1,bottom],offset);
      offset+=6;
    }
  }
  const vao=gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
  const coord=gl.getAttribLocation(program,"vertex");
  gl.enableVertexAttribArray(coord);gl.vertexAttribPointer(coord,2,gl.FLOAT,false,0,0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
  gl.enable(gl.DEPTH_TEST);
  gl.disable(gl.DITHER);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);

  function texture(name,index,unsigned=false) {
    const id=gl.createTexture();
    gl.uniform1i(u(name),index);
    const bind=()=>{gl.activeTexture(gl.TEXTURE0+index);gl.bindTexture(gl.TEXTURE_2D,id);};
    bind();
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    return (width,height,values)=>{
      bind();
      gl.texImage2D(gl.TEXTURE_2D,0,unsigned?gl.R16UI:gl.R16I,width,height,0,gl.RED_INTEGER,
        unsigned?gl.UNSIGNED_SHORT:gl.SHORT,values);
    };
  }
  const uploadElevation=texture("elev",0),uploadMask=texture("areas",1,true);
  const uploadData=texture("dataTex",2),uploadSun=texture("sunshine",3);
  uploadElevation(terrain.grid.w,terrain.grid.h,terrain.heights);
  uploadMask(season.w,season.h,mask);
  uploadData(1,1,new Int16Array([-32768]));uploadSun(1,1,new Int16Array([-32768]));
  const box=g=>[g.x,g.y,g.dx*g.w,-g.dy*g.h];
  gl.uniform4fv(uniforms.dem,box(terrain.grid));
  gl.uniform4fv(uniforms.zone,box(season));

  let prior, previousSolar, last;
  const pickFramebuffer=gl.createFramebuffer(), pickColor=gl.createTexture(), pickDepth=gl.createRenderbuffer();
  let pickWidth=0,pickHeight=0;
  function pass(item,view,sun,pickMode=0) {
    const {x,y,dx,dy,w,h}=terrain.grid;
    const {cx,cy,cz,k,width,height,pitch,bearing,distance,heightScale}=view;
    const center=AtlasMath.geographic(cx,cy);
    const spread=Math.hypot(width,height)/k*2.0;
    const west=Math.max(x,center[0]-spread/AtlasMath.fixedX);
    const east=Math.min(x+w*dx,center[0]+spread/AtlasMath.fixedX);
    const north=Math.min(y,center[1]+spread), south=Math.max(y-h*dy,center[1]-spread);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    if(west>=east || south>=north) return;
    if(item!==prior) {
      const {grid,array,admin,key,scale=1}=item;
      const m=metrics[key];
      uploadData(admin?array.length:grid.w,admin?1:grid.h,array);
      gl.uniform4fv(uniforms.layerBox,box(grid));
      gl.uniform1i(uniforms.byArea,Number(Boolean(admin)));
      gl.uniform1i(uniforms.type,key==="phase"?1:key==="gsl"?2:0);
      gl.uniform1i(uniforms.steps,m.colors.length);
      const ramp=m.colors.flatMap(rgb).map(v=>v/255);
      while(ramp.length<18) ramp.push(...ramp.slice(-3));
      gl.uniform3fv(uniforms["ramp[0]"],ramp);
      gl.uniform2fv(uniforms.range,m.range.map(v=>v*scale));
      prior=item;
    }
    if(sun!==previousSolar) {
      if(sun) {
        uploadSun(sun.admin?sun.array.length:sun.grid.w,sun.admin?1:sun.grid.h,sun.array);
        gl.uniform4fv(uniforms.solarBox,box(sun.grid));gl.uniform1i(uniforms.solarArea,Number(sun.admin));
      }
      previousSolar=sun;
    }
    const sunVector=sun?AtlasMath.solarDirection(center[1],state.day,state.hour):[-.52,-.44,.78];
    gl.uniform3fv(uniforms.direction,sunVector);
    gl.uniform1f(uniforms.reliefStyle,1+view.relief*.067);
    gl.uniform1i(uniforms.lightMode,Number(Boolean(sun)));
    gl.uniform1i(uniforms.pick,pickMode);
    gl.uniform1i(uniforms.showGrid,Number(!item.admin && k*item.grid.dy>8));
    gl.uniform4f(uniforms.tileBounds,west,north,east-west,south-north);
    gl.uniform4f(uniforms.camera,cx,cy,cz,k);
    gl.uniform4f(uniforms.projection,heightScale,distance,0,AtlasMath.fixedX);
    gl.uniform2f(uniforms.viewport,width,height);
    gl.uniform2f(uniforms.rotation,Math.cos(bearing),Math.sin(bearing));
    gl.uniform2f(uniforms.tilt,Math.cos(pitch),Math.sin(pitch));
    gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
  }
  return {
    webgl:true,
    draw(item,view,sun){
      last={item,view,sun};
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      pass(item,view,sun);
    },
    pick(x,y,native=false) {
      if(!last) return -1;
      gl.bindFramebuffer(gl.FRAMEBUFFER,pickFramebuffer);
      if(pickWidth!==canvas.width || pickHeight!==canvas.height) {
        pickWidth=canvas.width;pickHeight=canvas.height;
        gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,pickColor);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,pickWidth,pickHeight,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,pickColor,0);
        gl.bindRenderbuffer(gl.RENDERBUFFER,pickDepth);
        gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,pickWidth,pickHeight);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,pickDepth);
      }
      const {item,view,sun}=last;
      pass(item,view,sun,native?2:1);
      const bytes=new Uint8Array(4);
      gl.readPixels(clamp(Math.floor(x*canvas.width/view.width),0,pickWidth-1),clamp(pickHeight-1-Math.floor(y*canvas.height/view.height),0,pickHeight-1),
        1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      return bytes[0]+256*bytes[1]+65536*bytes[2]-1;
    },
  };
}
