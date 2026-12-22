let regionFXEnabled=!1,regionFXMode="none",regionFXInvert=!1,regionFXFeather=0,_rfxInvertRects=[],_rfxInvertFrame=-1,_rfxScratchA=null,_rfxScratchB=null,regionFXFusion=!1,regionFXRandom=!1,regionFXIntensity=100,_regionGL=null,_regionGLCanvas=null,_regionPrograms={},_regionVAO=null,_regionSrcTex=null,_regionFrameUploaded=-1;const _REGION_SIZE=256;function _ensureRegionCanvasSize(e,l){(_regionGLCanvas.width!==e||_regionGLCanvas.height!==l)&&(_regionGLCanvas.width=e,_regionGLCanvas.height=l)}const _REGION_MODES=["inv","pixel","thermal","blur","glitch","tone","dither","crt","edge","zoom","water","fill"],_VERT_REGION=`#version 300 es
precision highp float;
in vec2 a_position;
out vec2 v_texCoord;
uniform vec4 u_blobRect; // x, y, w, h in 0–1 UV space
void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
    v_texCoord = u_blobRect.xy + (a_position * 0.5 + 0.5) * u_blobRect.zw;
}`,FRAG_REGION_PASSTHROUGH=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
out vec4 fragColor;
void main() {
    fragColor = texture(u_texture, v_texCoord);
}`,FRAG_REGION_INVERT=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_intensity;
out vec4 fragColor;
void main() {
    vec4 c = texture(u_texture, v_texCoord);
    vec3 inv = vec3(1.0) - c.rgb;
    fragColor = vec4(mix(c.rgb, inv, u_intensity), c.a);
}`,FRAG_REGION_PIXELATE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_intensity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float blockSz = mix(4.0, 48.0, u_intensity);
    vec2 cellSize = vec2(blockSz) / u_resolution;
    vec2 cellPos = floor(v_texCoord / cellSize + 0.5) * cellSize;
    vec2 hc = cellSize * 0.25;
    vec3 result = (
        texture(u_texture, clamp(cellPos + vec2(-hc.x, -hc.y), 0.0, 1.0)).rgb +
        texture(u_texture, clamp(cellPos + vec2( hc.x, -hc.y), 0.0, 1.0)).rgb +
        texture(u_texture, clamp(cellPos + vec2(-hc.x,  hc.y), 0.0, 1.0)).rgb +
        texture(u_texture, clamp(cellPos + vec2( hc.x,  hc.y), 0.0, 1.0)).rgb
    ) * 0.25;
    // Subtle grid line at block edges
    vec2 edge = abs(fract(v_texCoord / cellSize) - 0.5) * 2.0;
    float grid = smoothstep(0.88, 1.0, max(edge.x, edge.y));
    result = mix(result, result * 0.65, grid * 0.35);
    fragColor = vec4(result, 1.0);
}`,FRAG_REGION_THERMAL=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_intensity;
out vec4 fragColor;
vec3 thermalMap(float t) {
    // 11-stop thermal palette: deep blue → cyan → green → yellow → red → white
    const vec3 c[11] = vec3[11](
        vec3(0.0, 0.0, 0.5), vec3(0.0, 0.0, 1.0), vec3(0.0, 0.5, 1.0),
        vec3(0.0, 1.0, 1.0), vec3(0.0, 1.0, 0.5), vec3(0.0, 1.0, 0.0),
        vec3(0.5, 1.0, 0.0), vec3(1.0, 1.0, 0.0), vec3(1.0, 0.5, 0.0),
        vec3(1.0, 0.0, 0.0), vec3(1.0, 1.0, 1.0)
    );
    float p = t * 10.0;
    int lo = int(floor(p));
    return mix(c[min(lo, 10)], c[min(lo + 1, 10)], fract(p));
}
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float lum = dot(orig.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 thermal = thermalMap(clamp(lum, 0.0, 1.0));
    fragColor = vec4(mix(orig.rgb, thermal, u_intensity), orig.a);
}`,FRAG_REGION_BLUR=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_texelSize;
uniform float u_intensity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    // 9-tap gaussian (sigma ≈ 1.5, scaled by intensity)
    float spread = mix(0.5, 4.0, u_intensity);
    vec2 off = u_texelSize * spread;
    vec3 sum = texture(u_texture, v_texCoord).rgb * 4.0;
    sum += texture(u_texture, v_texCoord + vec2( off.x, 0.0)).rgb * 2.0;
    sum += texture(u_texture, v_texCoord + vec2(-off.x, 0.0)).rgb * 2.0;
    sum += texture(u_texture, v_texCoord + vec2(0.0,  off.y)).rgb * 2.0;
    sum += texture(u_texture, v_texCoord + vec2(0.0, -off.y)).rgb * 2.0;
    sum += texture(u_texture, v_texCoord + vec2( off.x,  off.y)).rgb;
    sum += texture(u_texture, v_texCoord + vec2(-off.x,  off.y)).rgb;
    sum += texture(u_texture, v_texCoord + vec2( off.x, -off.y)).rgb;
    sum += texture(u_texture, v_texCoord + vec2(-off.x, -off.y)).rgb;
    sum /= 16.0;
    fragColor = vec4(sum, 1.0);
}`,FRAG_REGION_GLITCH=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_intensity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float t = u_time * 3.0;
    // Per-channel horizontal offset — use 0-1 UV space directly, not pixel coords
    float spread = u_intensity * 0.08;
    float offR = sin(t * 1.7 + v_texCoord.y * 12.0) * spread;
    float offB = sin(t * 2.3 + v_texCoord.y * 8.0) * spread;
    float r = texture(u_texture, v_texCoord + vec2(offR, 0.0)).r;
    float g = orig.g;
    float b = texture(u_texture, v_texCoord + vec2(offB, 0.0)).b;
    // Strong scan line artifacts
    float scanline = mix(1.0, 0.5 + 0.5 * sin(v_texCoord.y * 30.0 * 3.14159), u_intensity * 0.6);
    fragColor = vec4(vec3(r, g, b) * scanline, orig.a);
}`,FRAG_REGION_TONE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_intensity;
out vec4 fragColor;
void main() {
    vec4 c = texture(u_texture, v_texCoord);
    float lum = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
    // Halftone grid size scales with intensity
    float gridSz = mix(3.0, 12.0, u_intensity);
    vec2 px = v_texCoord * u_resolution;
    vec2 cell = floor(px / gridSz) * gridSz + gridSz * 0.5;
    float dist = length(px - cell) / (gridSz * 0.5);
    // Dot radius proportional to luminance
    float halftone = step(dist, lum);
    fragColor = vec4(vec3(halftone), c.a);
}`,FRAG_REGION_DITHER=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_intensity;
out vec4 fragColor;
void main() {
    vec4 c = texture(u_texture, v_texCoord);
    // Bayer 4x4 threshold matrix
    int bayer[16] = int[16](
         0,  8,  2, 10,
        12,  4, 14,  6,
         3, 11,  1,  9,
        15,  7, 13,  5
    );
    ivec2 px = ivec2(int(mod(v_texCoord.x * u_resolution.x, 4.0)), int(mod(v_texCoord.y * u_resolution.y, 4.0)));
    int idx = clamp(px.y * 4 + px.x, 0, 15);
    float threshold = float(bayer[idx]) / 16.0 - 0.5;
    // Number of quantization levels based on intensity
    float levels = mix(2.0, 8.0, 1.0 - u_intensity);
    vec3 dithered = floor(c.rgb * levels + threshold + 0.5) / levels;
    fragColor = vec4(clamp(dithered, 0.0, 1.0), c.a);
}`,FRAG_REGION_CRT=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_intensity;
out vec4 fragColor;
void main() {
    // Barrel distortion
    vec2 uv = v_texCoord - 0.5;
    float dist = dot(uv, uv);
    float barrel = 1.0 + dist * 0.3 * u_intensity;
    uv = uv * barrel + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
        fragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
    }
    // RGB sub-pixel offset — use UV space, not pixel coords
    float sep = u_intensity * 0.02;
    float r = texture(u_texture, uv + vec2(sep, 0.0)).r;
    float g = texture(u_texture, uv).g;
    float b = texture(u_texture, uv - vec2(sep, 0.0)).b;
    vec3 col = vec3(r, g, b);
    // Scanlines — fewer, thicker lines visible at any size
    float scanline = mix(1.0, 0.4 + 0.6 * sin(uv.y * 20.0 * 3.14159), u_intensity * 0.7);
    // Flicker
    float flicker = 0.95 + 0.05 * sin(u_time * 8.0);
    fragColor = vec4(col * scanline * flicker, 1.0);
}`,FRAG_REGION_EDGE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_texelSize;
uniform float u_intensity;
out vec4 fragColor;
void main() {
    // Sobel operator
    float tl = dot(texture(u_texture, v_texCoord + vec2(-u_texelSize.x, -u_texelSize.y)).rgb, vec3(0.299, 0.587, 0.114));
    float t  = dot(texture(u_texture, v_texCoord + vec2(0.0, -u_texelSize.y)).rgb, vec3(0.299, 0.587, 0.114));
    float tr = dot(texture(u_texture, v_texCoord + vec2( u_texelSize.x, -u_texelSize.y)).rgb, vec3(0.299, 0.587, 0.114));
    float l  = dot(texture(u_texture, v_texCoord + vec2(-u_texelSize.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
    float r  = dot(texture(u_texture, v_texCoord + vec2( u_texelSize.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
    float bl = dot(texture(u_texture, v_texCoord + vec2(-u_texelSize.x,  u_texelSize.y)).rgb, vec3(0.299, 0.587, 0.114));
    float b  = dot(texture(u_texture, v_texCoord + vec2(0.0,  u_texelSize.y)).rgb, vec3(0.299, 0.587, 0.114));
    float br = dot(texture(u_texture, v_texCoord + vec2( u_texelSize.x,  u_texelSize.y)).rgb, vec3(0.299, 0.587, 0.114));
    float gx = -tl - 2.0*l - bl + tr + 2.0*r + br;
    float gy = -tl - 2.0*t - tr + bl + 2.0*b + br;
    float edge = sqrt(gx*gx + gy*gy);
    edge = smoothstep(0.05, mix(0.3, 0.08, u_intensity), edge);
    fragColor = vec4(vec3(edge), 1.0);
}`,FRAG_REGION_ZOOM=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_intensity;
uniform vec4 u_blobRect; // x, y, w, h in 0–1 UV space (same uniform the vertex shader uses)
out vec4 fragColor;
void main() {
    // Zoom toward the center of the blob REGION, not the full canvas.
    // v_texCoord is absolute source UV — convert to region-local 0..1 first.
    vec2 local = (v_texCoord - u_blobRect.xy) / u_blobRect.zw;
    float zoomFactor = mix(1.0, 3.0, u_intensity);
    vec2 zoomedLocal = vec2(0.5) + (local - vec2(0.5)) / zoomFactor;
    vec2 uv = u_blobRect.xy + clamp(zoomedLocal, 0.0, 1.0) * u_blobRect.zw;
    fragColor = texture(u_texture, uv);
}`,FRAG_REGION_WATER=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_time;
uniform float u_intensity;
out vec4 fragColor;
void main() {
    float amp = u_intensity * 0.07;
    float freq = 6.0;
    float t = u_time * 2.0;
    vec2 uv = v_texCoord;
    uv.x += sin(uv.y * freq + t) * amp;
    uv.y += cos(uv.x * freq + t * 1.3) * amp;
    uv = clamp(uv, 0.0, 1.0);
    fragColor = texture(u_texture, uv);
}`,FRAG_REGION_FILL=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_intensity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    // Solid color cutout — intensity controls color:
    // 0.0 = black, 0.5 = midgray, 1.0 = white
    vec3 solid = vec3(u_intensity);
    fragColor = vec4(solid, orig.a);
}`;function _regionCompileShader(e,l,r){let o=e.createShader(l);return e.shaderSource(o,r),e.compileShader(o),e.getShaderParameter(o,e.COMPILE_STATUS)?o:(console.error("[RegionFX] Shader compile error:",e.getShaderInfoLog(o)),e.deleteShader(o),null)}function _regionLinkProgram(e,l,r){let o=_regionCompileShader(e,e.VERTEX_SHADER,l),i=_regionCompileShader(e,e.FRAGMENT_SHADER,r);if(!o||!i)return null;let n=e.createProgram();return e.attachShader(n,o),e.attachShader(n,i),e.bindAttribLocation(n,0,"a_position"),e.linkProgram(n),e.getProgramParameter(n,e.LINK_STATUS)?(e.deleteShader(o),e.deleteShader(i),n):(console.error("[RegionFX] Program link error:",e.getProgramInfoLog(n)),e.deleteProgram(n),null)}function initRegionFX(){if(_regionGLCanvas=document.createElement("canvas"),_regionGLCanvas.width=_REGION_SIZE,_regionGLCanvas.height=_REGION_SIZE,_regionGL=_regionGLCanvas.getContext("webgl2",{alpha:!1,premultipliedAlpha:!1,preserveDrawingBuffer:!0,antialias:!1}),!_regionGL){console.warn("[RegionFX] WebGL2 not available — region effects disabled");return}let e=_regionGL;const l={passthrough:FRAG_REGION_PASSTHROUGH,inv:FRAG_REGION_INVERT,pixel:FRAG_REGION_PIXELATE,thermal:FRAG_REGION_THERMAL,blur:FRAG_REGION_BLUR,glitch:FRAG_REGION_GLITCH,tone:FRAG_REGION_TONE,dither:FRAG_REGION_DITHER,crt:FRAG_REGION_CRT,edge:FRAG_REGION_EDGE,zoom:FRAG_REGION_ZOOM,water:FRAG_REGION_WATER,fill:FRAG_REGION_FILL};for(let[o,i]of Object.entries(l)){let n=_regionLinkProgram(e,_VERT_REGION,i);n&&(_regionPrograms[o]={prog:n,locs:{u_texture:e.getUniformLocation(n,"u_texture"),u_blobRect:e.getUniformLocation(n,"u_blobRect"),u_intensity:e.getUniformLocation(n,"u_intensity"),u_resolution:e.getUniformLocation(n,"u_resolution"),u_texelSize:e.getUniformLocation(n,"u_texelSize"),u_time:e.getUniformLocation(n,"u_time")}})}_regionVAO=e.createVertexArray(),e.bindVertexArray(_regionVAO);let r=e.createBuffer();e.bindBuffer(e.ARRAY_BUFFER,r),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),e.STATIC_DRAW),e.enableVertexAttribArray(0),e.vertexAttribPointer(0,2,e.FLOAT,!1,0,0),e.bindVertexArray(null),_regionSrcTex=e.createTexture(),e.bindTexture(e.TEXTURE_2D,_regionSrcTex),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.bindTexture(e.TEXTURE_2D,null),_regionGLCanvas.addEventListener("webglcontextlost",o=>{o.preventDefault(),console.warn("[RegionFX] WebGL context lost")}),_regionGLCanvas.addEventListener("webglcontextrestored",()=>{console.log("[RegionFX] WebGL context restored — reinitialising"),_regionPrograms={},_regionFrameUploaded=-1,initRegionFX()}),console.log("[RegionFX] Initialised —",Object.keys(_regionPrograms).length,"programs compiled")}function applyRegionFX(e,l){if(!_regionGL||!l)return;let r=regionFXMode;if(regionFXRandom){let m=e.id!==void 0?e.id:Math.round(e.posicao.x*7+e.posicao.y*13);r=_REGION_MODES[Math.abs(m)%_REGION_MODES.length]}let o=1;if(e.age!==void 0){if(o=Math.min(1,e.age/8),e.state==="lost"){let g=typeof _reviveEnabled<"u"&&_reviveEnabled?Math.max(_persistDuration,_reviveTime):_persistDuration;o*=Math.max(0,1-e.lostFrames/Math.max(1,g))}if(o<=.02)return}let i=e.posicao.x,n=e.posicao.y,a=e.width||80,u=e.height||80,c=l.width,f=l.height,t=Math.max(0,Math.min(i-a/2,c-1)),_=Math.max(0,Math.min(n-u/2,f-1)),s=Math.min(i+a/2,c),v=Math.min(n+u/2,f),x=s-t,d=v-_;if(x<2||d<2)return;let h=regionFXIntensity/100;if(regionFXInvert){_rfxInvertFrame!==frameCount&&(_rfxInvertRects.length=0,_rfxInvertFrame=frameCount),_rfxInvertRects.push({x:t,y:_,w:x,h:d});return}_applyRegionFXCore(t,_,x,d,r,h,l,!1,regionFXFusion,o)}function flushRegionFXInverted(e){if(_rfxInvertFrame!==frameCount||_rfxInvertRects.length===0||!_regionGL||!e)return;let l=_regionPrograms[regionFXMode];if(!l)return;let r=_regionGL;_ensureRegionCanvasSize(e.width,e.height),_regionFrameUploaded!==frameCount&&(r.bindTexture(r.TEXTURE_2D,_regionSrcTex),r.pixelStorei(r.UNPACK_FLIP_Y_WEBGL,!0),r.texImage2D(r.TEXTURE_2D,0,r.RGBA,r.RGBA,r.UNSIGNED_BYTE,e),r.pixelStorei(r.UNPACK_FLIP_Y_WEBGL,!1),r.bindTexture(r.TEXTURE_2D,null),_regionFrameUploaded=frameCount);let o=regionFXIntensity/100;_regionRenderPass(r,l,0,0,1,1,o,e.width,e.height);let i=drawingContext,n=regionFXFusion?.5:o,a=e.width,u=e.height;if(regionFXFeather>0){let c=_rfxScratch("A",a,u),f=c.getContext("2d");f.globalCompositeOperation="source-over",f.clearRect(0,0,a,u),f.drawImage(_regionGLCanvas,0,_regionGLCanvas.height-u,a,u,0,0,a,u);for(let t of _rfxInvertRects){let _=_rfxScratch("B",t.w,t.h),s=_.getContext("2d");s.globalCompositeOperation="source-over",s.clearRect(0,0,t.w,t.h),s.fillStyle="#fff",s.fillRect(0,0,t.w,t.h),_applyEdgeFeather(s,t.w,t.h,regionFXFeather),f.globalCompositeOperation="destination-out",f.drawImage(_,0,0,t.w,t.h,t.x,t.y,t.w,t.h)}f.globalCompositeOperation="source-over",i.save(),i.globalAlpha=n,i.drawImage(c,0,0,a,u,0,0,i.canvas.width,i.canvas.height),i.restore()}else{i.save(),i.beginPath(),i.rect(0,0,i.canvas.width,i.canvas.height);for(let c of _rfxInvertRects)i.rect(c.x,c.y,c.w,c.h);i.clip("evenodd"),i.globalAlpha=n,i.drawImage(_regionGLCanvas,0,_regionGLCanvas.height-u,a,u,0,0,i.canvas.width,i.canvas.height),i.restore()}_rfxInvertRects.length=0}function applyRegionFXToRect(e,l,r,o,i,n,a,u,c,f=1){if(!_regionGL||!a)return;let t=a.width,_=a.height,s=Math.max(0,Math.min(e,t-1)),v=Math.max(0,Math.min(l,_-1)),x=Math.min(e+r,t),d=Math.min(l+o,_),h=x-s,m=d-v;h<2||m<2||_applyRegionFXCore(s,v,h,m,i,n,a,u||!1,!!c,f)}function _applyRegionFXCore(e,l,r,o,i,n,a,u,c,f=1){let t=_regionGL,_=_regionPrograms[i];if(!_)return;_ensureRegionCanvasSize(a.width,a.height),_regionFrameUploaded!==frameCount&&(t.bindTexture(t.TEXTURE_2D,_regionSrcTex),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!0),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,a),t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!1),t.bindTexture(t.TEXTURE_2D,null),_regionFrameUploaded=frameCount);let s=a.width,v=a.height,x=e/s,d=1-(l+o)/v,h=r/s,m=o/v,g,p;u?(g=s,p=v,_regionRenderPass(t,_,0,0,1,1,n,g,p)):(g=Math.max(2,Math.round(r)),p=Math.max(2,Math.round(o)),_regionRenderPass(t,_,x,d,h,m,n,g,p)),_compositeRegion(drawingContext,_regionGLCanvas,e,l,r,o,u,c,n,g,p,f)}function _regionRenderPass(e,l,r,o,i,n,a,u,c){let{prog:f,locs:t}=l;e.bindFramebuffer(e.FRAMEBUFFER,null),e.viewport(0,0,u,c),e.useProgram(f),e.activeTexture(e.TEXTURE0),e.bindTexture(e.TEXTURE_2D,_regionSrcTex),t.u_texture!==null&&e.uniform1i(t.u_texture,0),t.u_blobRect!==null&&e.uniform4f(t.u_blobRect,r,o,i,n),t.u_intensity!==null&&e.uniform1f(t.u_intensity,a),t.u_resolution!==null&&e.uniform2f(t.u_resolution,u,c),t.u_texelSize!==null&&e.uniform2f(t.u_texelSize,1/u,1/c),t.u_time!==null&&e.uniform1f(t.u_time,(typeof millis=="function"?millis():performance.now())/1e3),e.bindVertexArray(_regionVAO),e.drawArrays(e.TRIANGLE_STRIP,0,4),e.flush(),e.bindVertexArray(null)}function _rfxScratch(e,l,r){let o;return e==="A"?(_rfxScratchA||(_rfxScratchA=document.createElement("canvas")),o=_rfxScratchA):(_rfxScratchB||(_rfxScratchB=document.createElement("canvas")),o=_rfxScratchB),o.width<l&&(o.width=Math.ceil(l)),o.height<r&&(o.height=Math.ceil(r)),o}function _applyEdgeFeather(e,l,r,o){let i=Math.min(o,l/2),n=Math.min(o,r/2);e.globalCompositeOperation="destination-in";let a=e.createLinearGradient(0,0,l,0);a.addColorStop(0,"rgba(0,0,0,0)"),a.addColorStop(i/l,"rgba(0,0,0,1)"),a.addColorStop(1-i/l,"rgba(0,0,0,1)"),a.addColorStop(1,"rgba(0,0,0,0)"),e.fillStyle=a,e.fillRect(0,0,l,r);let u=e.createLinearGradient(0,0,0,r);u.addColorStop(0,"rgba(0,0,0,0)"),u.addColorStop(n/r,"rgba(0,0,0,1)"),u.addColorStop(1-n/r,"rgba(0,0,0,1)"),u.addColorStop(1,"rgba(0,0,0,0)"),e.fillStyle=u,e.fillRect(0,0,l,r),e.globalCompositeOperation="source-over"}function _compositeRegion(e,l,r,o,i,n,a,u,c,f,t,_=1){let s=(u?.5:c)*_,v=l.height-t;if(!a&&regionFXFeather>0){let x=_rfxScratch("A",i,n),d=x.getContext("2d");d.globalCompositeOperation="source-over",d.clearRect(0,0,i,n),d.drawImage(l,0,v,f,t,0,0,i,n),_applyEdgeFeather(d,i,n,regionFXFeather),e.save(),e.globalAlpha=s,e.drawImage(x,0,0,i,n,r,o,i,n),e.restore();return}e.save(),a?(e.beginPath(),e.rect(0,0,e.canvas.width,e.canvas.height),e.rect(r,o,i,n),e.clip("evenodd")):(e.beginPath(),e.rect(r,o,i,n),e.clip()),e.globalAlpha=s,a?e.drawImage(l,0,v,f,t,0,0,e.canvas.width,e.canvas.height):e.drawImage(l,0,v,f,t,r,o,i,n),e.restore()}function wireRegionFXUI(){let e=document.getElementById("region-fx-buttons");e&&e.querySelectorAll(".selector-btn").forEach(c=>{c.addEventListener("click",()=>{let f=c.dataset.rfx||"none";regionFXMode===f?(regionFXMode="none",regionFXEnabled=!1,c.classList.remove("active")):(regionFXMode=f,regionFXEnabled=!0,e.querySelectorAll(".selector-btn").forEach(t=>t.classList.remove("active")),c.classList.add("active"))})});let l=document.getElementById("slider-rfx-intensity"),r=document.getElementById("val-rfx-intensity");l&&l.addEventListener("input",()=>{regionFXIntensity=parseInt(l.value),r&&(r.textContent=l.value)});let o=document.getElementById("slider-rfx-feather"),i=document.getElementById("val-rfx-feather");o&&o.addEventListener("input",()=>{regionFXFeather=parseInt(o.value),i&&(i.textContent=o.value)});let n=document.getElementById("rfx-invert");n&&n.addEventListener("change",()=>{regionFXInvert=n.checked});let a=document.getElementById("rfx-fusion");a&&a.addEventListener("change",()=>{regionFXFusion=a.checked});let u=document.getElementById("rfx-random");u&&u.addEventListener("change",()=>{regionFXRandom=u.checked})}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",wireRegionFXUI):wireRegionFXUI();
