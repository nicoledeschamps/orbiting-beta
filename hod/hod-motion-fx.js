const MOTION_HEADER=`#version 300 es
precision highp float;
precision highp int;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture, u_old;
uniform vec2 u_resolution;
uniform float u_opacity;
${VIDEO_RECT_GLSL}
`,MOTION_PROGRAMS={_subject:MOTION_HEADER+`
uniform sampler2D u_mask;
uniform float u_dx, u_decay, u_present;
void main() {
    vec2 local=vrToLocal(v_texCoord);
    vec2 prev=v_texCoord-vec2(u_dx,0.);
    vec2 bounded=vrClampInner(prev,u_resolution);
    vec4 trail=texture(u_old,bounded)*u_decay;
    if(abs(bounded.x-prev.x)>.51/u_resolution.x) trail=vec4(0.);
    float a=texture(u_mask,vec2(local.x,1.-local.y)).r*u_present;
    fragColor=vec4(texture(u_texture,v_texCoord).rgb*a,a)+(1.-a)*trail;
}`,_matte:MOTION_HEADER+`
void main() {
    float m=0., total=0.;
    for(int j=-2;j<=2;j++) for(int i=-2;i<=2;i++) {
        float w=exp(-.42*float(i*i+j*j));
        m+=w*texture(u_texture,v_texCoord+vec2(i,j)*.0046).r;
        total+=w;
    }
    fragColor=vec4(smoothstep(.26,.74,m/total),0.,0.,1.);
}`,_luma:MOTION_HEADER+`
void main() {
    vec3 c = texture(u_texture,vrClampInner(v_texCoord,u_resolution)).rgb;
    fragColor = vec4(dot(c,vec3(.299,.587,.114)),0.,0.,1.);
}`,_vectors:MOTION_HEADER+`
float cost(ivec2 p, ivec2 d) {
    ivec2 end = textureSize(u_texture,0)-1;
    float sum = 2.*float(abs(d.x)+abs(d.y));
    for(int j=1;j<12;j+=3) for(int i=1;i<12;i+=3) {
        ivec2 q = min(p+ivec2(i,j),end);
        sum += 255.*abs(texelFetch(u_texture,q,0).r-texelFetch(u_old,clamp(q+d,ivec2(0),end),0).r);
    }
    return sum;
}
void main() {
    ivec2 p=ivec2(gl_FragCoord.xy)*12, motion=ivec2(0);
    float initial=cost(p,motion), best=initial;
    if(initial>75.) {
        for(int pass=0;pass<2;pass++) {
            int r=pass==0?12:1, stride=pass==0?3:1;
            ivec2 center=motion;
            for(int j=-r;j<=r;j+=stride) for(int i=-r;i<=r;i+=stride) {
                ivec2 d=center+ivec2(i,j);
                float score=cost(p,d);
                if(score<best) {best=score; motion=d;}
            }
        }
        if(best>initial*.83 || best>600.) motion=ivec2(0);
    }
    fragColor=vec4((vec2(motion)+128.)/255.,0.,1.);
}`,_carry:MOTION_HEADER+`
uniform sampler2D u_vectors;
uniform vec2 u_size;
uniform float u_drag, u_fresh;
void main() {
    ivec2 cell=ivec2(v_texCoord*u_size/12.);
    vec2 d=round(texelFetch(u_vectors,cell,0).rg*255.)-128.;
    vec2 uv=v_texCoord+round(d*(.65+1.05*u_drag))/u_size;
    vec3 prior=texture(u_old,vrClampInner(uv,u_resolution)).rgb;
    fragColor=vec4(mix(prior,texture(u_texture,v_texCoord).rgb,u_fresh),1.);
}`,_motionMix:MOTION_HEADER+`
void main() {
    vec4 live=texture(u_texture,v_texCoord);
    vec4 carried=texture(u_old,v_texCoord);
    fragColor=vec4(mix(live.rgb,carried.rgb+live.rgb*(1.-carried.a),u_opacity),1.);
}`};class MotionLayer{constructor(e,t){this.fx=e,this.key=t,this.targets=[],this.amount=0}target(e,t,s=!1){const i=this.fx.gl,o=this.fx._createTexture(),a=i.createFramebuffer();if(this.targets.push({tex:o,fbo:a}),!o||!a)throw Error("No texture");if(i.bindTexture(i.TEXTURE_2D,o),i.texStorage2D(i.TEXTURE_2D,1,s?i.R8:i.RGBA8,e,t),i.bindFramebuffer(i.FRAMEBUFFER,a),i.framebufferTexture2D(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0,i.TEXTURE_2D,o,0),i.checkFramebufferStatus(i.FRAMEBUFFER)!==i.FRAMEBUFFER_COMPLETE)throw Error("No framebuffer");return{tex:o,fbo:a,w:e,h:t}}dispose(){const e=this.fx.gl;this.prints?.dispose();for(const t of[this.depth,this.inks])t&&e.deleteRenderbuffer(t);for(const{tex:t,fbo:s}of this.targets)e.deleteFramebuffer(s),e.deleteTexture(t);this.targets.length=0}pass(e,t,s){this.fx._renderPass(this.fx.programs.get(e),t,s.fbo,1,s.w,s.h)}analyse(){const e=this.fx,t=e.gl;if(this.analysisTime===e.stamp)return;if(!this.luma){const o=384/Math.max(e.width,e.height),a=Math.max(1,Math.round(e.width*o)),h=Math.max(1,Math.round(e.height*o));this.luma=[this.target(a,h,!0),this.target(a,h,!0)],this.vectors=this.target(Math.ceil(a/12),Math.ceil(h/12))}const[s,i]=this.luma;t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,e.sourceTexture),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!0),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,p5Canvas),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!1),e._videoRect=e._computeVideoRect(),this.pass("_luma",e.sourceTexture,s),this.analysisTime!=null&&(e.setTexture("_vectors","u_old",i.tex),this.pass("_vectors",s.tex,this.vectors)),this.luma.reverse(),this.analysisTime=e.stamp}advance(e,t){const s=this.time==null?0:Math.max(0,this.fx.stamp-this.time),i=Math.min(.1,s)*t;return this.value=this.value==null||this.fx.clock.video?.paused?e:Math.max(this.value-i,Math.min(this.value+i,e)),this.time=this.fx.stamp,s}samplePerson(){const e=this.fx,t=e.gl;if(this.mask||(this.mask=this.target(128,128,!0),this.bytes=new Uint8Array(16384),this.sample=document.createElement("canvas"),this.sample.width=this.sample.height=256,HODPersonMask.invalidate()),this.maskTime!==e.stamp){this.maskTime=e.stamp;const[i,o,a,h]=e._computeVideoRect();this.sample.getContext("2d").drawImage(p5Canvas,i*e.width,(1-o-h)*e.height,a*e.width,h*e.height,0,0,256,256);const u=sampleMotionPerson(this.sample),r=!!u&&HODPersonMask.state().status==="tracking",n=HODPersonMask.state().lastRun??e.stamp;r&&n!==this.inference&&(this.inference=n,this.maskStamp=e.stamp),this.present=this.followPerson(r?u:null),this.present&&(t.bindTexture(t.TEXTURE_2D,this.mask.tex),t.texSubImage2D(t.TEXTURE_2D,0,0,0,128,128,t.RED,t.UNSIGNED_BYTE,this.bytes),this.smooth||(this.smooth=this.target(384,384,!0)),this.pass("_matte",this.mask.tex,this.smooth))}const s=HODPersonMask.state().status;s==="error"&&(e.delayWarning="Person effects bypassed. Person detection unavailable."),s==="loading"&&(e.delayWarning="Waiting for person detection.")}followPerson(e){const{bytes:t,fx:s}=this,i=this.followTime==null?0:Math.min(.1,Math.max(0,s.stamp-this.followTime));this.followTime=s.stamp;const o=new Float32Array(9);for(let r=0;r<t.length;r++){const n=r%128,l=r>>7;o[(l*3>>7)*3+(n*3>>7)]+=Math.abs((e?e[r]:0)-t[r]/255)}const a=Math.max(...o)/(t.length/9);this.seen?a>.5?this.easing=!0:a<.02&&(this.easing=!1):this.easing=!1;const h=this.easing?Math.max(1,255*i/.9):255;let u=!1;for(let r=0;r<t.length;r++){const n=e?Math.round(e[r]*255):0;t[r]+=Math.max(-h,Math.min(h,n-t[r])),t[r]&&(u=!0)}return this.seen||(this.seen=!!e),u}trail(e){const t=this.fx,s=this.advance(feedbackDrift,90);if(this.history||(this.history=[this.target(t.width,t.height),this.target(t.width,t.height)]),s>0||!this.painted){const i=this.present?feedbackHalfLife:Math.min(.25,feedbackHalfLife);t.setUniform("_subject","u_dx",this.value*s/768),t.setUniform("_subject","u_decay",this.painted?Math.pow(.5,s/i):0),t.setUniform("_subject","u_present",this.present?1:0),t.setTexture("_subject","u_mask",this.mask.tex),t.setTexture("_subject","u_old",this.history[0].tex),this.pass("_subject",e,this.history[1]),this.history.reverse(),this.painted=!0}return t.setTexture("_motionMix","u_old",this.history[0].tex),t.programs.get("_motionMix")}carry(e){const t=this.fx,s=this.advance(datamoshDrag/100,1);if(!this.history)this.history=[this.target(t.width,t.height),this.target(t.width,t.height)],this.elapsed=0,this.pass("passthrough",e,this.history[0]);else if(s>0){this.elapsed+=s,this.recovery==null&&this.elapsed>=datamoshHold&&(this.recovery=this.time);const i=this.recovery==null?0:Math.min(1,(this.time-this.recovery)/1.15);i===1&&(this.recovery=null,this.elapsed=0),t.setTexture("_carry","u_old",this.history[0].tex),t.setTexture("_carry","u_vectors",this.vectors.tex),t.setUniform("_carry","u_size",[this.luma[0].w,this.luma[0].h]),t.setUniform("_carry","u_drag",this.value),t.setUniform("_carry","u_fresh",i*i*(3-2*i)),this.pass("_carry",e,this.history[1]),this.history.reverse()}return t.setTexture("_motionMix","u_old",this.history[0].tex),t.programs.get("_motionMix")}}const FRAG_OUTLINE=MOTION_HEADER+`
uniform vec3 u_ink,u_paper;
uniform float u_radius;
float lightAt(vec2 offset) {
    vec2 uv=vrClampInner(v_texCoord+offset,u_resolution);
    return dot(texture(u_texture,uv).rgb,vec3(.299,.587,.114));
}
float edge(float radius) {
    vec2 d=vec2(radius/384.,0.)*max(u_resolution.x,u_resolution.y)/u_resolution;
    vec2 x=d, y=vec2(0.,d.x*u_resolution.x/u_resolution.y);
    float a=lightAt(x+y)-lightAt(-x-y);
    float b=lightAt(x-y)-lightAt(y-x);
    vec2 g=vec2(a+b,a-b)+2.*vec2(lightAt(x)-lightAt(-x),lightAt(y)-lightAt(-y));
    return clamp((length(g)*255.-25.)/190.,0.,1.);
}
void main() {
    float r=floor(u_radius);
    float e=mix(edge(r),edge(r+1.),fract(u_radius));
    vec3 printColour=mix(u_paper,u_ink,e);
    fragColor=vec4(mix(texture(u_texture,v_texCoord).rgb,printColour,u_opacity),1.);
}`;
