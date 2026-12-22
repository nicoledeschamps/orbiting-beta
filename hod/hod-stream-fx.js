let sortReach=55,sortLength=70,sortAxis="down",sortKeep="off",streamPull=50,streamSize=45,streamTrail=60,streamTint=40,streamWarm="#e8895a",streamCool="#7fc4d6",streamFront="on";const SORT_TILE=256,SORT_GLSL=`
uniform float u_across;
ivec2 size(){return textureSize(u_texture,0);}
float hash1(float n){return fract(sin(n*127.1)*43758.5453);}
int shift(ivec2 p){int line=u_across>.5?p.y:p.x;return int(hash1(float(line/2))*256.);}
int along(ivec2 p){return (u_across>.5?p.x:p.y)+shift(p);}
ivec2 step1(int n){return u_across>.5?ivec2(n,0):ivec2(0,n);}
bool inside(ivec2 p){return all(greaterThanEqual(p,ivec2(0)))&&all(lessThan(p,size()));}
float light(vec3 c){return dot(c,vec3(.299,.587,.114));}
`,SORT_PASSES={_sortMark:`
uniform sampler2D u_mask;
uniform vec2 u_size;
uniform float u_low, u_longest, u_keep, u_across;
float light(vec3 c){return dot(c,vec3(.299,.587,.114));}
float hash1(float n){return fract(sin(n*127.1)*43758.5453);}
ivec2 step1(int n){return u_across>.5?ivec2(n,0):ivec2(0,n);}
bool joins(ivec2 p){
    if(any(lessThan(p,ivec2(0)))||any(greaterThanEqual(p,ivec2(u_size))))return false;
    vec2 uv=(vec2(p)+.5)/u_size, one=vec2(step1(1))/u_size;
    float l=(light(texture(u_texture,uv-one).rgb)+2.*light(texture(u_texture,uv).rgb)+light(texture(u_texture,uv+one).rgb))*.25;
    vec2 at=vrToLocal(uv);
    // Many clips have a dark line at the very edge; sorted, it would pepper the picture with specks.
    if(any(greaterThan(abs(at-.5),vec2(.494))))return false;
    return l>u_low+8.*u_keep*texture(u_mask,vec2(at.x,1.-at.y)).r;
}
void main(){
    ivec2 p=ivec2(gl_FragCoord.xy);
    int line=u_across>.5?p.y:p.x, at=((u_across>.5?p.x:p.y)+int(hash1(float(line/2))*256.))%256;
    bool first=!joins(p)||!joins(p-step1(1))||at%int(u_longest)==0;
    fragColor=vec4(texture(u_texture,(vec2(p)+.5)/u_size).rgb,first?float(at)/255.:0.);
}`,_sortStart:`
uniform float u_jump;
${SORT_GLSL}
void main(){
    ivec2 p=ivec2(gl_FragCoord.xy);
    vec4 c=texelFetch(u_texture,p,0);
    int n=int(u_jump);
    ivec2 q=p-step1(n);
    if(along(p)%256>=n&&inside(q))c.a=max(c.a,texelFetch(u_texture,q,0).a);
    fragColor=c;
}`,_sortSwap:`
uniform float u_block, u_flip;
${SORT_GLSL}
void main(){
    ivec2 p=ivec2(gl_FragCoord.xy);
    vec4 mine=texelFetch(u_texture,p,0);
    int block=int(u_block), i=along(p)%256, r=i%block;
    int other=u_flip>.5?i-r+block-1-r:(r<block/2?i+block/2:i-block/2);
    ivec2 q=p+step1(other-i);
    fragColor=mine;
    if(!inside(q))return;
    vec4 theirs=texelFetch(u_texture,q,0);
    float a=round(mine.a*255.)+.98*light(mine.rgb), b=round(theirs.a*255.)+.98*light(theirs.rgb);
    if(other>i?b<a:b>a)fragColor=theirs;
}`},spansortStudy={label:"Pixel Sort",band:"bass",category:"pattern",tones:["255, 200, 50","50, 100, 255"],hint:"Bright parts of the picture melt into long sorted streaks. Bass makes them reach further.",params:{sortReach:55,sortLength:70,sortAxis:"down",sortKeep:"off"},controls:[["Reach",0,100,e=>sortReach=e],["Streak length",0,100,e=>sortLength=e],["Direction",[["down","Down"],["across","Across"]],e=>sortAxis=e],["Keep me clear",[["off","Off"],["on","On"]],e=>sortKeep=e]],amount:()=>sortReach,person:()=>sortKeep==="on",prepare(e,n,s){const{fx:t,key:u}=e;if(!e.sorted){const r=Math.min(1,960/Math.max(t.width,t.height));e.sorted=[0,1].map(()=>e.target(Math.round(t.width*r),Math.round(t.height*r)))}const l=sortAxis==="across"?1:0,h=Object.keys(SORT_PASSES);for(const r of h)t.setUniform(r,"u_across",l);let[a,c]=e.sorted;const o=(r,i)=>{e.pass(r,i,c),[a,c]=[c,a]};t.setUniform("_sortMark","u_size",[a.w,a.h]),t.setUniform("_sortMark","u_low",.86-.8*e.value),t.setUniform("_sortMark","u_longest",Math.round(16+240*sortLength/100)),t.setUniform("_sortMark","u_keep",sortKeep==="on"&&e.present?1:0),t.setTexture("_sortMark","u_mask",sortKeep==="on"?e.mask.tex:t.sourceTexture),o("_sortMark",n);for(let r=1;r<SORT_TILE;r*=2)t.setUniform("_sortStart","u_jump",r),o("_sortStart",a.tex);for(let r=2;r<=SORT_TILE;r*=2)for(let i=r;i>1;i/=2)t.setUniform("_sortSwap","u_block",i),t.setUniform("_sortSwap","u_flip",i===r?1:0),o("_sortSwap",a.tex);t.setTexture(u,"u_sorted",a.tex)},frag:STUDY_HEADER+`
uniform sampler2D u_sorted;
void main(){
    vec3 now=texture(u_texture,v_texCoord).rgb;
    ivec2 size=textureSize(u_sorted,0);
    vec3 c=texelFetch(u_sorted,clamp(ivec2(v_texCoord*vec2(size)),ivec2(0),size-1),0).rgb;
    // Where the sort left a pixel alone, keep the full-size picture.
    vec3 d=abs(c-texture(u_texture,(floor(v_texCoord*vec2(size))+.5)/vec2(size)).rgb);
    finishStudy(mix(now,c,smoothstep(.01,.05,max(d.r,max(d.g,d.b)))));
}`},STREAM_PASS=`
uniform float u_scale, u_pull, u_fresh, u_travel, u_grain;
uniform vec2 u_shape;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){
    vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
}
// Each grain swells and fades on its own beat, so the paint keeps moving while the whole stays even.
float grain(vec2 cell){return abs(fract(hash(cell)+u_grain)*2.-1.);}
float hill(vec2 p){return noise(p+vec2(u_travel,-.6*u_travel))+.45*noise(p*2.1+vec2(7.3-.8*u_travel,2.1));}
void main(){
    vec2 local=vrToLocal(v_texCoord), p=local*u_shape*u_scale;
    float e=.02;
    // The current runs along the hills of a slow noise, so it never piles up or runs dry.
    vec2 v=vec2(hill(p+vec2(0,e))-hill(p-vec2(0,e)),hill(p-vec2(e,0))-hill(p+vec2(e,0)))/(2.*e);
    vec2 uv=vrToCanvas(local-v*u_pull/u_shape);
    vec3 before=texture(u_old,vrClampInner(uv,u_resolution)).rgb;
    vec3 now=texture(u_texture,v_texCoord).rgb;
    // Uneven paint, so plain walls and skies show the current too.
    now*=.70+.55*grain(floor(local*u_shape*95.)+3.);
    // The grain decides where new colour enters: that is what draws the strands.
    float strand=pow(grain(floor(local*u_shape*230.)),5.)*5.2+.10;
    fragColor=vec4(mix(before,now,min(1.,u_fresh*strand)),1.);
}`,streamsStudy={label:"Flow Field",band:"bass",category:"distortion",tones:["232, 137, 90","127, 196, 214"],hint:"The picture runs like brushed paint around you while you stay clear. Bass quickens the current.",params:{streamPull:50,streamSize:45,streamTrail:60,streamTint:40,streamWarm:"#e8895a",streamCool:"#7fc4d6",streamFront:"on"},controls:[["Current",0,100,e=>streamPull=e],["Swirl size",0,100,e=>streamSize=e],["Trail",0,100,e=>streamTrail=e],["Colour strength",0,100,e=>streamTint=e],["Warm colour","#",e=>streamWarm=e],["Cool colour","#",e=>streamCool=e],["Keep me clear",[["on","On"],["off","Off"]],e=>streamFront=e]],amount:()=>streamPull,person:()=>streamFront==="on",prepare(e,n,s){const{fx:t,key:u}=e,[,,l,h]=t._computeVideoRect(),a=[l*t.width/(h*t.height),1];if(!e.stream){const o=Math.min(1,960/Math.max(t.width,t.height));e.stream=[0,1].map(()=>e.target(Math.round(t.width*o),Math.round(t.height*o))),e.pass("passthrough",n,e.stream[0])}const c=glide(e,"size",6.2-.047*streamSize,s,1.2);if(s>0){e.travel=(e.travel||0)+s*(.03+.05*e.value),e.grain=((e.grain||0)+s*(.1+.3*e.value))%1;const o=(r,i)=>t.setUniform("_stream",r,i);o("u_grain",e.grain),o("u_scale",c),o("u_travel",e.travel),o("u_shape",a),o("u_pull",s*(.03+.3*e.value)/c*2),o("u_fresh",1-Math.exp(-s/(.12+1.5*streamTrail/100))),t.setTexture("_stream","u_old",e.stream[0].tex),e.pass("_stream",n,e.stream[1]),e.stream.reverse()}t.setTexture(u,"u_old",e.stream[0].tex),t.setUniform(u,"u_shape",a),streamFront==="off"&&(t.setTexture(u,"u_mask",t.sourceTexture),t.setUniform(u,"u_present",0)),glide(e,"tint",streamTint/100,s),glide(e,"warm",inkOf(streamWarm),s,.9),glide(e,"cool",inkOf(streamCool),s,.9)},frag:STUDY_HEADER+`
uniform float u_tint;
uniform vec3 u_warm, u_cool;
void main(){
    vec2 p=vrToLocal(v_texCoord);
    vec2 d=1.4/vec2(textureSize(u_old,0));
    vec3 c=texture(u_old,v_texCoord).rgb;
    // Light the strands from one side so they read as paint, not blur.
    float ridge=lightness(texture(u_old,v_texCoord+d).rgb)-lightness(texture(u_old,v_texCoord-d).rgb);
    c*=1.+clamp(ridge*3.,-.34,.34);
    float l=lightness(c);
    vec3 ink=mix(u_cool*(.25+.95*l),u_warm*(.25+1.05*l),smoothstep(.25,.75,l+.18*(p.x-.5)));
    c=mix(c,ink,u_tint*.85);
    finishStudy(mix(c,texture(u_texture,v_texCoord).rgb,person(p)));
}`},STREAM_EFFECTS={spansort:spansortStudy,streams:streamsStudy};Object.assign(STUDY_EFFECTS,STREAM_EFFECTS),Object.assign(STUDY_VALUES,{sortReach:()=>sortReach,sortLength:()=>sortLength,sortAxis:()=>sortAxis,sortKeep:()=>sortKeep,streamPull:()=>streamPull,streamSize:()=>streamSize,streamTrail:()=>streamTrail,streamTint:()=>streamTint,streamWarm:()=>streamWarm,streamCool:()=>streamCool,streamFront:()=>streamFront}),registerStudies(STREAM_EFFECTS);function registerStreamPasses(e){for(const[n,s]of Object.entries(SORT_PASSES))e.registerEffect(n,VERT_PASSTHROUGH,MOTION_HEADER+s);e.registerEffect("_stream",VERT_PASSTHROUGH,MOTION_HEADER+STREAM_PASS)}
