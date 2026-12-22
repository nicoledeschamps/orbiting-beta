let clonesCount=3,clonesSpread=55,clonesWay="row",clonesLate=35,clonesWait=3,cloakAmount=100,cloakBend=45,cloakEdge=35,cloakInk="#cfe6ff",cutoutsEdge=45,cutoutsLook="colour",cutoutsLift=50,cutoutsPaper="#f6f1e7";const CLONES_LEFT=4;function leaveClone(e,u){const{fx:t}=e,o=e.box;e.left||(e.left={list:[],next:0,since:0});const{left:s}=e,n=t.stamp;s.stamp!=null&&n<s.stamp&&(s.list=[]),s.since+=Math.max(0,Math.min(.1,n-(s.stamp??n))),s.stamp=n;const p=s.list.every(m=>m.gone||Math.abs(m.x-o[0])>Math.max(.08,o[3]*.8));if(!e.present||s.since<clonesWait||!p||e.maskStamp!==n)return;s.since=0;const c=s.next;s.next=(s.next+1)%CLONES_LEFT;const r=s.list[c],l=r?.pic||e.target(t.width,t.height);t.setTexture("_portrait","u_mask",e.mask.tex),t.setUniform("_portrait","u_present",1),e.pass("_portrait",u,l),s.list[c]={pic:l,x:o[0],alpha:0}}const clonesStudy={label:"Clones",band:"bass",category:"overlay",tones:["30, 36, 44","214, 224, 232"],print:640,hint:"Copies of you stand beside you, each a beat late, so a wave travels down the row. Or leave one behind wherever you stop. Bass spreads them.",params:{clonesSpread:55,clonesCount:3,clonesWay:"row",clonesLate:35,clonesWait:3},controls:[["Spread",0,100,e=>clonesSpread=e],["Copies",1,6,e=>clonesCount=e],["How",[["row","In a row"],["stay","Left behind"]],e=>clonesWay=e],["Late by",0,100,e=>clonesLate=e],["Leave one every (s)",1,8,e=>clonesWait=e]],amount:()=>clonesSpread,person:()=>!0,gap:()=>.07+.004*clonesLate,prepare(e,u,t){const{fx:o,key:s}=e;o.setUniform(s,"u_x",personBox(e,t)[0]),e.row=Math.max(0,Math.min(1,(e.row??(clonesWay==="row"?1:0))+(clonesWay==="row"?t:-t)/.8)),o.setUniform(s,"u_row",e.row*e.row*(3-2*e.row)),glide(e,"count",clonesCount,t,1.6),clonesWay==="stay"&&leaveClone(e,u);const n=e.left?.list||[],p=[];for(let c=0;c<CLONES_LEFT;c++){const r=n[c],l=r&&(clonesWay!=="stay"||n.length===CLONES_LEFT&&c===e.left.next&&e.left.since>clonesWait-1);r&&(r.alpha=Math.max(0,Math.min(1,r.alpha+(l?-t:t)/.8)),r.gone=l),o.setTexture(s,"u_left"+c,r?.pic.tex||u),p.push(r?r.alpha*r.alpha*(3-2*r.alpha):0)}o.setUniform(s,"u_there",p)},frag:STUDY_HEADER+`
uniform sampler2D u_left0,u_left1,u_left2,u_left3;
uniform float u_x,u_count,u_row;
uniform vec4 u_there;
void main(){
    vec2 p=vrToLocal(v_texCoord);
    vec3 now=texture(u_texture,v_texCoord).rgb, c=now;
    vec4 a=texture(u_left0,v_texCoord),b=texture(u_left1,v_texCoord),d=texture(u_left2,v_texCoord),e=texture(u_left3,v_texCoord);
    c=mix(c,a.rgb,a.a*u_there.x); c=mix(c,b.rgb,b.a*u_there.y); c=mix(c,d.rgb,d.a*u_there.z); c=mix(c,e.rgb,e.a*u_there.w);
    // Furthest first: one to the left, one to the right, and out from there.
    for(int i=5;i>=0;i--){
        float f=float(i), here=clamp(u_count-f,0.,1.)*u_row;
        if(here<=0.)continue;
        float ring=floor(f*.5)+1., side=mod(f,2.)<.5?-1.:1., size=pow(.90,ring);
        vec2 at=vec2(u_x+side*ring*(.10+.26*u_amount),.0);
        vec4 one=past(i,vec2(u_x+(p.x-at.x)/size,p.y/size));
        c*=1.-.10*one.a*here;
        c=mix(c,one.rgb*(1.-.06*ring),one.a*here);
    }
    finishStudy(mix(c,now,person(p)));
}`},PLATE_PASS=BODY_HEADER+`
uniform float u_take;
void main(){
    vec2 p=vrToLocal(v_texCoord);
    vec4 old=texture(u_old,v_texCoord);
    float near=person(p);
    for(int i=0;i<12;i++){float a=float(i)*.5236,r=i%2==0?.022:.045;near=max(near,person(p+r*vec2(cos(a)*.6,sin(a))));}
    float room=1.-smoothstep(.02,.2,near);
    vec3 now=texture(u_texture,v_texCoord).rgb;
    // Stored thin where it has not been seen yet, so the gaps fill from their edges.
    float k=old.a<.02?1.:u_take;
    fragColor=mix(old,vec4(now,1.),room*k);
}`;function cloakPlate(e){const{fx:u}=e,t=u.gl,o=u._createTexture(),s=t.createFramebuffer(),n=1+Math.floor(Math.log2(Math.max(u.width,u.height)));return e.targets.push({tex:o,fbo:s}),t.bindTexture(t.TEXTURE_2D,o),t.texStorage2D(t.TEXTURE_2D,n,t.RGBA8,u.width,u.height),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR_MIPMAP_LINEAR),t.bindFramebuffer(t.FRAMEBUFFER,s),t.framebufferTexture2D(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,t.TEXTURE_2D,o,0),t.clearBufferfv(t.COLOR,0,[0,0,0,0]),{tex:o,fbo:s,w:u.width,h:u.height}}const cloakStudy={label:"Cloak",band:"bass",category:"overlay",tones:["24, 32, 38","207, 230, 255"],hint:"You turn to glass and the room shows through. Step aside once so it can learn what is behind you. In a pinched box, only the part inside it disappears. Bass makes you vanish further.",params:{cloakAmount:100,cloakBend:45,cloakEdge:35,cloakInk:"#cfe6ff"},controls:[["Invisible",0,100,e=>cloakAmount=e],["Bend",0,100,e=>cloakBend=e],["Edge light",0,100,e=>cloakEdge=e],["Edge colour","#",e=>cloakInk=e]],amount:()=>cloakAmount,person:()=>!0,prepare(e,u,t){const{fx:o,key:s}=e,n=o.gl;if(!o.programs.get("_plate")&&!o.registerEffect("_plate",VERT_PASSTHROUGH,PLATE_PASS))throw Error("No plate");if(e.rooms||(e.rooms=[cloakPlate(e),cloakPlate(e)]),e.stamp!=null&&(o.stamp<e.stamp||o.stamp-e.stamp>1)&&(e.fresh=1),e.stamp=o.stamp,e.known||(e.known=0),e.present){e.known+=t;const[p,c]=e.rooms;o.setTexture("_plate","u_old",p.tex),o.setTexture("_plate","u_mask",e.mask.tex),o.setUniform("_plate","u_present",1),o.setUniform("_plate","u_take",1-Math.exp(-t/.35)),e.pass("_plate",u,c),n.bindTexture(n.TEXTURE_2D,c.tex),n.generateMipmap(n.TEXTURE_2D),n.bindTexture(n.TEXTURE_2D,null),e.rooms.reverse()}e.up=Math.max(0,Math.min(1,(e.up||0)+(e.present?t:-t)/1.2)),o.setTexture(s,"u_room",e.rooms[0].tex),o.setUniform(s,"u_up",e.up*e.up*(3-2*e.up)),turn(e,t),glide(e,"bend",cloakBend/100,t),glide(e,"edge",cloakEdge/100,t),glide(e,"ink",inkOf(cloakInk),t)},frag:STUDY_HEADER+`
uniform sampler2D u_room;
uniform float u_up,u_bend,u_edge;
uniform vec3 u_ink;
// The room as it was seen. Where it never was, the walls on either side fold in, like thick glass.
vec4 seen(vec2 p,float lod){vec4 one=textureLod(u_room,vrClampInner(vrToCanvas(p),u_resolution),lod);return vec4(one.rgb/max(one.a,.02),one.a);}
vec4 fold(vec2 p,vec2 way){
    for(int i=1;i<46;i++){
        float d=float(i)*.021;
        vec2 x=p+way*d;
        if(min(x.x,x.y)<.004||max(x.x,x.y)>.996)break;
        if(seen(x,4.5).a<.82)continue;   // slivers are skipped
        // Close in on the exact edge, or the fold shows as steps.
        float low=d-.021;
        for(int k=0;k<6;k++){float mid=.5*(low+d);if(seen(p+way*mid,4.5).a<.82)low=mid;else d=mid;}
        vec2 to=abs(p+way*(2.*d+.01)); to=1.-abs(1.-to);
        vec4 far=seen(to,1.5), near=seen(p+way*(d+.012),4.);
        return vec4(mix(near.rgb,far.rgb,smoothstep(.5,.95,far.a)),1./(d*d+.002));
    }
    return vec4(0.);
}
vec3 room(vec2 p){
    vec4 one=seen(p,0.); float known=smoothstep(.5,.98,one.a);
    if(known>=1.)return one.rgb;
    vec4 a=fold(p,vec2(-1.,0.)),b=fold(p,vec2(1.,0.)),c=fold(p,vec2(0.,1.))*vec4(1.,1.,1.,.6);
    float all=a.a+b.a+c.a;
    vec3 fill=all>0.?(a.rgb*a.a+b.rgb*b.a+c.rgb*c.a)/all:seen(p,9.).rgb;
    return mix(fill,one.rgb,known);
}
float wide(vec2 p,float r){float s=0.;for(int i=0;i<8;i++){float a=float(i)*.785;s+=person(p+r*vec2(cos(a)*.6,sin(a)));}return s*.125;}
void main(){
    vec2 p=vrToLocal(v_texCoord);
    float m=person(p), e=.014;
    vec3 now=texture(u_texture,v_texCoord).rgb;
    if(m<=0.&&wide(p,.02)<=0.){finishStudy(now);return;}
    vec2 g=vec2(wide(p+vec2(e,0.),.03)-wide(p-vec2(e,0.),.03),wide(p+vec2(0.,e),.03)-wide(p-vec2(0.,e),.03));
    float l=lightness(now), lx=lightness(live(p+vec2(.004,0.)))-l, ly=lightness(live(p+vec2(0.,.004)))-l;
    // Folds in your clothes still catch, like water over glass.
    vec2 fold=vec2(lx,ly)*.20;
    vec2 slow=.004*vec2(sin(p.y*34.+u_phase*1.2),cos(p.x*27.-u_phase));
    vec2 off=(g*.16+fold+slow)*u_bend*1.5;
    vec3 back=room(p+off);
    float rim=smoothstep(.02,.3,length(g))*smoothstep(.02,.35,m)*(1.-smoothstep(.55,.98,m));
    back+=(u_ink*(rim*.75+clamp((lx-ly)*1.2,0.,.16))*u_edge)*(1.-.75*lightness(back));
    finishStudy(mix(now,back,smoothstep(.08,.6,m)*u_amount*u_up));
}`},CUTS=6,cutoutsStudy={label:"Cutouts",band:"bass",category:"overlay",tones:["58, 48, 40","246, 241, 231"],hint:"Pinch and drag a box. When you let go, that piece of the picture is cut out and stays. Pinch inside it to carry it somewhere else. Bass lifts it.",params:{cutoutsLift:50,cutoutsEdge:45,cutoutsLook:"colour",cutoutsPaper:"#f6f1e7"},controls:[["Lift",0,100,e=>cutoutsLift=e],["Paper edge",0,100,e=>cutoutsEdge=e],["Print",[["colour","Colour"],["mono","Black and white"],["ink","Two inks"]],e=>cutoutsLook=e],["Paper colour","#",e=>cutoutsPaper=e]],amount:()=>cutoutsLift,prepare(e,u,t){const{fx:o,key:s}=e,n=o.gl,p=(window.HODFrame?.shapes()||[]).filter(i=>i.id);window.HODYou.wake(),e.cuts||(e.cuts=[]),e.read||(e.read=(()=>{const i=n.createFramebuffer();return e.targets.push({tex:null,fbo:i}),i})());const c=({pts:i})=>{const a=i.map(h=>(h.x-videoX)/videoW),f=i.map(h=>1-(h.y-videoY)/videoH);return[Math.min(...a),Math.min(...f),Math.max(...a),Math.max(...f)]},r=i=>p.some(a=>a.id===i.id);e.spare=[...e.spare||[],...e.cuts.filter(i=>!r(i)).map(i=>i.pic)],e.cuts=e.cuts.filter(r);for(const i of p){let a=e.cuts.find(f=>f.id===i.id);if(!a&&!i.held&&i.alpha===1&&e.cuts.length<CUTS){const f=e.spare.pop()||e.target(o.width,o.height);n.bindFramebuffer(n.READ_FRAMEBUFFER,e.read),n.framebufferTexture2D(n.READ_FRAMEBUFFER,n.COLOR_ATTACHMENT0,n.TEXTURE_2D,u,0),n.bindFramebuffer(n.DRAW_FRAMEBUFFER,f.fbo),n.blitFramebuffer(0,0,o.width,o.height,0,0,o.width,o.height,n.COLOR_BUFFER_BIT,n.NEAREST),n.bindFramebuffer(n.FRAMEBUFFER,null),a={id:i.id,pic:f,from:c(i),alpha:0},e.cuts=[...e.cuts,a]}if(a){const f=1-.75*i.heavy;a.at=c(i),a.alpha+=Math.max(-t/.6,Math.min(t/.9,f-a.alpha))}}const l=[],m=[],d=[];for(let i=0;i<CUTS;i++){const a=e.cuts[i];l.push(...a?.at||[0,0,0,0]),m.push(...a?.from||[0,0,1,1]),d.push(a?a.alpha*a.alpha*(3-2*a.alpha):0),o.setTexture(s,"u_cut"+i,a?.pic.tex||u)}pour(e,"u_at",l,"4"),pour(e,"u_from",m,"4"),pour(e,"u_there",d,"1");const _=e.looks||(e.looks=[0,0]);o.setUniform(s,"u_look",e.looks=_.map((i,a)=>Math.max(0,Math.min(1,i+(["mono","ink"][a]===cutoutsLook?t:-t)/.7)))),glide(e,"paper",inkOf(cutoutsPaper),t),glide(e,"edge",cutoutsEdge/100,t)},frag:STUDY_HEADER+`
uniform sampler2D u_cut0,u_cut1,u_cut2,u_cut3,u_cut4,u_cut5;
uniform vec4 u_at[6],u_from[6];
uniform float u_there[6],u_edge;
uniform vec2 u_look;
uniform vec3 u_paper;
vec3 cut(int i,vec2 p){
    vec2 uv=vrClampInner(vrToCanvas(p),u_resolution);
    return i==0?texture(u_cut0,uv).rgb:i==1?texture(u_cut1,uv).rgb:i==2?texture(u_cut2,uv).rgb:i==3?texture(u_cut3,uv).rgb:i==4?texture(u_cut4,uv).rgb:texture(u_cut5,uv).rgb;
}
void main(){
    vec2 p=vrToLocal(v_texCoord), a=shape();
    vec3 c=texture(u_texture,v_texCoord).rgb;
    float px=1./(vrRect().w*u_resolution.y);
    for(int i=0;i<6;i++){
        vec4 r=u_at[i];
        if(u_there[i]<=0.||p.x<r.x||p.x>r.z||p.y<r.y||p.y>r.w)continue;
        vec2 t=(p-r.xy)/max(r.zw-r.xy,vec2(1e-4));
        vec2 in1=min(p-r.xy,r.zw-p)*a; float d=min(in1.x,in1.y);
        // Scissors wobble a little; the wobble belongs to the piece.
        float wob=.0025*sin(t.x*31.+float(i)*4.)+.002*sin(t.y*43.+float(i)), rim=.002+.022*u_edge+wob*u_edge;
        vec3 one=cut(i,mix(u_from[i].xy,u_from[i].zw,t));
        float l=lightness(one);
        one=mix(one,vec3(smoothstep(.02,.95,l)),u_look.x);
        one=mix(one,mix(vec3(.11,.13,.22),mix(vec3(.88,.35,.29),u_paper,smoothstep(.35,.8,l)),smoothstep(.12,.42,l)),u_look.y);
        one*=1.+.10*u_amount*(t.y-.5);
        one=mix(u_paper*(.93+.07*t.y),one,smoothstep(rim-px,rim+px,d));
        // The lifted edge shades the picture inside it.
        one*=1.-.28*u_amount*smoothstep(rim+.012,rim,d)*step(rim,d);
        c=mix(c,one,u_there[i]);
    }
    finishStudy(c);
}`};window.HODYou=(function(){"use strict";let e=-1/0;return{wake(){const u=performance.now();u-e>1500&&!handsEnabled&&document.getElementById("hand-toggle")?.click(),e=u}}})(),Object.assign(STUDY_VALUES,{clonesSpread:()=>clonesSpread,clonesCount:()=>clonesCount,clonesWay:()=>clonesWay,clonesLate:()=>clonesLate,clonesWait:()=>clonesWait,cloakAmount:()=>cloakAmount,cloakBend:()=>cloakBend,cloakEdge:()=>cloakEdge,cloakInk:()=>cloakInk,cutoutsLift:()=>cutoutsLift,cutoutsEdge:()=>cutoutsEdge,cutoutsLook:()=>cutoutsLook,cutoutsPaper:()=>cutoutsPaper}),registerStudies({clones:clonesStudy,cloak:cloakStudy,cutouts:cutoutsStudy});
