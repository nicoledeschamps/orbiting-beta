let smokeAmount=60,smokeRise=45,smokeSwirl=45,smokeStay=35,smokeInk="#e8edf5",moonSize=55,moonLight=35,moonTurn=30,moonGlow=45,moonInk="#f3efe4",lilySize=55,lilyOpen="hand",lilySway=40,lilyInk="#fbf4f1",lilyHeart="#c9596b",lilyStem="on",harpStrings=9,harpWhere="stand",harpSound=60,harpGlow=50,harpInk="#ffe9c4",filmSize=55,filmRoll=40,filmSag=35,filmTint=35,filmInk="#e0a868";const HODAir=(function(){"use strict";const e=new Set(["airsmoke","moon","lilies","harp","handfilm"]),p=1,t=1.5,s=350,o=.09,n=[0,5,9,13,17];let r=-1/0,i=0,f=-1,a=[],u=[];const c=()=>performance.now()-r<1500,_=d=>({x:d.reduce((h,b)=>h+b.x,0)/d.length,y:d.reduce((h,b)=>h+b.y,0)/d.length}),m=(d,h)=>Math.hypot(d.x-h.x,d.y-h.y),v=d=>{const h=_lmToScreen(d);return{x:(h.x-videoX)/videoH,y:1-(h.y-videoY)/videoH}};function g(d){for(const h of _handResults){if(h.stale)continue;const b=h.sampleMs,k=h.landmarks.map(v),l=a.find(w=>w.id===h.trackId)||a.find(w=>d-w.at>60&&!_handResults.some(S=>S.trackId===w.id&&!S.stale)&&m(w.to[9],k[9])<.3);if(l&&(l.id=h.trackId),!l){a=[...a,{id:h.trackId,to:k,pts:k,v:k.map(()=>({x:0,y:0})),t:b,at:d,alpha:0}];continue}if(l.at=d,b===l.t)continue;const E=(b-l.t)/1e3,T=E>0&&E<.3;Object.assign(l,{t:b,to:k,v:k.map((w,S)=>T?{x:(l.v[S].x+(w.x-l.to[S].x)/E)/2,y:(l.v[S].y+(w.y-l.to[S].y)/E)/2}:{x:0,y:0})})}}function x(d,h,b){const k=[...d.filter(E=>b-E.t<1500),{...h,t:b}],l=k.reduce((E,T,w)=>w?E+m(k[w-1],T):0,0);return{trail:k,heavy:Math.max(0,Math.min(1,(l-m(k[0],h)-.6)/.8))}}function y(d){const h=performance.now();r=h,window.initHandLandmarkerLazy?.();const b=typeof frameCount=="number"?frameCount:h;if(b===f)return u;f=b,g(h);const k=videoEl?.elt?.paused;return a=a.map(l=>{const E=Math.min(o,Math.max(0,h-l.t)/1e3),T=h-l.at<s||k,w=l.to.map((A,M)=>{const B=Math.hypot(l.v[M].x,l.v[M].y),I=E*Math.min(1,B/.4),U={x:A.x+l.v[M].x*I,y:A.y+l.v[M].y*I},O=1-Math.exp(-d/(.025+.05*(1-Math.min(1,m(l.pts[M],U)/.03))));return d?{x:l.pts[M].x+(U.x-l.pts[M].x)*O,y:l.pts[M].y+(U.y-l.pts[M].y)*O}:l.pts[M]}),S=k&&T?1:Math.max(0,Math.min(1,l.alpha+(T?d/p:-d/t))),z=_(n.map(A=>w[A])),D=Math.max(.03,m(w[0],w[9]),m(w[5],w[17])*1.3),q=[4,8,12,16,20].map((A,M)=>Math.max(0,Math.min(1,(m(w[A],w[0])/D-(M?1.05:.85))/(M?.7:.4)))),{trail:H,heavy:F}=x(l.trail||[],z,h),C=F?1-Math.exp(-d/(.6*F)):1,L=l.rest?{x:l.rest.x+(z.x-l.rest.x)*C,y:l.rest.y+(z.y-l.rest.y)*C}:z,P=(l.shy||0)+(F-(l.shy||0))*(1-Math.exp(-d/(F>(l.shy||0)?.15:.9)));return{...l,was:l.pts,pts:w,alpha:S,palm:z,size:D,open:q,trail:H,rest:L,shy:P}}).filter(l=>l.alpha>0||h-l.at<s),u=a}return{makes:e,hands:y,soft:d=>d*d*(3-2*d),gap:m,mean:_,using:c,usesHands:c,reset(){a=u=[]}}})();window.HODAir=HODAir;const pour=(e,p,t,s,o=e.key)=>{const{fx:n}=e,r=n.programs.get(o),i=r?.uniforms[p+"[0]"];i&&(n.gl.useProgram(r.program),n.gl["uniform"+s+"fv"](i.location,new Float32Array(t)))},wideOf=e=>e._videoRect[2]*e.width/(e._videoRect[3]*e.height),AIR_HEADER=STUDY_HEADER+`
uniform float u_wide;
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){vec2 i0=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    s+=a*mix(mix(hash(i0),hash(i0+vec2(1,0)),f.x),mix(hash(i0+vec2(0,1)),hash(i0+1.),f.x),f.y);p=p*2.03+7.1;a*=.5;}return s;}
`,WIND_HEADER=`#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture, u_other;
uniform float u_wide, u_dt;
`,WIND={_windMove:WIND_HEADER+`
uniform vec4 u_tips[10], u_push[10];
uniform float u_rise, u_swirl;
float spin(vec2 p,vec2 d){return texture(u_texture,p+vec2(d.x,0.)).y-texture(u_texture,p-vec2(d.x,0.)).y
    -texture(u_texture,p+vec2(0.,d.y)).x+texture(u_texture,p-vec2(0.,d.y)).x;}
void main(){
    vec2 p=v_texCoord, wide=vec2(u_wide,1.), d=1./vec2(textureSize(u_texture,0));
    vec2 v=texture(u_texture,p-texture(u_texture,p).xy*u_dt/wide).xy*exp(-.5*u_dt);
    // Small eddies die out on a coarse grid; give them back.
    float w=spin(p,d);
    vec2 g=vec2(abs(spin(p+vec2(d.x,0.),d))-abs(spin(p-vec2(d.x,0.),d)),abs(spin(p+vec2(0.,d.y),d))-abs(spin(p-vec2(0.,d.y),d)));
    g/=length(g)+1e-3;
    v+=vec2(g.y,-g.x)*w*u_swirl*u_dt*4.5;
    v.y+=min(1.,texture(u_other,p).x)*u_rise*u_dt;
    for(int i=0;i<10;i++){
        vec2 a=u_tips[i].xy,b=u_tips[i].zw-a,q=p*wide-a;
        float at=clamp(dot(q,b)/(dot(b,b)+1e-6),0.,1.), r=length(q-b*at);
        v=mix(v,u_push[i].xy,u_push[i].z*exp(-r*r/(u_push[i].w*u_push[i].w*4.))*min(1.,u_dt*14.));
    }
    // The top is open, so smoke leaves the picture instead of piling up under it.
    vec2 edge=smoothstep(vec2(0.),d*3.,p)*vec2(smoothstep(0.,d.x*3.,1.-p.x),1.);
    fragColor=vec4(clamp(v,-3.,3.)*edge.x*edge.y,0.,1.);
}`,_windGap:WIND_HEADER+`
void main(){
    vec2 d=1./vec2(textureSize(u_texture,0)), p=v_texCoord;
    float x=texture(u_texture,p+vec2(d.x,0.)).x-texture(u_texture,p-vec2(d.x,0.)).x;
    float y=texture(u_texture,p+vec2(0.,d.y)).y-texture(u_texture,p-vec2(0.,d.y)).y;
    fragColor=vec4(.5*(x+y),0.,0.,1.);
}`,_windPress:WIND_HEADER+`
void main(){
    vec2 d=1./vec2(textureSize(u_texture,0)), p=v_texCoord;
    fragColor=vec4((p.y>1.-1.5*d.y?0.:1.)*.25*(texture(u_texture,p+vec2(d.x,0.)).x+texture(u_texture,p-vec2(d.x,0.)).x+
        texture(u_texture,p+vec2(0.,d.y)).x+texture(u_texture,p-vec2(0.,d.y)).x-texture(u_other,p).x),0.,0.,1.);
}`,_windFix:WIND_HEADER+`
void main(){
    vec2 d=1./vec2(textureSize(u_texture,0)), p=v_texCoord;
    vec2 g=.5*vec2(texture(u_other,p+vec2(d.x,0.)).x-texture(u_other,p-vec2(d.x,0.)).x,texture(u_other,p+vec2(0.,d.y)).x-texture(u_other,p-vec2(0.,d.y)).x);
    fragColor=vec4(texture(u_texture,p).xy-g,0.,1.);
}`,_windSmoke:WIND_HEADER+`
uniform vec4 u_tips[10], u_push[10];
uniform float u_feed, u_keep;
void main(){
    vec2 p=v_texCoord, wide=vec2(u_wide,1.);
    vec2 from=p-texture(u_other,p).xy*u_dt/wide;
    // It spreads a little as it goes, so old smoke is softer than new.
    vec2 g=1.6/vec2(textureSize(u_texture,0));
    float s=texture(u_texture,from).x, round4=.25*(texture(u_texture,from+vec2(g.x,0.)).x+texture(u_texture,from-vec2(g.x,0.)).x+texture(u_texture,from+vec2(0.,g.y)).x+texture(u_texture,from-vec2(0.,g.y)).x);
    s=mix(s,round4,min(.6,u_dt*7.))*u_keep;
    for(int i=0;i<10;i++){
        vec2 a=u_tips[i].xy,b=u_tips[i].zw-a,q=p*wide-a;
        float at=clamp(dot(q,b)/(dot(b,b)+1e-6),0.,1.), r=length(q-b*at)/u_push[i].w;
        s+=u_push[i].z*u_feed*u_dt*exp(-r*r);
    }
    vec2 edge=smoothstep(vec2(0.),vec2(.03),p)*vec2(smoothstep(0.,.03,1.-p.x),1.);
    fragColor=vec4(min(s,3.)*edge.x*edge.y,0.,0.,1.);
}`};function field(e,p,t){const{fx:s}=e,o=s.gl;if(!o.getExtension("EXT_color_buffer_float")&&!o.getExtension("EXT_color_buffer_half_float"))throw Error("No number textures");const n=s._createTexture(),r=o.createFramebuffer();if(e.targets.push({tex:n,fbo:r}),o.bindTexture(o.TEXTURE_2D,n),o.texStorage2D(o.TEXTURE_2D,1,o.RGBA16F,p,t),o.bindFramebuffer(o.FRAMEBUFFER,r),o.framebufferTexture2D(o.FRAMEBUFFER,o.COLOR_ATTACHMENT0,o.TEXTURE_2D,n,0),o.checkFramebufferStatus(o.FRAMEBUFFER)!==o.FRAMEBUFFER_COMPLETE)throw Error("No framebuffer");return o.clearBufferfv(o.COLOR,0,[0,0,0,1]),{tex:n,fbo:r,w:p,h:t}}function ready(e,p){for(const[t,s]of Object.entries(p))if(!e.programs.get(t)&&!e.registerEffect(t,VERT_PASSTHROUGH,s))throw Error("No "+t)}function blow(e,p){const{fx:t}=e,s=wideOf(t),o=a=>Math.round(a*Math.min(2.4,Math.max(.5,s)));ready(t,WIND),e.air||(e.air={v:[field(e,o(96),96),field(e,o(96),96)],p:[field(e,o(96),96),field(e,o(96),96)],gap:field(e,o(96),96),s:[field(e,o(360),360),field(e,o(360),360)]});const n=e.air,r=new Array(40).fill(0),i=new Array(40).fill(0);if(HODAir.hands(p).slice(0,2).forEach((a,u)=>[4,8,12,16,20].forEach((c,_)=>{const m=(u*5+_)*4,v=a.pts[c],g=a.was[c],x=Math.max(p,.008);r.splice(m,4,v.x,v.y,g.x,g.y),i.splice(m,4,(v.x-g.x)/x*.55,(v.y-g.y)/x*.55+.1+.35*smokeRise/100,HODAir.soft(a.alpha)*(.35+.65*a.open[_]),a.size*.085)})),p<=0)return n;const f=(a,u,c,_)=>{t.setTexture(a,"u_other",c.tex),t.setUniform(a,"u_wide",s),t.setUniform(a,"u_dt",p),e.pass(a,u.tex,_)};for(const a of["_windMove","_windSmoke"])pour(e,"u_tips",r,"4",a),pour(e,"u_push",i,"4",a);t.setUniform("_windMove","u_rise",.1+.9*smokeRise/100),t.setUniform("_windMove","u_swirl",smokeSwirl/100),t.setUniform("_windSmoke","u_feed",26*e.value),t.setUniform("_windSmoke","u_keep",Math.exp(-p/(.35+3*smokeStay/100))),f("_windMove",n.v[0],n.s[0],n.v[1]),n.v.reverse(),f("_windGap",n.v[0],n.v[0],n.gap);for(let a=0;a<14;a++)f("_windPress",n.p[0],n.gap,n.p[1]),n.p.reverse();return f("_windFix",n.v[0],n.p[0],n.v[1]),n.v.reverse(),f("_windSmoke",n.s[0],n.v[0],n.s[1]),n.s.reverse(),n}const smokeStudy={label:"Smoke",band:"bass",category:"overlay",tones:["20, 22, 28","232, 237, 245"],hint:"Smoke pours off your fingertips and curls where you push the air. Fold a finger to thin it out. Bass thickens it.",params:{smokeAmount:60,smokeRise:45,smokeSwirl:45,smokeStay:35,smokeInk:"#e8edf5"},controls:[["Amount",0,100,e=>smokeAmount=e],["Rise",0,100,e=>smokeRise=e],["Curl",0,100,e=>smokeSwirl=e],["Stays",0,100,e=>smokeStay=e],["Smoke colour","#",e=>smokeInk=e]],amount:()=>smokeAmount,prepare(e,p,t){e.fx.setTexture(e.key,"u_smoke",blow(e,t).s[0].tex),glide(e,"ink",inkOf(smokeInk),t)},frag:STUDY_HEADER+`
uniform sampler2D u_smoke;
uniform vec3 u_ink;
void main(){
    vec2 p=vrToLocal(v_texCoord), d=vec2(1.)/vec2(textureSize(u_smoke,0));
    float s=texture(u_smoke,p).x, soft1=0., above=0.;
    for(int i=0;i<8;i++){float a=float(i)*.785;soft1+=texture(u_smoke,p+d*4.*vec2(cos(a),sin(a))).x*.125;}
    // How much smoke the light from above has to cross to get here.
    for(int i=1;i<=6;i++)above+=texture(u_smoke,p+d*vec2(-2.2,4.)*float(i)).x*.17;
    float thick=mix(s,soft1,.35), a=1.-exp(-1.5*thick);
    float shade=mix(.42,1.,exp(-.75*above))*(.94+.12*clamp((s-soft1)*3.,-1.,1.));
    vec3 c=live(p);
    c=mix(c,u_ink*shade*(.88+.12*lightness(c)),a*.93);
    finishStudy(c);
}`},moonStudy={label:"Moon",band:"bass",category:"overlay",tones:["14, 16, 22","243, 239, 228"],hint:"Hold your hands apart and a moon hangs between them. Pull them wider and it grows. One open hand carries a small one. Bass swells it.",params:{moonSize:55,moonLight:35,moonTurn:30,moonGlow:45,moonInk:"#f3efe4"},controls:[["Size",0,100,e=>moonSize=e],["Phase",-100,100,e=>moonLight=e],["Spin",0,100,e=>moonTurn=e],["Moonlight",0,100,e=>moonGlow=e],["Moon colour","#",e=>moonInk=e]],amount:()=>moonSize,prepare(e,p,t){const s=HODAir.hands(t).filter(u=>u.alpha>0),[o,n]=s,r=.62+.7*e.value;let i=null;if(o&&n){const u=HODAir.gap(o.rest,n.rest);i=[(o.rest.x+n.rest.x)/2,(o.rest.y+n.rest.y)/2,Math.max(.03,Math.min(.27,(u-.35*(o.size+n.size))*.5))*r]}else o&&(i=[o.rest.x,o.rest.y+o.size*(1.35+.55*r),o.size*.62*r]);const f=i&&Math.max(...s.map(u=>u.alpha))>.25&&(!n||Math.min(o.alpha,n.alpha)>0);if(e.up=Math.max(0,Math.min(1,(e.up||0)+(f?t:-t)/.9)),i){const u=e.moon||(e.moon={at:i,v:[0,0,0]});(e.up===0||e.fx.clock.video?.paused)&&Object.assign(u,{at:i,v:[0,0,0]});for(let c=Math.min(t,.1);c>0;c-=.008){const _=Math.min(.008,c);u.v=u.v.map((m,v)=>m+((i[v]-u.at[v])*(v<2?170:40)-m*(v<2?22:13))*_),u.at=u.at.map((m,v)=>m+u.v[v]*_)}}const{at:a}=e.moon||{at:[.5,.5,.1]};e.fx.setUniform(e.key,"u_moon",[a[0],a[1],Math.max(.01,a[2]),HODAir.soft(e.up)]),e.fx.setUniform(e.key,"u_wide",wideOf(e.fx)),e.spin=(e.spin||0)+t*moonTurn*.006,e.fx.setUniform(e.key,"u_spin",e.spin),glide(e,"light",moonLight/100,t,.6),glide(e,"glow",moonGlow/100,t),glide(e,"ink",inkOf(moonInk),t)},frag:AIR_HEADER+`
uniform vec4 u_moon;
uniform float u_spin, u_light, u_glow;
uniform vec3 u_ink;
vec3 hash3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
// Craters: a dip with a raised rim. Returns the push on the surface and how pale it is.
vec4 craters(vec3 q,float many,float rare){
    q*=many; vec3 cell=floor(q); vec4 sum=vec4(0.);
    for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec3 c=cell+vec3(x,y,z), h=hash3(c);
        if(h.z<rare)continue;
        vec3 to=q-(c+.2+.6*h); float big=.22+.30*h.x*h.x+.12*h.y, d=length(to)/big;
        if(d>1.7)continue;
        float dip=smoothstep(.15,.75,d)*(1.-smoothstep(.80,.98,d)), fall=smoothstep(.92,1.08,d)*(1.-smoothstep(1.05,1.6,d));
        sum.xyz+=normalize(to+1e-4)*(fall*.75-dip);
        sum.w+=(1.-smoothstep(.9,1.65,d))*(h.y-.42)*.35-.10*(1.-smoothstep(.5,.8,d));
    }
    return sum;
}
float cloud3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float s=0.;
    for(int k=0;k<8;k++){vec3 o=vec3(k&1,(k>>1)&1,k>>2),w=mix(1.-f,f,o);s+=hash3(i+o).x*w.x*w.y*w.z;}return s;}
void main(){
    vec2 p=vrToLocal(v_texCoord), q=(p*vec2(u_wide,1.)-u_moon.xy)/u_moon.z;
    vec3 c=live(p);
    float r=length(q), on=u_moon.w, px=1./(u_moon.z*vrRect().w*u_resolution.y);
    float a=u_light*2.2; vec3 sun=normalize(vec3(-sin(a),.22,cos(a)));
    float full=.35+.65*max(0.,cos(a));
    // Moonlight falls on whatever is near it.
    float near=exp(-max(0.,r-1.)*1.5)*u_glow*full*on;
    c+=(c*u_ink*near*.80+u_ink*near*.10)*(1.-.8*lightness(c));
    if(r<1.+2.*px){
        vec3 n=vec3(q,sqrt(max(0.,1.-r*r)));
        float cs=cos(u_spin),sn=sin(u_spin);
        mat3 turn=mat3(cs,0.,-sn,0.,1.,0.,sn,0.,cs);
        vec3 s=turn*n;
        vec4 k=craters(s+3.1,1.9,.62)*.8+craters(s+7.7,4.4,.55)*.7+craters(s+1.3,9.,.45)*.6+craters(s+5.9,19.,.4)*.4;
        float sea=smoothstep(.47,.60,.58*cloud3(s*1.6+4.2)+.28*cloud3(s*3.7+2.)+.14*cloud3(s*9.));
        float grain=.5*cloud3(s*22.)+.5*cloud3(s*47.);
        vec3 bump=normalize(n+transpose(turn)*k.xyz*.17*(1.-.6*sea)+(grain-.5)*.10);
        // Moon dust lights up evenly; only near the edge of night do the craters throw shadows.
        float day=dot(bump,sun), lit=pow(clamp(day*1.15+.03,0.,1.),.62)*mix(.80,1.,n.z);
        float tone=mix(.74,.40,sea)+.55*k.w+.20*(grain-.5)+.10*(cloud3(s*6.)-.5);
        vec3 rock=u_ink*clamp(tone,.15,1.)*(lit*1.32+.03);
        rock+=u_ink*.05*pow(1.-n.z,2.)*max(0.,dot(n,sun)+.3);
        c=mix(c,rock,on*(1.-smoothstep(1.-1.5*px,1.+.5*px,r)));
    }
    finishStudy(c);
}`},PETAL_VERTEX=`#version 300 es
precision highp float;
uniform vec4 u_bloom[10], u_lean[10];
uniform float u_wide, u_phase, u_sway;
${VIDEO_RECT_GLSL}
out vec3 v_at;
out vec4 v_petal;
void main(){
    int flower=gl_InstanceID/13, part=gl_InstanceID%13;
    vec4 b=u_bloom[flower], lean=u_lean[flower];
    ivec2 cell=ivec2(gl_VertexID/6%6,gl_VertexID/36), corner=ivec2[6](ivec2(0,0),ivec2(1,0),ivec2(0,1),ivec2(0,1),ivec2(1,0),ivec2(1,1))[gl_VertexID%6];
    vec2 g=vec2(cell+corner)/vec2(6.,14.);
    float s=g.x*2.-1., t=g.y, open=lean.w, kind=part<6?0.:part<12?1.:2.;
    float turn=float(part)*1.0472+float(flower)*2.4, inner=part%2==0?1.:0., len=1.;
    if(kind>.5){turn+=.5236;len=.80+.05*sin(float(part)*7.);}
    if(kind>1.5)len=.98;
    float bend=.10+.05*sin(u_phase*1.1+float(flower)*1.7)*u_sway, r=0., z=0., th=0.;
    // Walk out along the petal, leaning further back as it goes.
    for(int i=0;i<12;i++){
        float k=(float(i)+.5)/12.*t;
        th=kind<.5?mix(.10-.10*k,.30+bend+1.75*k*k*k+.45*k,open)+.05*(1.-inner):kind<1.5?mix(.03,.20+.25*k*k,open):.04;
        r+=sin(th)*t/12.; z+=cos(th)*t/12.;
    }
    r*=len; z*=len;
    if(kind<.5)r+=.035;
    float w=kind<.5?(.05+.25*pow(sin(3.1416*pow(t*.985+.005,.82)),1.15))*mix(.78,1.,inner)*mix(.62,1.,open)*(1.-smoothstep(.93,1.,t)*.9)
        :kind<1.5?.011+.030*smoothstep(.88,.90,t)*(1.-smoothstep(.985,1.,t)):.016+.02*smoothstep(.94,.97,t);
    vec3 Z=normalize(vec3(lean.xy,lean.z)), X=normalize(cross(vec3(0.,1.,.01),Z)), Y=cross(Z,X);
    vec3 e=X*cos(turn)+Y*sin(turn), f=Y*cos(turn)-X*sin(turn), n=-e*cos(th)+Z*sin(th);
    float cup=kind<.5?s*s*w*mix(.75,.38,t)+(1.-abs(s))*-.012+.018*sin(t*17.+s*2.+turn*3.)*abs(s)*t:0.;
    vec3 q=e*r+Z*z+f*s*w+n*cup;
    q*=b.z*step(.001,b.w);
    vec3 at=vec3(b.xy,0.)+q;
    v_at=q/b.z; v_petal=vec4(s,t,kind,b.w);
    gl_Position=vec4(vrToCanvas(vec2(at.x/u_wide,at.y))*2.-1.,-at.z,1.);
}`,PETAL_FRAGMENT=`#version 300 es
precision highp float;
in vec3 v_at;
in vec4 v_petal;
uniform vec3 u_ink, u_heart;
out vec4 fragColor;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
    vec3 n=normalize(cross(dFdx(v_at),dFdy(v_at))), sun=normalize(vec3(-.45,.75,.62));
    if(n.z<0.)n=-n;
    float s=v_petal.x,t=v_petal.y, light=.62+.50*max(0.,dot(n,sun))+.12*max(0.,-dot(n,sun));
    vec3 c;
    if(v_petal.z<.5){
        float mid=exp(-s*s*70.), veins=.5+.5*cos(s*26.);
        c=mix(u_ink,u_heart,clamp((1.-smoothstep(.12,.62,t))*.50+mid*(1.-t)*.65,0.,1.));
        c=mix(c,vec3(.72,.80,.42),(1.-smoothstep(.0,.22,t))*.85);
        c*=1.-.06*veins*(1.-abs(s))-.10*mid;
        // Freckles sit on the petal and stay there.
        vec2 g=vec2(s*5.,t*15.), i=floor(g); vec2 o=vec2(hash(i),hash(i+9.))*.5+.25;
        float dot1=(1.-smoothstep(.10,.17,length(fract(g)-o)))*step(.45,hash(i+3.))*smoothstep(.12,.22,t)*(1.-smoothstep(.45,.62,t))*(1.-smoothstep(.55,.8,abs(s)));
        c=mix(c,u_heart*.55,dot1*.75);
        light*=.62+.38*smoothstep(.02,.42,t);
    }else if(v_petal.z<1.5)c=t>.885?vec3(.55,.24,.10):vec3(.80,.86,.60);
    else c=t>.94?vec3(.62,.70,.40):vec3(.76,.84,.58);
    fragColor=vec4(c*light,1.)*v_petal.w;
}`,STEM_VERTEX=`#version 300 es
precision highp float;
uniform vec4 u_joints[50];
uniform float u_wide;
${VIDEO_RECT_GLSL}
out vec2 v_stem;
vec2 along(int i,float t){
    int k=min(3,int(t*4.)); float f=t*4.-float(k);
    vec2 a=u_joints[i+max(k-1,0)].xy,b=u_joints[i+k].xy,c=u_joints[i+k+1].xy,d=u_joints[i+min(k+2,4)].xy;
    return .5*(2.*b+(c-a)*f+(2.*a-5.*b+4.*c-d)*f*f+(3.*b-a-3.*c+d)*f*f*f);
}
void main(){
    int i=gl_InstanceID*5; float t=float(gl_VertexID/2)/32., side=float(gl_VertexID%2)*2.-1.;
    vec2 at=along(i,t), way=normalize(along(i,min(1.,t+.01))-along(i,max(0.,t-.01))+1e-5);
    vec4 j=u_joints[i];
    at+=vec2(-way.y,way.x)*side*j.z*(.020+.012*t);
    v_stem=vec2(side,j.w*(1.-smoothstep(.55,1.,t)));
    gl_Position=vec4(vrToCanvas(vec2(at.x/u_wide,at.y))*2.-1.,.9,1.);
}`,STEM_FRAGMENT=`#version 300 es
precision highp float;
in vec2 v_stem;
out vec4 fragColor;
void main(){float r=1.-v_stem.x*v_stem.x;fragColor=vec4(vec3(.27,.38,.18)*(.40+.75*r)+.05*r,1.)*v_stem.y;}`;function board(e){const{fx:p}=e,t=p.gl,s=e.target(p.width,p.height),o=t.createFramebuffer(),n=Math.min(4,t.getParameter(t.MAX_SAMPLES)),r=t.createRenderbuffer();e.depth=t.createRenderbuffer(),e.targets.push({tex:null,fbo:o}),e.inks=r,t.bindFramebuffer(t.FRAMEBUFFER,o);for(const[i,f,a]of[[r,t.RGBA8,t.COLOR_ATTACHMENT0],[e.depth,t.DEPTH_COMPONENT24,t.DEPTH_ATTACHMENT]])t.bindRenderbuffer(t.RENDERBUFFER,i),t.renderbufferStorageMultisample(t.RENDERBUFFER,n,f,p.width,p.height),t.framebufferRenderbuffer(t.FRAMEBUFFER,a,t.RENDERBUFFER,i);if(t.bindRenderbuffer(t.RENDERBUFFER,null),t.checkFramebufferStatus(t.FRAMEBUFFER)!==t.FRAMEBUFFER_COMPLETE)throw Error("No board");return{out:s,fbo:o,vao:t.createVertexArray()}}const liliesStudy={label:"Lilies",band:"vocal",category:"overlay",tones:["40, 58, 34","251, 244, 241"],hint:"A lily grows on every fingertip. Fold a finger and its flower closes to a bud; stretch it out and it opens. Shake them and they all fold up. Mids make them bigger.",params:{lilySize:55,lilyOpen:"hand",lilySway:40,lilyStem:"on",lilyInk:"#fbf4f1",lilyHeart:"#c9596b"},controls:[["Size",0,100,e=>lilySize=e],["Open",[["hand","With fingers"],["full","Always"],["bud","Buds"]],e=>lilyOpen=e],["Sway",0,100,e=>lilySway=e],["Stems",[["on","On"],["off","Off"]],e=>lilyStem=e],["Petal colour","#",e=>lilyInk=e],["Heart colour","#",e=>lilyHeart=e]],amount:()=>lilySize,prepare(e,p,t){const{fx:s}=e,o=s.gl,n=HODAir.hands(t).slice(0,2),r=wideOf(s);if(!s.programs.get("_petal")&&!(s.registerEffect("_petal",PETAL_VERTEX,PETAL_FRAGMENT)&&s.registerEffect("_stem",STEM_VERTEX,STEM_FRAGMENT)))throw Error("No petals");const i=e.board||(e.board=board(e)),f=new Array(40).fill(0),a=new Array(40).fill(1),u=new Array(200).fill(0);e.phase=(e.phase||0)+t,e.swell=e.swell==null||s.clock.video?.paused?e.value:e.swell+(e.value-e.swell)*(1-Math.exp(-t/.45)),e.opens||(e.opens=new Array(10).fill(0)),e.stems=Math.max(0,Math.min(1,(e.stems??1)+(lilyStem==="on"?t:-t)/.6)),n.forEach((c,_)=>[4,8,12,16,20].forEach((m,v)=>{const g=_*5+v,x=c.pts[m],y=c.pts[m-2],R={x:x.x-y.x,y:x.y-y.y},d=Math.hypot(R.x,R.y)||1,h=lilyOpen==="full"?1:lilyOpen==="bud"?.12:.06+.94*c.open[v],b=1-c.shy;e.opens[g]+=(h*b-e.opens[g])*(s.clock.video?.paused?1:1-Math.exp(-t/(h*b>e.opens[g]?.5:.3)));const k=c.alpha,l=Math.sin(e.phase*.9+g*1.9)*.16*lilySway/100;f.splice(g*4,4,x.x,x.y,c.size*(.36+.44*e.swell)*(v?1:.9)*(.55+.45*k)*(.38+.62*b),k),a.splice(g*4,4,R.x/d*.62+l,R.y/d*.62+l*.4,.8,e.opens[g]),[m,m-1,m-2,m-3,0].forEach((E,T)=>u.splice((g*5+T)*4,4,c.pts[E].x,c.pts[E].y,c.size,k*HODAir.soft(e.stems)*Math.min(1,.12+1.3*e.opens[g]*c.open[v])))}));for(const c of["_petal","_stem"])s.setUniform(c,"u_wide",r),s.setUniform(c,"u_videoRect",s._videoRect);pour(e,"u_bloom",f,"4","_petal"),pour(e,"u_lean",a,"4","_petal"),pour(e,"u_joints",u,"4","_stem"),s.setUniform("_petal","u_phase",e.phase),s.setUniform("_petal","u_sway",lilySway/100);for(const[c,_]of[["ink",lilyInk],["heart",lilyHeart]])s.setUniform("_petal","u_"+c,glide(e,c,inkOf(_),t));o.bindFramebuffer(o.FRAMEBUFFER,i.fbo),o.viewport(0,0,s.width,s.height),o.clearBufferfv(o.COLOR,0,[0,0,0,0]),o.clearBufferfv(o.DEPTH,0,[1]),o.bindVertexArray(i.vao),o.enable(o.DEPTH_TEST);try{n.length&&(o.useProgram(s.programs.get("_stem").program),o.drawArraysInstanced(o.TRIANGLE_STRIP,0,66,n.length*5),o.useProgram(s.programs.get("_petal").program),o.drawArraysInstanced(o.TRIANGLES,0,504,n.length*5*13))}finally{o.disable(o.DEPTH_TEST),o.bindVertexArray(null)}o.bindFramebuffer(o.READ_FRAMEBUFFER,i.fbo),o.bindFramebuffer(o.DRAW_FRAMEBUFFER,i.out.fbo),o.blitFramebuffer(0,0,s.width,s.height,0,0,s.width,s.height,o.COLOR_BUFFER_BIT,o.NEAREST),o.bindFramebuffer(o.FRAMEBUFFER,null),s.setTexture(e.key,"u_flowers",i.out.tex)},frag:STUDY_HEADER+`
uniform sampler2D u_flowers;
void main(){
    vec4 f=texture(u_flowers,v_texCoord);
    // A soft shadow on the hand below.
    float under=0.;
    for(int i=0;i<8;i++){float a=float(i)*.785;under+=texture(u_flowers,v_texCoord+vec2(.004,.012)+.008*vec2(cos(a)*u_resolution.y/u_resolution.x,sin(a))).a;}
    vec3 c=texture(u_texture,v_texCoord).rgb*(1.-.045*under*(1.-f.a));
    finishStudy(c*(1.-f.a)+f.rgb);
}`},HARP_MOST=12,HARP_NOTES=[0,2,4,7,9];let harpVoice=null;function harpRing(e,p){if(!(!harpSound||p<=0))try{const t=typeof audioContext<"u"&&audioContext||harpVoice||(harpVoice=new AudioContext);t.state==="suspended"&&t.resume();const s=t.currentTime,o=220*2**((HARP_NOTES[e%5]+12*Math.floor(e/5))/12),n=t.createGain(),r=t.createBiquadFilter();r.type="lowpass",r.frequency.setValueAtTime(o*7,s),r.frequency.exponentialRampToValueAtTime(o*1.6,s+1.1),n.gain.setValueAtTime(0,s),n.gain.linearRampToValueAtTime(.22*harpSound/100*Math.min(1,p),s+.006),n.gain.exponentialRampToValueAtTime(1e-4,s+2.4);for(const[i,f,a]of[["triangle",1,1],["sine",2.003,.35],["sine",3.01,.14]]){const u=t.createOscillator(),c=t.createGain();u.type=i,u.frequency.value=o*f,c.gain.value=a,u.connect(c).connect(r),u.start(s),u.stop(s+2.5)}r.connect(n),n.connect(t.destination),typeof recordingAudioDest<"u"&&recordingAudioDest?.context===t&&n.connect(recordingAudioDest)}catch(t){console.warn("[Harp] No sound:",t.message)}}function harpLines(e,p){if(harpWhere==="hands"){const[o,n]=e;return o&&n?[4,8,12,16,20].map(r=>({a:o.pts[r],b:n.pts[r],alpha:Math.min(o.alpha,n.alpha)})):[]}const t=harpStrings,s=Math.min(.66*p,1.25);return Array.from({length:t},(o,n)=>{const r=t>1?n/(t-1):.5,i=p/2+(r-.5)*s;return{a:{x:i,y:.1+.05*r},b:{x:i,y:.93-.1*Math.sin(r*3.1)-.2*r*r},alpha:1}})}function playHarp(e,p,t,s){const o=harpLines(p,t),n=e.strings||(e.strings=Array.from({length:HARP_MOST},()=>({alpha:0,ring:0,pull:0,at:.5,by:null}))),r=p.filter(i=>i.alpha>.3).flatMap(i=>[4,8,12,16,20].map((f,a)=>({key:i.id+":"+a,i:a,h:i,now:i.pts[f],was:i.was[f]})));return n.forEach((i,f)=>{const a=o[f];if(i.alpha=Math.max(0,Math.min(1,i.alpha+(a?s:-s)/.6)),a&&(i.line=a),i.ring*=Math.exp(-s/.55),!a){i.by=null,i.pull*=Math.exp(-s/.05);return}const{a:u,b:c}=a,_=Math.hypot(c.x-u.x,c.y-u.y)||1,m={x:(c.x-u.x)/_,y:(c.y-u.y)/_},v=x=>({off:(x.x-u.x)*-m.y+(x.y-u.y)*m.x,at:((x.x-u.x)*m.x+(x.y-u.y)*m.y)/_});if(harpWhere==="hands"){const x=f>0&&p.some(y=>HODAir.gap(y.pts[4],y.pts[4+f*4])<y.size*.28);x&&!i.near&&(i.ring=_*.035,i.at=.5,harpRing(f,.8)),i.near=x;return}const g=i.by&&r.find(x=>x.key===i.by);if(g){const x=v(g.now);Math.abs(x.off)>.045||x.at<.02||x.at>.98?(i.ring=Math.min(.045,Math.abs(i.pull)+.008),harpRing(f,i.ring/.045),i.by=null):(i.pull=x.off,i.at=x.at)}else{i.by=null,i.pull*=Math.exp(-s/.03);const x=r.find(y=>{const R=v(y.now),d=v(y.was);return R.at>.03&&R.at<.97&&R.off*d.off<=0&&R.off!==d.off});if(x){const y=v(x.now);i.at=y.at,Math.abs(y.off)>.045?(i.ring=.045,harpRing(f,1)):(i.by=x.key,i.pull=y.off)}}}),n}const harpStudy={label:"Harp",band:"vocal",category:"overlay",tones:["34, 24, 14","255, 233, 196"],hint:"Strings of light stand in front of you. Pull one with a fingertip, let go, and it rings. Or stretch five of them from hand to hand and tap finger to thumb. Mids make them shimmer.",params:{harpGlow:50,harpStrings:9,harpWhere:"stand",harpSound:60,harpInk:"#ffe9c4"},controls:[["Glow",0,100,e=>harpGlow=e],["Strings",3,12,e=>harpStrings=e],["Where",[["stand","Standing"],["hands","Hand to hand"]],e=>harpWhere=e],["Sound",0,100,e=>harpSound=e],["String colour","#",e=>harpInk=e]],amount:()=>harpGlow,prepare(e,p,t){const{fx:s,key:o}=e,n=wideOf(s),r=HODAir.hands(t),i=[],f=[];e.phase=(e.phase||0)+t,playHarp(e,r,n,t).forEach((a,u)=>{const{a:c,b:_}=a.line||{a:{x:0,y:0},b:{x:0,y:1}},m=.0022*e.value*(.5+.5*Math.sin(e.phase*1.3+u));i.push(c.x,c.y,_.x,_.y),f.push(a.pull,a.at,a.ring+m,HODAir.soft(a.alpha)*(a.line?.alpha??0))}),pour(e,"u_ends",i,"4"),pour(e,"u_moves",f,"4"),s.setUniform(o,"u_wide",n),s.setUniform(o,"u_phase",e.phase),e.stood=Math.max(0,Math.min(1,(e.stood??1)+(harpWhere==="stand"?t:-t)/.6)),s.setUniform(o,"u_stood",HODAir.soft(e.stood)),glide(e,"ink",inkOf(harpInk),t)},frag:AIR_HEADER+`
uniform vec4 u_ends[12], u_moves[12];
uniform vec3 u_ink;
uniform float u_stood;
float rail(vec2 q,vec2 a,vec2 b){vec2 d=b-a;return length(q-a-d*clamp(dot(q-a,d)/max(dot(d,d),1e-5),0.,1.));}
void main(){
    vec2 p=vrToLocal(v_texCoord), q=p*vec2(u_wide,1.);
    float px=1./(vrRect().w*u_resolution.y), line=0., glow=0., blur=0., shade=0., frame=9.;
    for(int i=0;i<12;i++){
        vec4 e=u_ends[i], m=u_moves[i];
        if(m.w<=0.)continue;
        vec2 d=e.zw-e.xy; float l=max(length(d),1e-3); d/=l;
        float at=dot(q-e.xy,d)/l, x=dot(q-e.xy,vec2(-d.y,d.x));
        float over=max(0.,max(-at,at-1.))*l, t=clamp(at,0.,1.);
        float bend=m.x*(t<m.y?t/max(m.y,.01):(1.-t)/max(1.-m.y,.01));
        float belly=m.z*sin(3.1416*t), wave=belly*sin(u_phase*19.+float(i)*2.1);
        float off=length(vec2(x-bend-wave,over)), thick=(.0011+.0011*float(11-i)/11.);
        line+=m.w*(1.-smoothstep(thick,thick+1.5*px,off));
        glow+=m.w*exp(-off*mix(210.,95.,u_amount))*(.22+.5*u_amount+min(.5,m.z*14.));
        // A ringing string is a soft blur as wide as it swings.
        blur+=m.w*(1.-smoothstep(belly*.1,belly*1.15+2.*px,abs(x-bend)))*step(over,0.)*smoothstep(.0015,.006,belly)*.42;
        shade=max(shade,m.w*exp(-off*42.));
        if(i<11&&u_moves[i+1].w>0.&&m.w>.02)frame=min(frame,min(rail(q,e.xy,u_ends[i+1].xy),rail(q,e.zw,u_ends[i+1].zw)));
        float peg=length(vec2(x,min(abs(at),abs(at-1.))*l));
        line+=m.w*.9*(1.-smoothstep(.0035,.0035+1.5*px,peg));
    }
    vec3 c=live(p);
    frame=u_stood*(1.-smoothstep(.0030,.0030+1.5*px,frame));
    c*=1.-.38*shade;
    c+=u_ink*(min(1.,glow)*.75+min(.6,blur)*.7);
    c=mix(c,u_ink*.82,frame*.9);
    finishStudy(mix(c,mix(u_ink,vec3(1.),.45),min(1.,line)));
}`},handfilmStudy={label:"Hand Film",band:"bass",category:"overlay",tones:["22, 14, 8","224, 168, 104"],print:640,hint:"Hold your hands apart and a strip of film runs between them, each frame a little further back in time. Bass makes it taller.",params:{filmSize:55,filmRoll:40,filmSag:35,filmTint:35,filmInk:"#e0a868"},controls:[["Height",0,100,e=>filmSize=e],["Roll",-100,100,e=>filmRoll=e],["Sag",0,100,e=>filmSag=e],["Tint",0,100,e=>filmTint=e],["Tint colour","#",e=>filmInk=e]],amount:()=>filmSize,gap:()=>.3,prepare(e,p,t){const{fx:s,key:o}=e,[n,r]=[...HODAir.hands(t)].sort((u,c)=>u.palm.x-c.palm.x),i=n&&r?r.palm.x-n.palm.x:0;if(e.up=Math.max(0,Math.min(1,(e.up||0)+(i>.22&&Math.min(n.alpha,r.alpha)>.2?t:-t)/.7)),n&&r&&i>.05){const u=(n.palm.y+r.palm.y)/2,c=Math.max(-.11*i,Math.min(.11*i,(r.palm.y-n.palm.y)/2)),_=[n.palm.x,u-c,r.palm.x,u+c,(n.size+r.size)/2],m=e.ends&&e.up?1-Math.exp(-t/.04):1;e.ends=e.ends&&!s.clock.video?.paused?e.ends.map((v,g)=>v+(_[g]-v)*m):_}const f=e.ends||[0,.5,1,.5,.1];e.roll=(e.roll||0)+t*filmRoll*.0028;const a=e.was?Math.hypot(f[0]-e.was[0]+f[2]-e.was[2],f[1]-e.was[1]+f[3]-e.was[3]):0;e.was=f,e.swing=Math.min(1,(e.swing||0)*Math.exp(-t/.7)+a*2),e.phase=(e.phase||0)+t,s.setUniform(o,"u_ends",f.slice(0,4)),s.setUniform(o,"u_size",f[4]),s.setUniform(o,"u_up",HODAir.soft(e.up)),s.setUniform(o,"u_roll",e.roll),s.setUniform(o,"u_swing",e.swing*Math.sin(e.phase*5)),s.setUniform(o,"u_wide",wideOf(s)),glide(e,"sag",filmSag/100,t),glide(e,"tint",filmTint/100,t),glide(e,"ink",inkOf(filmInk),t)},frag:AIR_HEADER+`
uniform vec4 u_ends;
uniform float u_size, u_up, u_roll, u_swing, u_sag, u_tint;
uniform vec3 u_ink;
float slab(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
void main(){
    vec2 p=vrToLocal(v_texCoord), q=p*vec2(u_wide,1.);
    vec3 c=live(p);
    float px=1.3/(vrRect().w*u_resolution.y), across=max(u_ends.z-u_ends.x,.05), t=(q.x-u_ends.x)/across, half1=u_size*(.42+.75*u_amount);
    float hang=4.*t*(1.-t), mid=mix(u_ends.y,u_ends.w,t)-u_sag*across*.32*hang+.03*u_swing*sin(6.283*t);
    float y=(q.y-mid)/half1, tall=half1;
    // Under the strip, its shadow.
    float under=(1.-smoothstep(.9,1.45,abs(y+.18)))*smoothstep(-.02,.06,t)*(1.-smoothstep(.94,1.02,t));
    c*=1.-.30*under*u_up;
    float d=max(abs(y)-1.,max(-t,t-1.)*across/tall)*tall;
    if(d<px){
        float wide1=tall*2.*.66*1.52, s=(q.x-u_ends.x)/wide1+u_roll, k=floor(s), f=fract(s)-.5;
        // Pictures stay upright; the strip only carries them up and down.
        vec2 at=vec2(f*wide1,y*tall), box=vec2(wide1*.468,tall*.66);
        float pic=1.-smoothstep(-px,px,slab(at,box,tall*.05));
        float hole=s*8., side=abs(abs(y)-.83)*tall;
        float gap1=slab(vec2((fract(hole)-.5)*wide1/8.,side),vec2(wide1*.034,tall*.085),tall*.03);
        int past1=int(mod(k,6.));
        vec2 uv=.5+at/box*.5; float shape1=(box.x/box.y)/u_wide;
        uv=.5+(uv-.5)*(shape1>1.?vec2(1.,1./shape1):vec2(shape1,1.));
        vec4 old=past(past1,uv);
        vec3 shot=mix(live(uv),old.rgb,step(.001,old.a));
        shot=mix(shot,shot*(.45+.9*u_ink)+u_ink*.05,u_tint);
        shot*=1.-.35*dot(at/box,at/box)*.6;
        vec3 strip=mix(vec3(.045,.034,.028),u_ink*.16,.35);
        strip+=u_ink*.05*smoothstep(.5,1.,sin(t*5.+y*.6+u_roll*2.));
        strip=mix(strip,shot,pic);
        strip+=vec3(1.)*.07*smoothstep(.75,1.,sin(t*7.5-1.+y*.35))*(1.-.5*pic);
        // It curls away at both ends.
        float curl=min(t,1.-t)*across/tall;
        strip*=mix(.35,1.,smoothstep(0.,.42,curl)); strip+=u_ink*.10*exp(-pow((curl-.20)*11.,2.));
        float body=(1.-smoothstep(-px,px,d))*smoothstep(-px,px,gap1);
        c=mix(c,strip,body*u_up*(.94+.06*pic));
    }
    finishStudy(c);
}`};Object.assign(STUDY_VALUES,{smokeAmount:()=>smokeAmount,smokeRise:()=>smokeRise,smokeSwirl:()=>smokeSwirl,smokeStay:()=>smokeStay,smokeInk:()=>smokeInk,moonSize:()=>moonSize,moonLight:()=>moonLight,moonTurn:()=>moonTurn,moonGlow:()=>moonGlow,moonInk:()=>moonInk,lilySize:()=>lilySize,lilyOpen:()=>lilyOpen,lilySway:()=>lilySway,lilyStem:()=>lilyStem,lilyInk:()=>lilyInk,lilyHeart:()=>lilyHeart,harpGlow:()=>harpGlow,harpStrings:()=>harpStrings,harpWhere:()=>harpWhere,harpSound:()=>harpSound,harpInk:()=>harpInk,filmSize:()=>filmSize,filmRoll:()=>filmRoll,filmSag:()=>filmSag,filmTint:()=>filmTint,filmInk:()=>filmInk}),registerStudies({airsmoke:smokeStudy,moon:moonStudy,lilies:liliesStudy,harp:harpStudy,handfilm:handfilmStudy});
