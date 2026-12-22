const BODY_HEADER=MOTION_HEADER+`
precision highp sampler2DArray;
uniform sampler2DArray u_prints;
uniform sampler2D u_mask;
uniform float u_layers[6], u_amount, u_phase, u_present;
float lightness(vec3 c){return dot(c,vec3(.25,.65,.10));}
float person(vec2 p){return texture(u_mask,vec2(p.x,1.-p.y)).r*u_present;}
vec4 past(int i,vec2 p){
    float z=u_layers[i];
    if(z<0. || any(greaterThan(abs(p-.5),vec2(.5))))return vec4(0.);
    return texture(u_prints,vec3(vrToCanvas(p),z));
}
void finishStudy(vec3 c){
    fragColor=vec4(mix(texture(u_texture,v_texCoord).rgb,c,u_opacity),1.);
}
`;function registerBodyPasses(e){e.registerEffect("_columns",BLOCK_VERTEX,`#version 300 es
precision highp float;
in vec3 colour;
out vec4 fragColor;
void main(){ fragColor=vec4(colour,1.); }`),e.registerEffect("_portrait",VERT_PASSTHROUGH,BODY_HEADER+`
void main(){
    fragColor=vec4(texture(u_texture,v_texCoord).rgb,person(vrToLocal(v_texCoord)));
}`)}function nearestPrint(e,i){const o=e.times;if(!o.length||i<o[o.length-1]-.04)return-1;let r=0;for(;r+1<o.length&&Math.abs(o[r+1]-i)<Math.abs(o[r]-i);)r++;return Math.abs(o[r]-i)>.18?-1:(e.layer-r+32)%32}function bindPrints(e,i,o,r,a){const{fx:t,key:u}=e,s=t.gl,c=t.programs.get(u);if(!e.prints){const v=Math.min(1,(BODY_EFFECTS[u].print||320)/Math.max(t.width,t.height));e.prints=new FrameHistory(s,t.width*v,t.height*v),e.indices=new Float32Array(6)}const n=e.prints;if(!n.texture)throw Error("No print storage");n.reduced&&(t.delayWarning="Reduced print resolution."),(e.route!==o||e.paired!==a)&&(n.times.length=0,e.route=o,e.paired=a),n.due(t.stamp)&&(a?e.present&&e.maskStamp===t.stamp&&(e.cutout||(e.cutout=e.target(n.width,n.height)),t.setTexture("_portrait","u_mask",e.mask.tex),t.setUniform("_portrait","u_present",1),e.pass("_portrait",i,e.cutout),n.capture(t.stamp,e.cutout.tex,n.width,n.height)):n.capture(t.stamp,i,t.width,t.height));for(let v=0;v<6;v++)e.indices[v]=nearestPrint(n,t.stamp-(v+1)*r);s.useProgram(c.program),s.activeTexture(s.TEXTURE15),s.bindTexture(s.TEXTURE_2D_ARRAY,n.texture),s.activeTexture(s.TEXTURE0),s.uniform1i(c.uniforms.u_prints.location,15),s.uniform1fv(c.uniforms["u_layers[0]"].location,e.indices)}function renderBodyStudy(e,i,o){const{fx:r,key:a}=e,t=BODY_EFFECTS[a],u=Math.min(.1,e.advance(t.amount()/100,.36));r.setUniform(a,"u_amount",e.value);const s=!!t.person?.();return s&&(r.setTexture(a,"u_mask",e.mask.tex),r.setUniform(a,"u_present",e.present?1:0)),t.gap&&bindPrints(e,i,o,t.gap(),s&&!t.plain),t.prepare(e,i,u),r.programs.get(a)}const depthechoStudy={amount:()=>echoDistance,person:()=>!0,gap:()=>.24,prepare(e,i,o){e.phase=echoDrift==="swing"?(e.phase||0)+o*(.22+.009*echoSpeed):0,e.fx.setUniform(e.key,"u_phase",e.phase)},frag:BODY_HEADER+`
void main(){
    vec2 p=vrToLocal(v_texCoord);
    float swing=sin(u_phase);
    vec2 centre=vec2(.50+.072*swing,.55+.045*sin(u_phase*.8));
    vec2 d=p-centre;
    vec2 r=d/mix(centre,1.-centre,step(vec2(0.),d));
    float span=max(abs(r.x),abs(r.y));
    vec3 c=mix(vec3(.024,.27,.216),vec3(.004,.035,.055),min(1.,length(d)*1.45));
    vec2 ray=centre+d/max(.01,span);
    float line=abs(fract((abs(r.x)>abs(r.y)?ray.y:ray.x)*3.)-.5)*span;
    c+=vec3(.04,.30,.19)*(1.-smoothstep(.001,.006,line))*smoothstep(.18,.22,span);
    for(int i=0;i<6;i++){
        float q=(float(i)+.46+.36*swing)/6.;
        float edge=abs(span-(.115+1.29*q*q));
        c+=(vec3(.39,.71,.51)*(1.-smoothstep(.001,.006,edge))+vec3(.0,.19,.12)*exp(-edge*56.))*min(1.,q*7.);
    }
    for(int i=2;i>=0;i--){
        float scale=pow(.74,float(i+1))*(.98-.34*u_amount);
        vec2 vanishing=centre-vec2(.21+.14*swing,0.);
        vec4 b=past(i,vanishing+(p-vanishing)/scale);
        vec3 green=mix(vec3(.01,.23,.19),vec3(.64,1.,.76),lightness(b.rgb));
        c+=(1.-c)*green*b.a*(.57-.11*float(i));
    }
    float a=person(p);
    vec3 live=texture(u_texture,v_texCoord).rgb;
    float l=lightness(live);
    vec3 jade=mix(vec3(.01,.10,.09),vec3(.06,.81,.48),smoothstep(.04,.56,l));
    jade=mix(jade,vec3(.82,1.,.79),smoothstep(.56,.95,l));
    finishStudy(mix(c,mix(jade,live,.21),a));
}`},gesturesStudy={amount:()=>gestureSpread,person:()=>gestureKey==="person",gap:()=>gestureGap/1e3,prepare({fx:e,key:i}){const o=gestureKey==="shadow";e.setUniform(i,"u_shadow",o?1:0),o&&e.setTexture(i,"u_mask",e.sourceTexture)},frag:BODY_HEADER+`
uniform float u_shadow;
float keyAt(vec3 b,vec2 p,float matte){
    float shadow=(1.-smoothstep(.24,.36,lightness(b)))*smoothstep(.04,.18,p.x)
        *(1.-smoothstep(.85,.96,p.x))*(1.-smoothstep(.45,.5,abs(p.y-.5)));
    return mix(matte,shadow,u_shadow);
}
void main(){
    vec2 p=vrToLocal(v_texCoord), aspect=vrRect().zw*u_resolution;
    aspect/=aspect.y;
    vec3 live=texture(u_texture,v_texCoord).rgb;
    vec3 c=mix(mix(vec3(.08,.14,.25),vec3(.92,.62,.42),1.-p.y),live*.72,.4);
    for(int i=5;i>=0;i--){
        float f=float(i+1)/6., a=.19*f;
        vec2 q=.5+mat2(cos(a),sin(a),-sin(a),cos(a))*((p-.5)*aspect+vec2((.15+.74*u_amount)*f,.04*f))/aspect;
        vec4 b=past(i,q);
        vec3 tint=mix(vec3(1.,.37,.13),vec3(.09,.84,.96),f);
        float alpha=keyAt(b.rgb,q,b.a)*step(.001,b.a);
        c=mix(c,tint*(.4+1.55*lightness(b.rgb)),alpha*.83);
    }
    finishStudy(mix(c,live,keyAt(live,p,person(p))));
}`},thermalwaveStudy={amount:()=>waveTrace,person:()=>!0,gap:()=>.13,prepare(e,i,o){const{fx:r,key:a}=e;e.phase=(e.phase||0)+o,r.setUniform(a,"u_phase",e.phase),r.setUniform(a,"u_trail",waveTrail/100);const t=e.levels||(e.levels=new Float32Array(40)),u=typeof fxAudioSync<"u"&&fxAudioSync[a]?.enabled&&audioPlaying&&frequencyData;for(let c=0;c<40;c++){const n=u?(u[c*3]||0)/255:0;t[c]+=(n-t[c])*Math.min(1,o*3)}const s=r.programs.get(a);r.gl.useProgram(s.program),r.gl.uniform1fv(s.uniforms["u_levels[0]"].location,t)},frag:BODY_HEADER+`
uniform float u_trail, u_levels[40];
float trace(int i){
    float u=float(i)/88., t=u_phase;
    float env=.16+.84*u_levels[abs(i-44)%40];
    return .53+.054*sin(3.*u+t*.71)+(.058+.44*u_amount)*
        (env*(.68*sin(14.*u+t*1.3)+.30*cos(38.*u+t*.87)+.22*sin(67.*u-1.07*t))+.24*sin(18.*u+t*1.83));
}
vec3 thermal(vec3 b,float rim,float y){
    float q=clamp(.98-.98*lightness(b)+.26*rim+.07*sin(y*10.4),0.,1.)*6.;
    vec3 pal[7]=vec3[7](vec3(26,19,89),vec3(90,39,192),vec3(216,86,217),
        vec3(79,99,251),vec3(38,211,246),vec3(110,244,237),vec3(237,232,247));
    int j=min(5,int(q));
    return mix(pal[j],pal[j+1],q-float(j))/255.;
}
void main(){
    vec2 p=vrToLocal(v_texCoord);
    vec3 c=mix(vec3(.071,.137,.329),vec3(.02,.035,.082),min(1.,length(p-.5)*1.55));
    vec2 grid=abs(fract((p*vec2(768,432)-vec2(12,9))/68.+.5)-.5);
    c+=vec3(.037,.063,.08)*(1.-smoothstep(.002,.015,min(grid.x,grid.y)));
    int i=clamp(int(88.*p.x),0,87);
    float y=mix(trace(i),trace(i+1),fract(88.*p.x));
    float d=abs(1.-p.y-y)/max(.0023,fwidth(y)+.001);
    c+=vec3(.04,.53,.56)*exp(-d*.29)+vec3(.67,.41,.38)*(1.-smoothstep(.25,1.6,d));
    if(u_trail>0.)for(int j=5;j>0;j-=2){
        float f=float(j);
        vec4 b=past(j-1,.5+(p-.5-vec2((.005+.013*u_trail)*f,.002*f))/(1.+.016*f));
        c+=(1.-c)*thermal(b.rgb,0.,p.y)*b.a*.20*u_trail*(1.-f*.115);
    }
    float m=person(p), rim=max(0.,person(p+vec2(.006,.005))-m);
    vec3 live=texture(u_texture,v_texCoord).rgb;
    c+=vec3(.85,.24,.78)*rim;
    finishStudy(mix(c,mix(thermal(live,1.-m,p.y),live,.19),m));
}`},bluecarbonStudy={amount:()=>carbonSpread,gap:()=>.13,prepare({fx:e,key:i}){e.setUniform(i,"u_trail",carbonTrail)},frag:BODY_HEADER+`
uniform float u_trail;
void main(){
    vec2 p=vrToLocal(v_texCoord);
    vec2 size=vrRect().zw*u_resolution;
    float aspect=size.x/size.y;
    vec3 live=texture(u_texture,v_texCoord).rgb;
    float l=lightness(live);
    vec2 right=vrClampInner(v_texCoord+vec2(2./u_resolution.x,0.),u_resolution);
    float edge=abs(lightness(texture(u_texture,right).rgb)-l);
    vec3 c=vec3(.824,.795,.702)-.12*(1.-l);
    for(int i=5;i>=0;i--){
        float f=float(i+1)/6.;
        vec2 q=p+vec2((.12+.73*u_amount)/aspect,.09+.24*u_amount)*f;
        vec4 b=past(i,q);
        float key=1.-smoothstep(.105,.34,lightness(b.rgb));
        vec3 ink=mix(vec3(.047,.09,.643),vec3(.047,.82,.83),f);
        c=mix(c,ink,key*.66*b.a*clamp(u_trail-float(i),0.,1.));
    }
    c=mix(c,vec3(.047,.09,.64)+live*.22,.79*(1.-smoothstep(.105,.34,l)));
    finishStudy(mix(c,vec3(.012,.018,.18),smoothstep(.025,.26,edge)));
}`};function depthTarget(e){const{fx:i}=e,o=i.gl,r=e.target(i.width,i.height);if(e.depth=o.createRenderbuffer(),o.bindRenderbuffer(o.RENDERBUFFER,e.depth),o.renderbufferStorage(o.RENDERBUFFER,o.DEPTH_COMPONENT16,i.width,i.height),o.framebufferRenderbuffer(o.FRAMEBUFFER,o.DEPTH_ATTACHMENT,o.RENDERBUFFER,e.depth),o.bindRenderbuffer(o.RENDERBUFFER,null),!e.depth||o.checkFramebufferStatus(o.FRAMEBUFFER)!==o.FRAMEBUFFER_COMPLETE)throw Error("No depth buffer");return r}const BLOCK_VERTEX=`#version 300 es
precision highp float;
uniform sampler2D u_texture;
uniform float u_angle, u_height;
out vec3 colour;
${VIDEO_RECT_GLSL}
void main(){
    vec2 base=vec2(gl_InstanceID%78-4,gl_InstanceID/78-4)*vec2(11,12);
    vec2 uv=clamp((base+vec2(5,6))/vec2(768,432),0.,1.);
    vec3 rgb=textureLod(u_texture,vrToCanvas(vec2(uv.x,1.-uv.y)),0.).rgb;
    float height=16.+dot(rgb,vec3(.25,.65,.10))*(45.+115.*u_height);
    int face=gl_VertexID/6;
    int corner=int[6](0,1,2,2,1,3)[gl_VertexID%6];
    vec2 st=vec2(corner%2,corner/2);
    vec2 xy=base+vec2(10,11)*(face==0?st:face==1?vec2(st.x,1.):vec2(step(u_angle,0.),st.x));
    float z=face==0?height:st.y*height;
    float cs=cos(u_angle),sn=sin(u_angle);
    vec2 plane=mat2(cs,-sn,sn,cs)*(xy-vec2(384,216));
    vec2 screen=vec2(384.+plane.x+z*sn,262.+.81*(plane.y-z));
    vec2 p=vrToCanvas(vec2(screen.x/768.,1.-screen.y/432.));
    gl_Position=vec4(p*2.-1.,-(plane.y+z)/1024.,1.);
    colour=rgb*(face==0?1.37:face==1?.76:.39);
}`,cityblocksStudy={amount:()=>blockHeight,prepare(e,i,o){const{fx:r,key:a}=e,t=r.gl;if(!r.programs.get("_columns"))throw Error("No column shader");e.city||(e.city=depthTarget(e)),e.phase=blockSway==="on"?(e.phase||0)+o*.43:0;const s=-blockTilt*Math.PI/180+.22*Math.sin(e.phase),c=o*Math.PI/30;e.angle=e.angle==null||r.clock.video.paused?s:Math.max(e.angle-c,Math.min(e.angle+c,s)),t.bindFramebuffer(t.FRAMEBUFFER,e.city.fbo),t.viewport(0,0,r.width,r.height),t.enable(t.DEPTH_TEST);try{t.clearBufferfv(t.COLOR,0,[.016,.012,.034,1]),t.clear(t.DEPTH_BUFFER_BIT),r.setUniform("_columns","u_angle",e.angle),r.setUniform("_columns","u_height",e.value),r.setUniform("_columns","u_videoRect",r._videoRect),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,i),t.drawArraysInstanced(t.TRIANGLES,0,18,4056)}finally{t.disable(t.DEPTH_TEST)}r.setTexture(a,"u_old",e.city.tex)},frag:BODY_HEADER+`
void main(){
    vec2 d=vec2(.006,.011);
    vec3 c=texture(u_old,v_texCoord).rgb;
    vec3 glow=texture(u_old,v_texCoord+d).rgb+texture(u_old,v_texCoord-d).rgb+
        texture(u_old,v_texCoord+vec2(d.x,-d.y)).rgb+texture(u_old,v_texCoord+vec2(-d.x,d.y)).rgb;
    finishStudy(c*.91+.04*glow);
}`},BODY_EFFECTS={cityblocks:cityblocksStudy,bluecarbon:bluecarbonStudy,thermalwave:thermalwaveStudy,gestures:gesturesStudy,depthecho:depthechoStudy};
