let wireOpen=40,wireFrame="body",wireRoom=30,wireInk="#ffb347",wireGlow="#f13a05",ridgeRelief=45,ridgeWave=35,ridgeBody=75,ridgeLow="#2f86a8",ridgeHigh="#ffd9a0",poolSize=45,poolSpread=80,poolBend=60,poolCount=4,apertureRim=35,apertureOpen=60,apertureSoft=70,apertureFocus="person",apertureX=50,apertureY=50,cutSize=50,cutCount=4,cutDelay=300,cutMove="still",cutFront="off",petalTurn=40,petalSize=45,petalTint=65,petalInk="#d9654a",bloomOffset=40,bloomWidth=45,bloomInk="#f4af41",typeSpread=45,typeSize=70,typeCopies=3,typeWord="HUES",typeFill="picture",typeInk="#ebd4a3",typeEcho="#66ccca",planeGap=45,planeHorizon=50,planeCount=3,planeSpeed=40,planeFlow="both",planeSky="#265aa2",planeGlow="#ffc285",plateGap=40,plateInk=50,plateAngle=0,plateWarm="#e0584a",plateCool="#3cc0ac";const STUDY_HEADER=BODY_HEADER+`
vec3 live(vec2 p){return texture(u_texture,vrClampInner(vrToCanvas(p),u_resolution)).rgb;}
vec2 shape(){vec2 a=vrRect().zw*u_resolution;return a/a.y;}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
`,SMALL_GLSL=`
uniform sampler2D u_small;
vec3 soft(vec2 p){
    vec2 uv=vrToCanvas(clamp(p,0.,1.)), d=.75/vec2(textureSize(u_small,0));
    return .25*(texture(u_small,uv+d).rgb+texture(u_small,uv-d).rgb+
        texture(u_small,uv+vec2(d.x,-d.y)).rgb+texture(u_small,uv+vec2(-d.x,d.y)).rgb);
}
`;function glide(e,i,o,t,c=.5){const a=e.eased||(e.eased={}),s=Array.isArray(o)?o:[o],n=e.fx.clock.video?.paused,r=a[i],l=c*t,u=s.map((p,f)=>!r||n?p:r[f]+Math.max(-l,Math.min(l,p-r[f])));return a[i]=u,e.fx.setUniform(e.key,"u_"+i,Array.isArray(o)?u:u[0]),Array.isArray(o)?u:u[0]}const inkOf=e=>[..._hexToGL(e)].slice(0,3);function turn(e,i){e.phase=(e.phase||0)+i,e.fx.setUniform(e.key,"u_phase",e.phase)}function shrink(e,i){e.small||(e.small=e.target(96,54)),e.pass("_small",i,e.small),e.fx.setTexture(e.key,"u_small",e.small.tex)}function personBox(e,i){const o=e.present&&e.fx.personLayer?.bytes;let t=[.5,.5,.46,.38,.3,.5];if(o){const a=new Float32Array(128),s=new Float32Array(128);let n=0;for(let r=0;r<o.length;r++)o[r]>127&&(a[r>>7]++,s[r&127]++,n++);if(n>160){const r=(d,h)=>{let _=0,m=0;for(;m<127&&(_+=d[m])<n*h;)m++;return m/127},l=r(a,.01),u=r(a,.99),p=r(s,.02),f=r(s,.98);let v=0,w=0;const g=Math.floor(l*127),x=Math.min(127,g+Math.ceil((u-l)*127*.45));for(let d=g;d<=x;d++)for(let h=0;h<128;h++)o[d*128+h]>127&&(v+=h,w++);t=[(p+f)/2,(l+u)/2,(u-l)/2,(f-p)/2,l,w?v/w/127:(p+f)/2]}}else e.box&&(t=e.box);const c=e.fx.clock.video?.paused||!e.box?1:1-Math.exp(-i/.45);return e.box=e.box?e.box.map((a,s)=>a+(t[s]-a)*c):t,e.box}const WIRE_VERTEX=`#version 300 es
precision highp float;
uniform vec2 u_size;
uniform vec4 u_cage;
uniform float u_phase, u_barrel, u_scale;
${VIDEO_RECT_GLSL}
out float v_side, v_z, v_echo;
vec3 joint(int col,int level,float echo){
    float h=float(level)*.5-1.;
    float a=float(col)*1.0471976+u_phase+.16*h+.16*sin(u_phase*2.1)*h-.10*echo;
    float r=u_cage.z*(1.-.05*echo)*(1.-u_barrel*h*h);
    vec3 q=vec3(r*cos(a),h*u_cage.w*(1.-.03*echo),r*sin(a));
    q.yz=mat2(.978,.208,-.208,.978)*q.yz;
    float roll=.07*sin(u_phase*2.7);
    q.xy=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*q.xy;
    return q;
}
void main(){
    int id=gl_InstanceID, echo=id/54, k=id%54;
    ivec4 s;
    if(id>=162){k=id-162;echo=0;s=ivec4(k,1,k+1,3);}
    else if(k<30)s=ivec4(k%6,k/6,k%6+1,k/6);
    else{k-=30;s=ivec4(k%6,k/6,k%6,k/6+1);}
    vec3 a=joint(s.x,s.y,float(echo)), b=joint(s.z,s.w,float(echo));
    vec2 A=a.xy/(1.-.30*a.z), B=b.xy/(1.-.30*b.z);
    vec2 px=vec2(u_size.y), dir=normalize((B-A)*px+1e-5), side=vec2(-dir.y,dir.x);
    float w=15.*u_scale, along=float(gl_VertexID%2), across=float(gl_VertexID/2)*2.-1.;
    vec2 at=mix(A,B,along)*px+side*across*w+dir*(along*2.-1.)*1.2*u_scale;
    vec2 local=vec2(u_cage.x,u_cage.y)+at/u_size;
    gl_Position=vec4(vrToCanvas(local)*2.-1.,0.,1.);
    v_side=across*w/u_scale; v_z=mix(a.z,b.z,along); v_echo=id>=162?.6:float(echo);
}`,WIRE_FRAGMENT=`#version 300 es
precision highp float;
in float v_side, v_z, v_echo;
uniform float u_side, u_scale;
uniform vec3 u_ink, u_glow;
out vec4 fragColor;
void main(){
    if(v_z*u_side<0.)discard;
    float d=abs(v_side), aa=.8/u_scale, dim=exp(-1.15*v_echo)*mix(.55,1.,step(0.,v_z));
    float thick=mix(1.7,.6,min(1.,v_echo));
    float core=(1.-smoothstep(thick-aa,thick+aa,d))*dim;
    float hot=(1.-smoothstep(0.,thick,d))*dim;
    float halo=pow(max(0.,1.-d/15.),3.)*.62*dim;
    fragColor=vec4(u_ink*core+vec3(.55)*hot*(1.-v_echo*.5)*u_ink+u_glow*halo*(1.-core),core);
}`,wireframeStudy={label:"Wireframe",band:"bass",category:"overlay",tones:["80, 22, 12","255, 179, 71"],hint:"A glowing wire cage turns around your whole body, or just your head. Bass opens it.",params:{wireOpen:40,wireFrame:"body",wireRoom:30,wireInk:"#ffb347",wireGlow:"#f13a05"},controls:[["Opening",0,100,e=>wireOpen=e],["Fit",[["body","Full body"],["head","Portrait"]],e=>wireFrame=e],["Room light",0,100,e=>wireRoom=e],["Wire colour","#",e=>wireInk=e],["Glow colour","#",e=>wireGlow=e]],amount:()=>wireOpen,person:()=>!0,prepare(e,i,o){const{fx:t,key:c}=e,a=t.gl,s=t.programs.get("_wire");if(!s)throw Error("No wire shader");e.back||(e.back=e.target(t.width,t.height)),e.front||(e.front=e.target(t.width,t.height)),glide(e,"room",wireRoom/100,o);const n=glide(e,"glow",inkOf(wireGlow),o,.9),r=glide(e,"ink",inkOf(wireInk),o,.9),l=glide(e,"head",wireFrame==="head"?1:0,o,.8),[u,p,f,v,w,g]=personBox(e,o),x=t._videoRect,d=[x[2]*t.width,x[3]*t.height],h=d[0]/d[1],_=(k,T)=>k+(T-k)*l,m=e.value,b=Math.min(.45,_(f*1.02,Math.max(.15,Math.min(.33,f*.7)))*(.86+.26*m)),S=Math.min(.47*h,_(Math.max(v*h*.86,f*.42),Math.max(.17,Math.min(.4,f*.84)))*(.78+.62*m)),E=Math.max(S*.75/h,Math.min(1-S*.75/h,_(u,g))),R=Math.max(b*.96,Math.min(1-b*.96,_(p,w+b*.92)));e.phase=(e.phase||0)+o*.095,t.setUniform("_wire","u_size",d),t.setUniform("_wire","u_cage",[E,1-R,S,b]),t.setUniform("_wire","u_phase",e.phase),t.setUniform("_wire","u_barrel",.42-.36*m),t.setUniform("_wire","u_scale",d[1]/720),t.setUniform("_wire","u_ink",r),t.setUniform("_wire","u_glow",n),t.setUniform("_wire","u_videoRect",x),a.enable(a.BLEND),a.blendFunc(a.ONE,a.ONE_MINUS_SRC_ALPHA);try{for(const[k,T]of[[e.back,-1],[e.front,1]])a.bindFramebuffer(a.FRAMEBUFFER,k.fbo),a.viewport(0,0,t.width,t.height),a.clearBufferfv(a.COLOR,0,[0,0,0,0]),t.setUniform("_wire","u_side",T),a.useProgram(s.program),a.drawArraysInstanced(a.TRIANGLE_STRIP,0,4,168)}finally{a.disable(a.BLEND)}t.setUniform(c,"u_centre",[E,1-R]),t.setTexture(c,"u_back",e.back.tex),t.setTexture(c,"u_front",e.front.tex)},frag:STUDY_HEADER+`
uniform sampler2D u_back, u_front;
uniform float u_room;
uniform vec2 u_centre;
uniform vec3 u_glow;
void main(){
    vec2 p=vrToLocal(v_texCoord), a=shape();
    vec3 now=live(p);
    float l=lightness(now), fall=exp(-2.6*length((p-u_centre)*a));
    vec3 c=now*u_room*.75+vec3(.012,.011,.02)+u_glow*.20*fall;
    vec4 b=texture(u_back,v_texCoord), f=texture(u_front,v_texCoord);
    c=c*(1.-b.a)+b.rgb;
    float m=person(p), halo=0.;
    for(int i=0;i<8;i++){float t=float(i)*.785;halo+=person(p+vec2(cos(t),sin(t))*.022/a);}
    c+=u_glow*.42*(1.-m)*smoothstep(0.,1.,halo/8.);
    vec3 warm=now*(.82+.25*(1.-m))+u_glow*.10*(1.-l);
    float rim=m*(1.-smoothstep(.35,1.,halo/8.));
    c=mix(c,warm+u_glow*.55*rim,m);
    finishStudy(c*(1.-f.a)+f.rgb);
}`},weatherStudy={label:"Weather Lines",band:"vocal",category:"pattern",tones:["14, 34, 48","255, 217, 160"],hint:"Ridges rise with the light in the picture. Body lift raises your outline out of them. Mids move Relief.",params:{ridgeRelief:45,ridgeWave:35,ridgeBody:75,ridgeLow:"#2f86a8",ridgeHigh:"#ffd9a0"},controls:[["Relief",0,100,e=>ridgeRelief=e],["Wave",0,100,e=>ridgeWave=e],["Body lift",0,100,e=>ridgeBody=e],["Low colour","#",e=>ridgeLow=e],["High colour","#",e=>ridgeHigh=e]],amount:()=>ridgeRelief,person:()=>!0,prepare(e,i,o){shrink(e,i),turn(e,o),glide(e,"wave",ridgeWave/100,o),glide(e,"lift",ridgeBody/100,o),glide(e,"low",inkOf(ridgeLow),o,.9),glide(e,"high",inkOf(ridgeHigh),o,.9)},frag:STUDY_HEADER+SMALL_GLSL+`
uniform float u_wave, u_lift;
uniform vec3 u_low, u_high;
// x: how far down the ridge sits, y: how much of the person is under it, z: its light
vec3 ridge(int j,float x){
    float f=float(j), base=.17+.075*f;
    vec2 at=vec2(x,1.-base);
    float h=lightness(texture(u_small,vrToCanvas(at)).rgb), m=person(at);
    float y=base-h*(.03+.17*u_amount)-m*.085*u_lift
        +(.004+.026*u_wave)*(sin(x*7.+u_phase*.8+f*.35)+.5*sin(x*13.-u_phase*.55+f*.8));
    return vec3(y,m,h);
}
void main(){
    vec2 p=vrToLocal(v_texCoord), a=shape();
    float y=1.-p.y, px=1./(vrRect().w*u_resolution.y);
    vec3 now=live(p);
    float l=lightness(now), m=person(p);
    vec3 duo=mix(u_low*.35,u_high,smoothstep(.05,.8,l));
    vec3 c=mix(vec3(.02,.035,.055),u_low*.18,p.y)+u_low*.10*l;
    for(int j=0;j<12;j++){
        vec3 r=ridge(j,p.x);
        float below=y-r.x, slope=dFdx(r.x)/px;
        float cover=smoothstep(-px,px,below);
        vec3 fill=vec3(.018,.03,.046)+mix(u_low,u_high,.25*r.y)*.34*exp(-max(0.,below)*13.)*(.45+.9*r.z);
        c=mix(c,fill,cover*.93);
        float d=abs(below)/sqrt(1.+slope*slope), thick=(1.1+1.1*r.y*u_lift)*.00135;
        float ink=1.-smoothstep(thick,thick+1.6*px,d);
        vec3 tone=mix(u_low,u_high,clamp(r.z*.8+.6*r.y*u_lift,0.,1.))*mix(.62,1.12,r.y);
        c=mix(c,tone,ink)+tone*.16*exp(-d*150.);
    }
    // The body keeps its own light between the lines, so its outline reads at once.
    float inner=min(person(p+vec2(.007,0.)),min(person(p-vec2(.007,0.)),person(p+vec2(0.,.011))));
    c+=duo*m*u_lift*(.18+.62*l)*(1.-c);
    c+=u_high*max(0.,m-inner)*u_lift*.8;
    finishStudy(c);
}`},tidepoolsStudy={label:"Tide Pools",band:"vocal",category:"distortion",tones:["19, 70, 92","190, 228, 244"],hint:"Glass pools drift over the picture. Spread moves them apart without changing their size. Mids move Pool size.",params:{poolSize:45,poolSpread:80,poolBend:60,poolCount:4},controls:[["Pool size",0,100,e=>poolSize=e],["Spread",0,100,e=>poolSpread=e],["Bend",0,100,e=>poolBend=e],["Pools",1,7,e=>poolCount=e]],amount:()=>poolSize,prepare(e,i,o){turn(e,o),glide(e,"spread",poolSpread/100,o,.35),glide(e,"bend",poolBend/100,o),glide(e,"count",poolCount,o,1)},frag:STUDY_HEADER+`
uniform float u_spread, u_bend, u_count;
void main(){
    vec2 p=vrToLocal(v_texCoord), a=shape();
    vec3 c=live(p);
    float n=max(1.,u_count);
    for(int k=0;k<7;k++){
        float f=float(k), here=clamp(n-f,0.,1.);
        if(here<=0.)break;
        float angle=.72+f*6.2831853/n+.05*u_phase;
        float wide=min(1.,(n-1.)*.5)*(f>5.5?0.:1.);
        vec2 centre=.5+vec2(cos(angle)*.47,sin(angle)*.40)*u_spread*wide
            +vec2(sin(u_phase*.31+f*2.1),cos(u_phase*.27+f*1.7))*vec2(.022,.03);
        float r=(.09+.19*u_amount)*(.86+.24*hash(vec2(f,3.)))*here;
        vec2 d=(p-centre)*a;
        float q=length(d)/max(.001,r);
        float shade=exp(-max(0.,q-1.)*9.)*step(1.,q);
        c*=1.-.34*shade*here;
        if(q<1.03){
            float dome=sqrt(max(0.,1.-q*q)), pull=u_bend*(.18+.62*dome);
            vec3 glass;
            glass.r=live(centre+(p-centre)*(1.-pull*.97)).r;
            glass.g=live(centre+(p-centre)*(1.-pull)).g;
            glass.b=live(centre+(p-centre)*(1.-pull*1.03)).b;
            float edge=pow(q,9.);
            glass=glass*(1.05-.42*edge)+vec3(.70,.90,.96)*(.36*edge*(.45+.55*dot(normalize(d+1e-4),vec2(-.6,.8))));
            glass+=vec3(.9,.97,1.)*.30*exp(-dot(d/r-vec2(-.40,.46),d/r-vec2(-.40,.46))*26.);
            c=mix(c,glass,(1.-smoothstep(1.-.012/r*.3,1.03,q))*here);
        }
    }
    finishStudy(c);
}`},apertureStudy={label:"Soft Aperture",band:"vocal",category:"distortion",tones:["28, 38, 56","214, 190, 170"],hint:"One clear opening, and everything around it melts out of focus. It can follow you or stay where you place it. Mids bend the rim.",params:{apertureRim:35,apertureOpen:60,apertureSoft:70,apertureFocus:"person",apertureX:50,apertureY:50},controls:[["Rim bend",0,100,e=>apertureRim=e],["Opening",0,100,e=>apertureOpen=e],["Softness",0,100,e=>apertureSoft=e],["Focus",[["person","Follow me"],["place","Stay put"]],e=>apertureFocus=e],["Across",0,100,e=>apertureX=e],["Down",0,100,e=>apertureY=e]],amount:()=>apertureRim,person:()=>apertureFocus==="person",prepare(e,i,o){shrink(e,i),turn(e,o),glide(e,"open",apertureOpen/100,o,.35),glide(e,"soft",apertureSoft/100,o);let t=[apertureX/100,1-apertureY/100];if(apertureFocus==="person"){const[,,c,,a,s]=personBox(e,o);t=[s,1-Math.min(.8,a+Math.min(.42,c*.75))]}glide(e,"centre",t,o,.3)},frag:STUDY_HEADER+SMALL_GLSL+`
uniform float u_open, u_soft;
uniform vec2 u_centre;
void main(){
    vec2 p=vrToLocal(v_texCoord), a=shape(), d=(p-u_centre)*a;
    float ang=atan(d.y,d.x), bend=.02+.20*u_amount;
    float r=(.15+.42*u_open)*(1.+bend*(.55*sin(3.*ang+.55*u_phase)+.32*sin(5.*ang-.42*u_phase)+.22*sin(2.*ang+.3*u_phase)));
    float q=length(d)/r;
    vec3 clear=live(p);
    float out1=smoothstep(.86,1.5,q);
    vec3 blur=clear;
    float radius=(.004+.040*u_soft)*out1;
    if(radius>.0005){
        for(int i=0;i<12;i++){
            float f=(float(i)+.5)/12., t=float(i)*2.399963;
            blur+=live(p+vec2(cos(t),sin(t))*sqrt(f)*radius/a);
        }
        blur/=13.;
    }
    blur=mix(blur,soft(p),.72*u_soft*out1);
    // Near the rim the picture leans outward, like thick glass.
    vec3 rim=live(p-d/a*.16*u_amount*smoothstep(.62,1.,q));
    vec3 inside=mix(clear,rim,smoothstep(.6,.95,q));
    vec3 outside=blur*(1.-.38*u_soft*out1)+vec3(.012,.018,.03)*out1;
    float edge=smoothstep(.94,1.03+.10*u_soft,q);
    vec3 c=mix(inside,outside,edge);
    c+=vec3(.95,.84,.74)*.13*exp(-abs(q-.985)*30.)*(.6+.4*sin(ang+.9));
    finishStudy(c);
}`},deepcutStudy={label:"Deep Cut",band:"bass",category:"overlay",tones:["20, 28, 40","232, 151, 92"],hint:"Windows inside windows, each a moment older. Turn on You in front to stand before them. Bass moves Window size.",params:{cutSize:50,cutCount:4,cutDelay:300,cutMove:"still",cutFront:"off"},controls:[["Window size",0,100,e=>cutSize=e],["Windows",1,6,e=>cutCount=e],["Delay (ms)",80,320,e=>cutDelay=e,20],["Centre",[["still","Still"],["drift","Drift"]],e=>cutMove=e],["You in front",[["off","Off"],["on","On"]],e=>cutFront=e]],amount:()=>cutSize,person:()=>cutFront==="on",plain:!0,gap:()=>cutDelay/1e3,prepare(e,i,o){turn(e,o),glide(e,"drift",cutMove==="drift"?1:0,o),glide(e,"count",cutCount,o,1),glide(e,"before",cutFront==="on"?1:0,o,.9)},frag:STUDY_HEADER+`
uniform float u_drift, u_count, u_before;
void main(){
    vec2 p=vrToLocal(v_texCoord), a=shape();
    vec2 centre=.5+u_drift*vec2(.13*sin(u_phase*.42),.08*cos(u_phase*.35));
    vec3 now=live(p), c=now*.80;
    float shrinkBy=.60+.24*u_amount;
    for(int k=0;k<6;k++){
        float f=float(k), here=clamp(u_count-f,0.,1.);
        if(here<=0.)break;
        float s=pow(shrinkBy,f+1.);
        vec2 q=(p-centre*(1.-s))/s, e=abs(q-.5)*a, half1=.5*a-.05;
        float box=length(max(e-half1,0.))-.05, px=1.5/(vrRect().w*u_resolution.y*s);
        float inside=(1.-smoothstep(-px,px,box))*here;
        c*=1.-.55*exp(-max(0.,box)*s*22.)*(1.-inside)*here;
        vec4 old=past(k,q);
        vec3 tone=mix(vec3(1.,.93,.85),vec3(.72,.86,1.),f/5.);
        c=mix(c,mix(live(clamp(q,0.,1.)),old.rgb,step(.001,old.a))*tone*(1.-.05*f),inside);
        c+=vec3(.95,.66,.44)*.55*inside*exp(-abs(box)*s*260.);
    }
    float m=person(p)*u_before, halo=0.;
    for(int i=0;i<6;i++){float t=float(i)*1.0472;halo+=person(p+vec2(cos(t),sin(t))*.018/a);}
    c*=1.-.45*u_before*(1.-m)*halo/6.;
    finishStudy(mix(c,now,m));
}`},petalStudy={label:"Petal Relay",band:"bass",category:"pattern",tones:["24, 18, 34","217, 101, 74"],hint:"Petals of the picture turn over in a wave from the middle out. Bass pushes the wave along.",params:{petalTurn:40,petalSize:45,petalTint:65,petalInk:"#d9654a"},controls:[["Turn",0,100,e=>petalTurn=e],["Petal size",0,100,e=>petalSize=e],["Colour strength",0,100,e=>petalTint=e],["Petal colour","#",e=>petalInk=e]],amount:()=>petalTurn,prepare(e,i,o){shrink(e,i),e.push=Math.max(0,(e.push??petalTurn/100)+Math.max(-.6*o,Math.min(.6*o,petalTurn/100-(e.push??petalTurn/100)))),e.travel=(e.travel||0)+o*(.045+.17*e.push),e.fx.setUniform(e.key,"u_travel",e.travel);const t=Math.round(13-petalSize*.08);e.rows??(e.rows=t),(!glide(e,"shown",t===e.rows?1:0,o,1.1)||e.fx.clock.video?.paused)&&(e.rows=t),e.fx.setUniform(e.key,"u_rows",e.rows),glide(e,"tint",petalTint/100,o),glide(e,"ink",inkOf(petalInk),o,.9)},frag:STUDY_HEADER+SMALL_GLSL+`
uniform float u_rows, u_tint, u_shown, u_travel;
uniform vec3 u_ink;
void main(){
    vec2 p=vrToLocal(v_texCoord), a=shape();
    vec2 g=(p-.5)*a*u_rows, cell=floor(g+.5), q=g-cell;
    vec2 mid=.5+cell/(a*u_rows);
    float far=length((mid-.5)*a)/length(.5*a);
    float w=fract(u_travel-.42*far-.05*hash(cell)+.42);
    // Open, turn over, rest on its coloured back, turn again.
    float flip=cos(3.14159265*(smoothstep(.48,.64,w)+smoothstep(.83,.99,w)));
    float wide=max(.07,abs(flip));
    bool tall=mod(cell.x+cell.y,2.)<.5;
    vec2 t=tall?q:q.yx;
    vec2 u=vec2(t.x/wide,t.y);
    float d=pow(pow(abs(u.x),2.6)+pow(abs(u.y),2.6),1./2.6);
    float aa=1.6*u_rows/(vrRect().w*u_resolution.y);
    float petal=1.-smoothstep(.485-aa/wide*.5,.485+aa/wide*.5,d);
    vec3 now=live(p), flat1=soft(mid);
    vec2 squeezed=tall?vec2(u.x,q.y):vec2(q.x,u.x);
    vec3 face=live(mid+squeezed/(a*u_rows));
    vec3 back=mix(flat1,u_ink*(.42+.85*lightness(flat1)),u_tint);
    float side=smoothstep(-.12,.12,flip);
    vec3 c=mix(back,face,side)*(.86+.18*wide-.22*smoothstep(.30,.49,d)+.10*u.x*(1.-wide));
    c=mix(vec3(.035,.03,.055)+flat1*.10,c,petal);
    finishStudy(mix(now,c,smoothstep(0.,1.,u_shown)));
}`},afterbloomStudy={label:"Afterbloom",band:"vocal",category:"overlay",tones:["60, 34, 22","244, 175, 65"],hint:"Contour lines of light slip away from the picture and drift through its tones. Mids move Offset.",params:{bloomOffset:40,bloomWidth:45,bloomInk:"#f4af41"},controls:[["Offset",0,100,e=>bloomOffset=e],["Line width",0,100,e=>bloomWidth=e],["Line colour","#",e=>bloomInk=e]],amount:()=>bloomOffset,prepare(e,i,o){shrink(e,i),turn(e,o),glide(e,"wide",bloomWidth/100,o),glide(e,"ink",inkOf(bloomInk),o,.9)},frag:STUDY_HEADER+SMALL_GLSL+`
uniform float u_wide;
uniform vec3 u_ink;
void main(){
    vec2 p=vrToLocal(v_texCoord), a=shape();
    vec3 now=live(p), c=now*.84;
    vec2 away=vec2(cos(.16*u_phase),sin(.16*u_phase)*.8)*(.01+.15*u_amount)/a;
    // Lines follow edges and folds. A flat sky or wall stays clear, or it would fill with colour.
    vec2 e=.012/a;
    float fold=length(vec2(sqrt(lightness(soft(p+away+vec2(e.x,0.))))-sqrt(lightness(soft(p+away-vec2(e.x,0.)))),
        sqrt(lightness(soft(p+away+vec2(0.,e.y))))-sqrt(lightness(soft(p+away-vec2(0.,e.y))))));
    for(int i=1;i>=0;i--){
        float f=float(i);
        float l=sqrt(lightness(mix(soft(p+away*(1.+.7*f)),live(p+away*(1.+.7*f)),.10)));
        float x=l*6.-.10*u_phase, slope=max(fwidth(l*6.),.004);
        float d=abs(fract(x)-.5);
        float half1=(.035+.20*u_wide)*(1.-.45*f), aa=min(.2,slope*1.2);
        float lit=smoothstep(.10,.32,l)*smoothstep(.006,.030,fold);
        float line=(1.-smoothstep(half1-aa*.5,half1+aa,d))*lit;
        vec3 tone=mix(u_ink,u_ink.brg,.32*f)*(.72+.42*l);
        c=mix(c,tone,line*(.78-.34*f));
        c+=tone*.10*(1.-smoothstep(half1,half1+.22,d))*lit;
    }
    finishStudy(c);
}`},cleanWord=e=>String(e??"").replace(/\s+/g," ").slice(0,24);function drawWord(e,i){const{fx:o}=e,t=o.gl,c=2048,a=512,s=e.sheet||(e.sheet=Object.assign(document.createElement("canvas"),{width:c,height:a})),n=s.getContext("2d");n.globalCompositeOperation="source-over",n.fillStyle="#000",n.fillRect(0,0,c,a),n.textAlign="center",n.textBaseline="middle",n.lineJoin="round";const r=u=>"900 "+u+'px "Arial Black","Helvetica Neue",Arial,sans-serif';n.font=r(300);const l=Math.min(380,300*1800/Math.max(1,n.measureText(i).width));n.font=r(l),e.inkWidth=Math.max(60,n.measureText(i).width),e.inkSize=l,n.globalCompositeOperation="lighter",n.fillStyle="#f00",n.fillText(i,c/2,a/2+l*.04),n.strokeStyle="#0f0",n.lineWidth=Math.max(5,l*.026),n.strokeText(i,c/2,a/2+l*.04),e.word||(e.word=o._createTexture(),e.targets.push({tex:e.word,fbo:null})),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,e.word),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!0),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,s),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!1),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR_MIPMAP_LINEAR),t.generateMipmap(t.TEXTURE_2D),e.drawn=i}const typeechoStudy={label:"Type Echo",band:"vocal",category:"overlay",tones:["12, 20, 32","235, 212, 163"],hint:"Type your own word and the video plays inside it, with outlines drifting behind. Mids move Echo spread.",params:{typeSpread:45,typeSize:70,typeCopies:3,typeWord:"HUES",typeFill:"picture",typeInk:"#ebd4a3",typeEcho:"#66ccca"},controls:[["Your word","text",e=>typeWord=e,24],["Echo spread",0,100,e=>typeSpread=e],["Word size",0,100,e=>typeSize=e],["Echoes",0,6,e=>typeCopies=e],["Letters",[["picture","Video"],["solid","Solid"]],e=>typeFill=e],["Letter colour","#",e=>typeInk=e],["Echo colour","#",e=>typeEcho=e]],amount:()=>typeSpread,prepare(e,i,o){turn(e,o);const t=cleanWord(typeWord),c=e.fx.clock.video?.paused;(e.drawn===void 0||c&&e.drawn!==t)&&drawWord(e,t),e.still=t===e.waiting?(e.still||0)+o:0,e.waiting=t,!(e.shown=glide(e,"shown",t===e.drawn||e.still<.35?1:0,o,1.4))&&t!==e.drawn&&drawWord(e,t);const s=e.fx._videoRect,n=s[2]*e.fx.width/(s[3]*e.fx.height),r=typeSize/100,l=Math.min(n*(.35+.72*r)*2048/e.inkWidth,(.22+.52*r)*2048/e.inkSize);glide(e,"wide",l,o,e.shown?.6:99),glide(e,"copies",typeCopies,o,1.2),glide(e,"solid",typeFill==="solid"?1:0,o,.9),glide(e,"ink",inkOf(typeInk),o,.9),glide(e,"tail",inkOf(typeEcho),o,.9),e.fx.setTexture(e.key,"u_word",e.word)},frag:STUDY_HEADER+`
uniform sampler2D u_word;
uniform float u_shown, u_wide, u_copies, u_solid;
uniform vec3 u_ink, u_tail;
vec2 word(vec2 p,vec2 a,vec2 move){
    vec2 q=(p-.5)*a-move;
    q.x+=q.y*.05*sin(u_phase*.35);
    vec2 uv=.5+vec2(q.x,q.y*4.)/u_wide;
    if(any(greaterThan(abs(uv-.5),vec2(.5))))return vec2(0.);
    return textureLod(u_word,uv,log2(2048./(u_wide*vrRect().w*u_resolution.y))).rg;
}
void main(){
    vec2 p=vrToLocal(v_texCoord), a=shape();
    vec3 now=live(p), c=now*.24+vec3(.012,.018,.028);
    vec2 path=vec2(sin(u_phase*.42),cos(u_phase*.36)*.62);
    for(int i=6;i>0;i--){
        float f=float(i), here=clamp(u_copies-f+1.,0.,1.);
        vec2 w=word(p,a,path*f*(.008+.052*u_amount));
        vec3 tone=mix(u_ink,u_tail,min(1.,f/3.5));
        c=mix(c,tone,w.y*here*u_shown*(1.-.10*f));
    }
    vec2 w=word(p,a,vec2(0.));
    vec3 fill=mix(min(vec3(1.),now*1.12+.03)*mix(vec3(1.),u_ink,.22),u_ink*(.80+.28*lightness(now)),u_solid);
    c=mix(c,fill,w.x*u_shown);
    c=mix(c,u_ink,w.y*u_shown*.92);
    finishStudy(c);
}`},skyStudy={label:"Sky Planes",band:"bass",category:"overlay",tones:["38, 90, 162","255, 194, 133"],hint:"Curved bands of the picture slide past each other over a horizon. Pick the colours, how many, and which way. Bass moves Separation.",params:{planeGap:45,planeHorizon:50,planeCount:3,planeSpeed:40,planeFlow:"both",planeSky:"#265aa2",planeGlow:"#ffc285"},controls:[["Separation",0,100,e=>planeGap=e],["Horizon",0,100,e=>planeHorizon=e],["Bands",1,6,e=>planeCount=e],["Speed",0,100,e=>planeSpeed=e],["Direction",[["both","Both ways"],["left","Left"],["right","Right"]],e=>planeFlow=e],["Sky colour","#",e=>planeSky=e],["Horizon colour","#",e=>planeGlow=e]],amount:()=>planeGap,gap:()=>.22,prepare(e,i,o){turn(e,o),glide(e,"horizon",planeHorizon/100,o,.3),glide(e,"count",planeCount,o,.8);const t=glide(e,"pace",planeSpeed/100,o)*.055,c=glide(e,"odd",planeFlow==="left"?-1:1,o,.8),a=glide(e,"even",planeFlow==="right"?1:-1,o,.8);e.travel||(e.travel=[0,0]),e.travel[0]+=o*t*c,e.travel[1]+=o*t*a,e.fx.setUniform(e.key,"u_travel",e.travel),glide(e,"sky",inkOf(planeSky),o,.9),glide(e,"glow",inkOf(planeGlow),o,.9)},frag:STUDY_HEADER+`
uniform float u_horizon, u_count;
uniform vec2 u_travel;
uniform vec3 u_sky, u_glow;
vec3 overlay(vec3 b,vec3 t){return mix(2.*b*t,1.-2.*(1.-b)*(1.-t),step(.5,b));}
void main(){
    vec2 p=vrToLocal(v_texCoord);
    float y=1.-p.y, line=.24+.52*u_horizon, px=1./(vrRect().w*u_resolution.y);
    vec3 now=live(p);
    vec3 grade=y<line?mix(u_sky,u_glow,smoothstep(0.,1.,y/line)):mix(u_glow,u_sky*.35,smoothstep(0.,1.,(y-line)/(1.-line)));
    vec3 c=mix(now,overlay(now,grade),.82);
    c+=u_glow*.16*exp(-abs(y-line)*16.);
    float n=max(1.,u_count);
    for(int k=0;k<6;k++){
        float f=float(k), here=clamp(n-f,0.,1.);
        if(here<=0.)break;
        float bend=.055*sin(p.x*4.2+f*1.35+.16*u_phase)+.022*sin(p.x*8.-f*.7);
        float mid=line+(f-(n-1.)*.5)*(.075+.135*u_amount)+bend;
        float thick=.036+.030*sin(p.x*3.1416+f*.6)*.5+.018;
        float d=abs(y-mid)-thick*here;
        float inside=1.-smoothstep(-px,px,d);
        c*=1.-.42*exp(-max(0.,d+(mid-y)*.25)*34.)*(1.-inside)*here;
        float x=p.x*.86+.07+(k%2==0?u_travel.x:u_travel.y);
        x=.01+.98*(1.-abs(1.-mod(x,2.)));
        vec2 q=vec2(x,clamp(p.y+bend,.01,.99));
        vec4 old=past(k,q);
        vec3 pic=mix(live(q),old.rgb,step(.001,old.a));
        vec3 tint=mix(u_glow,u_sky,n>1.?f/(n-1.):0.);
        vec3 band=mix(pic*(.55+.55*tint),overlay(pic,tint),.55)+tint*.10;
        band*=.90+.18*clamp((mid-y)/thick,-1.,1.);
        c=mix(c,band,inside);
        c+=u_glow*.42*exp(-abs(d)*300.)*here*step(y,mid);
    }
    finishStudy(c);
}`},doubleprintStudy={label:"Double Print",band:"vocal",category:"pattern",tones:["224, 88, 74","60, 192, 172"],hint:"Two inks print the same picture a little apart. Mids pull the plates further from each other.",params:{plateGap:40,plateInk:50,plateAngle:0,plateWarm:"#e0584a",plateCool:"#3cc0ac"},controls:[["Plate gap",0,100,e=>plateGap=e],["Ink amount",0,100,e=>plateInk=e],["Gap angle",-90,90,e=>plateAngle=e],["First ink","#",e=>plateWarm=e],["Second ink","#",e=>plateCool=e]],amount:()=>plateGap,prepare(e,i,o){glide(e,"load",plateInk/100,o),glide(e,"angle",plateAngle*Math.PI/180,o,.4),glide(e,"warm",inkOf(plateWarm),o,.9),glide(e,"cool",inkOf(plateCool),o,.9)},frag:STUDY_HEADER+`
uniform float u_load, u_angle;
uniform vec3 u_warm, u_cool;
void main(){
    vec2 p=vrToLocal(v_texCoord), a=shape();
    vec2 d=vec2(cos(u_angle),sin(u_angle))*(.001+.055*u_amount)/a;
    float one=dot(live(p+d),vec3(.30,.53,.17)), two=dot(live(p-d),vec3(.25,.49,.26));
    float w=smoothstep(0.,1.,clamp(one*1.32-.26+u_load*.34,0.,1.));
    float u=smoothstep(0.,1.,clamp(two*1.40-.24+u_load*.30,0.,1.));
    // The paper grain is fixed to the page and never reseeds.
    float grain=hash(floor(v_texCoord*u_resolution*720./u_resolution.y))-.5;
    vec3 c=vec3(.075,.085,.145)+u_warm*w*.80+u_cool*u*.72;
    c=mix(c,vec3(.965,.925,.85),smoothstep(.55,1.05,w*u)*.62);
    finishStudy(c+grain*.045*(.35+w));
}`},STUDY_EFFECTS={wireframe:wireframeStudy,weather:weatherStudy,tidepools:tidepoolsStudy,aperture:apertureStudy,deepcut:deepcutStudy,petals:petalStudy,afterbloom:afterbloomStudy,typeecho:typeechoStudy,skyplanes:skyStudy,doubleprint:doubleprintStudy};function registerStudies(e){for(const[i,o]of Object.entries(e)){const t=Object.keys(o.params),c=o.controls.map(([s,n,...r])=>{const l=r.find(f=>typeof f=="function"),u=String(l).match(/=>\s*([\w$]+)\s*=/)[1],p=i+"-"+u.toLowerCase();return Array.isArray(n)?{type:"selector",cid:p+"-buttons",label:s,setter:l,opts:n.map(([f,v])=>({v:f,l:v}))}:n==="#"?{type:"color",cid:p,hid:p+"-hex",label:s,setter:l}:n==="text"?{type:"text",cid:p,label:s,setter:l,maxLength:r[1]}:{type:"slider",sid:"slider-"+p,vid:"val-"+p,label:s,min:n,max:r[0],step:r[2]||1,setter:l}}),a=Object.fromEntries(t.map(s=>[s,STUDY_VALUES[s]]));FX_CATEGORIES[i]=o.category,EFFECT_FN_MAP[i]=()=>{},FX_DEFAULTS[i]={...o.params},FX_PARAM_MAP[i]=t.map(s=>({v:s,g:a[s],s:c.find(n=>String(n.setter).includes("=>"+s+"=")).setter})),FX_UI_CONFIG[i]={label:o.label,hasRandomize:!0,controls:c},FX_TILE_META[i]={subtitle:o.label,tones:o.tones},typeof FX_HINTS<"u"&&(FX_HINTS[i]=o.hint),typeof SHADER_CHAIN_ORDER<"u"&&!SHADER_CHAIN_ORDER.includes(i)&&SHADER_CHAIN_ORDER.push(i),BODY_EFFECTS[i]=o}}const STUDY_VALUES={wireOpen:()=>wireOpen,wireFrame:()=>wireFrame,wireRoom:()=>wireRoom,wireInk:()=>wireInk,wireGlow:()=>wireGlow,ridgeRelief:()=>ridgeRelief,ridgeWave:()=>ridgeWave,ridgeBody:()=>ridgeBody,ridgeLow:()=>ridgeLow,ridgeHigh:()=>ridgeHigh,poolSize:()=>poolSize,poolSpread:()=>poolSpread,poolBend:()=>poolBend,poolCount:()=>poolCount,apertureRim:()=>apertureRim,apertureOpen:()=>apertureOpen,apertureSoft:()=>apertureSoft,apertureFocus:()=>apertureFocus,apertureX:()=>apertureX,apertureY:()=>apertureY,cutSize:()=>cutSize,cutCount:()=>cutCount,cutDelay:()=>cutDelay,cutMove:()=>cutMove,cutFront:()=>cutFront,petalTurn:()=>petalTurn,petalSize:()=>petalSize,petalTint:()=>petalTint,petalInk:()=>petalInk,bloomOffset:()=>bloomOffset,bloomWidth:()=>bloomWidth,bloomInk:()=>bloomInk,typeSpread:()=>typeSpread,typeSize:()=>typeSize,typeCopies:()=>typeCopies,typeWord:()=>typeWord,typeFill:()=>typeFill,typeInk:()=>typeInk,typeEcho:()=>typeEcho,planeGap:()=>planeGap,planeHorizon:()=>planeHorizon,planeCount:()=>planeCount,planeSpeed:()=>planeSpeed,planeFlow:()=>planeFlow,planeSky:()=>planeSky,planeGlow:()=>planeGlow,plateGap:()=>plateGap,plateInk:()=>plateInk,plateAngle:()=>plateAngle,plateWarm:()=>plateWarm,plateCool:()=>plateCool};registerStudies(STUDY_EFFECTS);function registerStudyPasses(e){e.registerEffect("_wire",WIRE_VERTEX,WIRE_FRAGMENT),e.registerEffect("_small",VERT_PASSTHROUGH,MOTION_HEADER+`
void main(){
    vec3 c=vec3(0.);
    for(int j=0;j<4;j++)for(int i=0;i<4;i++)
        c+=texture(u_texture,vrClampInner(v_texCoord+(vec2(i,j)-1.5)*.25/vec2(96,54),u_resolution)).rgb;
    fragColor=vec4(c/16.,1.);
}`)}
