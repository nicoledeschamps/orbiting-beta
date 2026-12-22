"use strict";const VERT_PASSTHROUGH=`#version 300 es
precision highp float;
in vec2 a_position;
in vec2 a_texCoord;
out vec2 v_texCoord;
void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
    v_texCoord = a_texCoord;
}`,FRAG_PASSTHROUGH=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
out vec4 fragColor;
void main() {
    fragColor = texture(u_texture, v_texCoord);
}`,VIDEO_RECT_GLSL=`
uniform vec4 u_videoRect;
vec4 vrRect() { return (u_videoRect.z > 0.0 && u_videoRect.w > 0.0) ? u_videoRect : vec4(0.0, 0.0, 1.0, 1.0); }
vec2 vrToLocal(vec2 uv) { vec4 r = vrRect(); return (uv - r.xy) / r.zw; }
vec2 vrToCanvas(vec2 l) { vec4 r = vrRect(); return r.xy + l * r.zw; }
vec2 vrClamp(vec2 uv, vec2 res) {
    vec4 r = vrRect(); vec2 h = 0.5 / res;
    return clamp(uv, max(r.xy, vec2(0.0)) + h, min(r.xy + r.zw, vec2(1.0)) - h);
}
// Like vrClamp, but stops at the last texel the video fully covers. When the video's edge falls part-way into
// a pixel, that pixel is drawn black, and vrClamp's bilinear sample blends it in (dark streaks wherever a lens
// effect samples past the edge). Same limits as the CPU curve (applyCurve in hod-fx.js).
vec2 vrClampInner(vec2 uv, vec2 res) {
    vec4 r = vrRect();
    vec2 lo = (ceil(r.xy * res - 0.001) + 0.5) / res;
    vec2 hi = (floor((r.xy + r.zw) * res + 0.001) - 0.5) / res;
    vec2 h = 0.5 / res;
    return clamp(uv, max(lo, h), max(min(hi, 1.0 - h), max(lo, h)));
}
`,FRAG_BLOOM=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_intensity;
uniform float u_threshold;
uniform float u_radius;
uniform float u_spread;     // 0..1 (0.5 = starting value): how far the glow reaches
uniform float u_exposure;   // 1.0 = starting value
uniform float u_blend;      // 0 add, 1 screen, 2 soft light
uniform float u_anamorphic; // 1 = wide horizontal streaks only
uniform float u_opacity;
out vec4 fragColor;
float gaussian(float x, float sigma) {
    return exp(-(x * x) / (2.0 * sigma * sigma));
}
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 texel = 1.0 / u_resolution;
    float sigma = u_radius * 8.0 * (0.5 + u_spread);
    float hWide = u_anamorphic > 0.5 ? 3.0 : 1.0;
    const int samples = 16;
    vec3 bloom = vec3(0.0);
    float totalW = 0.0;
    // Horizontal pass samples
    for (int i = -samples; i <= samples; i++) {
        float offset = float(i) * sigma / float(samples);
        vec2 uv = v_texCoord + vec2(offset * hWide * texel.x, 0.0);
        vec3 s = texture(u_texture, uv).rgb;
        float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
        if (lum > u_threshold) {
            float w = gaussian(float(i), float(samples) * 0.4);
            bloom += s * w; totalW += w;
        }
    }
    // Vertical pass samples (none for anamorphic: horizontal light streaks)
    for (int i = -samples; i <= samples; i++) {
        if (u_anamorphic > 0.5) break;
        float offset = float(i) * sigma / float(samples);
        vec2 uv = v_texCoord + vec2(0.0, offset * texel.y);
        vec3 s = texture(u_texture, uv).rgb;
        float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
        if (lum > u_threshold) {
            float w = gaussian(float(i), float(samples) * 0.4);
            bloom += s * w; totalW += w;
        }
    }
    if (totalW > 0.0) bloom /= totalW;
    vec3 glow = clamp(bloom * u_intensity * u_exposure, 0.0, 1.0);
    vec3 result;
    if (u_blend > 1.5) {
        // soft light
        vec3 lo = orig.rgb - (1.0 - 2.0 * glow) * orig.rgb * (1.0 - orig.rgb);
        vec3 hi = orig.rgb + (2.0 * glow - 1.0) * (sqrt(orig.rgb) - orig.rgb);
        result = mix(lo, hi, step(0.5, glow));
    } else if (u_blend > 0.5) {
        result = 1.0 - (1.0 - orig.rgb) * (1.0 - glow);   // screen
    } else {
        result = orig.rgb + bloom * u_intensity * u_exposure * 1.5;
        // Reinhard tone mapping to prevent harsh clipping
        result = result / (result + vec3(1.0));
        result *= 1.8;
    }
    fragColor = vec4(mix(orig.rgb, clamp(result, 0.0, 1.0), u_opacity), 1.0);
}`,FRAG_BLUR_SHARP=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_amount;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec3 orig = texture(u_texture, v_texCoord).rgb;
    float radius = abs(u_amount) / 100.0 * 12.0;
    vec2 texel = 1.0 / u_resolution;
    // 13-tap separable Gaussian approximation (H+V in single pass)
    float weights[7];
    float sigma = max(radius, 0.5);
    float total = 0.0;
    for (int i = 0; i < 7; i++) {
        float x = float(i);
        weights[i] = exp(-0.5 * x * x / (sigma * sigma));
        total += (i == 0) ? weights[i] : weights[i] * 2.0;
    }
    for (int i = 0; i < 7; i++) weights[i] /= total;
    vec3 blur = orig * weights[0];
    for (int i = 1; i < 7; i++) {
        float off = float(i) * max(1.0, radius / 6.0);
        vec2 dH = vec2(texel.x * off, 0.0);
        vec2 dV = vec2(0.0, texel.y * off);
        blur += (texture(u_texture, v_texCoord + dH).rgb +
                 texture(u_texture, v_texCoord - dH).rgb +
                 texture(u_texture, v_texCoord + dV).rgb +
                 texture(u_texture, v_texCoord - dV).rgb) * weights[i] * 0.5;
    }
    float t = abs(u_amount) / 100.0;
    vec3 result;
    if (u_amount < 0.0) {
        result = mix(orig, blur, t);
    } else {
        vec3 sharp = orig + (orig - blur) * t * 4.0;
        result = sharp;
    }
    fragColor = vec4(mix(orig, clamp(result, 0.0, 1.0), u_opacity), 1.0);
}`,FRAG_CRT=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_chroma;     // CSS pixels
uniform float u_static;
uniform float u_scanWeight;
uniform float u_curvature;
uniform float u_density;    // device pixels per CSS pixel
uniform float u_opacity;
out vec4 fragColor;
${VIDEO_RECT_GLSL}
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 lv = vrToLocal(v_texCoord); // position inside the video, 0..1
    if (lv.x < 0.0 || lv.x > 1.0 || lv.y < 0.0 || lv.y > 1.0) { fragColor = vec4(orig.rgb, 1.0); return; }
    vec2 uv = v_texCoord;
    vec2 texel = 1.0 / u_resolution;
    float dens = max(u_density, 0.5);
    // Device pixel inside the video, counted from its top-left corner like the CPU loop
    vec4 vr = vrRect();
    vec2 pix = floor(vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y));
    vec2 vStart = floor(vec2(vr.x, 1.0 - vr.y - vr.w) * u_resolution);
    vec2 dp = pix - vStart;
    float chrOff = floor(u_chroma * dens + 0.5) * texel.x;
    vec3 col = vec3(
        texture(u_texture, vrClamp(vec2(uv.x+chrOff, uv.y), u_resolution)).r,
        texture(u_texture, uv).g,
        texture(u_texture, vrClamp(vec2(uv.x-chrOff, uv.y), u_resolution)).b);
    if (u_static > 0.0 && mod(dp.x, 2.0) < 0.5 && mod(dp.y, 2.0) < 0.5) {
        float t = floor(u_time * 30.0);
        vec2 sp = dp * 0.5 + vec2(t * 7.13, t * 3.71);
        if (hash(sp) < u_static * 0.3)
            col += vec3(floor(hash(sp + 19.19) * 60.0 * u_static + 0.5) / 255.0);
    }
    float m = 1.0;
    if (u_scanWeight > 0.0) {
        float lineH = max(2.0, u_scanWeight + 1.0), lineOn = max(1.0, u_scanWeight * 0.5);
        if (mod(dp.y / dens, lineH) < lineOn) m = 1.0 - min(1.0, 0.15 * u_scanWeight);
    }
    // Curvature darkens the corners (same ring as the CPU version) instead of cutting them to black
    if (u_curvature > 0.05) {
        vec2 vpx = vr.zw * u_resolution;
        float dist = length((lv - 0.5) * vpx);
        float inner = min(vpx.x, vpx.y) * 0.3;
        float outer = max(vpx.x, vpx.y) * (0.55 + u_curvature * 0.2);
        float t = clamp((dist - inner) / max(outer - inner, 1.0), 0.0, 1.0);
        float dark = t < 0.7 ? (t / 0.7) * u_curvature * 0.3
                             : mix(u_curvature * 0.3, u_curvature * 0.8, (t - 0.7) / 0.3);
        m *= 1.0 - dark;
    }
    col = clamp(col, 0.0, 1.0) * m;
    fragColor = vec4(mix(orig.rgb, clamp(col,0.0,1.0), u_opacity), 1.0);
}`,FRAG_VIGNETTE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_intensity;
uniform float u_radius;
uniform vec3 u_color;
uniform float u_opacity;
uniform vec2 u_resolution;
out vec4 fragColor;
${VIDEO_RECT_GLSL}
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    // Same ring as the CPU version: clear inside maxDim*radius*0.4, fading linearly to the colour at
    // u_intensity strength by maxDim*map(radius, 0.2..1, 0.45..0.85), measured in pixels from the video's centre.
    vec2 vpx = vrRect().zw * u_resolution;
    float dist = length((vrToLocal(v_texCoord) - 0.5) * vpx);
    float maxDim = max(vpx.x, vpx.y);
    float inner = maxDim * u_radius * 0.4;
    float outer = maxDim * (0.45 + (u_radius - 0.2) * 0.5);
    float a = u_intensity * clamp((dist - inner) / max(outer - inner, 1.0), 0.0, 1.0);
    vec3 result = mix(orig.rgb, u_color, a);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_DUOTONE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec3 u_shadow;
uniform vec3 u_highlight;
uniform float u_intensity;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float lum = dot(orig.rgb, vec3(0.2126, 0.7152, 0.0722));
    float t = smoothstep(0.0, 1.0, lum);
    vec3 duo = mix(u_shadow, u_highlight, t);
    vec3 result = mix(orig.rgb, duo, u_intensity);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_CHROMATIC=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_offset;
uniform float u_radial;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 texel = 1.0 / u_resolution;
    vec3 result;
    if (u_radial > 0.5) {
        vec2 cc = v_texCoord - 0.5;
        float dist = length(cc);
        vec2 dir = normalize(cc + 0.0001);
        // Quadratic radial falloff — stronger at edges (mimics real lens)
        float falloff = dist * dist * 4.0;
        float radOff = falloff * u_offset * texel.x * 2.0;
        // 3-channel dispersion with green slightly offset too
        result = vec3(
            texture(u_texture, v_texCoord + dir * radOff * 1.0).r,
            texture(u_texture, v_texCoord + dir * radOff * 0.1).g,
            texture(u_texture, v_texCoord - dir * radOff * 1.0).b);
    } else {
        float off = u_offset * texel.x;
        // Wavelength-proportional offsets (R=1.0, G=0.1, B=-1.0)
        result = vec3(
            texture(u_texture, vec2(v_texCoord.x + off, v_texCoord.y)).r,
            texture(u_texture, vec2(v_texCoord.x + off * 0.1, v_texCoord.y)).g,
            texture(u_texture, vec2(v_texCoord.x - off, v_texCoord.y)).b);
    }
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_NOISE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_intensity;
uniform float u_scale;
uniform float u_mono;
uniform float u_opacity;
out vec4 fragColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
// Value noise with smooth interpolation
float vnoise(vec2 p, float seed) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f); // smoothstep
    float a = hash(i + seed);
    float b = hash(i + vec2(1.0, 0.0) + seed);
    float c = hash(i + vec2(0.0, 1.0) + seed);
    float d = hash(i + vec2(1.0, 1.0) + seed);
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float seed = floor(u_time * 30.0);
    vec2 p = v_texCoord * u_resolution / u_scale;
    // Luminance-aware masking (stronger in midtones like film grain)
    float lum = dot(orig.rgb, vec3(0.2126, 0.7152, 0.0722));
    float mask = mix(0.3, 1.0, 1.0 - abs(lum - 0.5) * 2.0);
    vec3 n;
    if (u_mono > 0.5) {
        float v = vnoise(p, seed) * 2.0 - 1.0;
        n = vec3(v);
    } else {
        n = vec3(vnoise(p, seed)*2.0-1.0, vnoise(p, seed+100.0)*2.0-1.0, vnoise(p, seed+200.0)*2.0-1.0);
    }
    vec3 result = clamp(orig.rgb + n * u_intensity * 0.5 * mask, 0.0, 1.0);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_SCANLINES=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_intensity;
uniform float u_count;
uniform float u_vertical;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float coord = u_vertical > 0.5 ? v_texCoord.x : v_texCoord.y;
    float px = u_vertical > 0.5 ? v_texCoord.x * u_resolution.x : v_texCoord.y * u_resolution.y;
    // Sharp scanline with phosphor-like bright/dark pattern
    float phase = coord * u_count * 3.14159;
    float line = sin(phase);
    // Sharpen the sine into a more CRT-like pattern
    line = sign(line) * pow(abs(line), 0.6);
    line = line * 0.5 + 0.5;
    // Luminance-dependent: darks get stronger scanlines
    float lum = dot(orig.rgb, vec3(0.2126, 0.7152, 0.0722));
    float lumWeight = mix(1.0, 0.5, lum);
    // Phosphor glow on bright lines
    float glow = smoothstep(0.6, 1.0, line) * lum * 0.15;
    vec3 result = orig.rgb * (1.0 - (1.0 - line) * u_intensity * lumWeight) + glow;
    fragColor = vec4(mix(orig.rgb, clamp(result, 0.0, 1.0), u_opacity), 1.0);
}`,FRAG_LEVELS=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_inBlack;
uniform float u_inWhite;
uniform float u_gamma;
uniform float u_outBlack;
uniform float u_outWhite;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float inRange = max(0.001, u_inWhite - u_inBlack);
    float invG = u_gamma > 0.0 ? 1.0/u_gamma : 1.0;
    vec3 v = clamp((orig.rgb - u_inBlack) / inRange, 0.0, 1.0);
    v = pow(v, vec3(invG));
    vec3 result = u_outBlack + v * (u_outWhite - u_outBlack);
    fragColor = vec4(mix(orig.rgb, clamp(result,0.0,1.0), u_opacity), 1.0);
}`,FRAG_HALFTONE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_spacing;
uniform float u_angle;
uniform float u_contrast;
uniform vec3 u_ink;
uniform vec3 u_paper;
uniform float u_colorMode;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 px = v_texCoord * u_resolution;
    float cs = cos(u_angle), sn = sin(u_angle);
    vec2 rotPx = vec2(px.x*cs - px.y*sn, px.x*sn + px.y*cs);
    vec2 cell = floor(rotPx / u_spacing + 0.5) * u_spacing;
    vec2 samplePx = vec2(cell.x*cs + cell.y*sn, -cell.x*sn + cell.y*cs);
    vec2 sampleUV = clamp(samplePx / u_resolution, 0.0, 1.0);
    vec4 sampled = texture(u_texture, sampleUV);
    float dist = length(rotPx - cell);
    float lum = dot(sampled.rgb, vec3(0.2126, 0.7152, 0.0722));
    lum = clamp(0.5 + (lum-0.5)*u_contrast, 0.0, 1.0);
    float dotR = (1.0-lum) * u_spacing * 0.48;
    // Anti-aliased dot edge using smoothstep
    float dotMask = 1.0 - smoothstep(dotR - 1.0, dotR + 1.0, dist);
    vec3 inkColor = u_colorMode > 0.5 ? sampled.rgb * 0.8 : u_ink;
    vec3 result = mix(u_paper, inkColor, dotMask);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_SEPIA=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_intensity;
uniform float u_warmth;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec3 s = vec3(
        min(1.0, orig.r*0.393 + orig.g*0.769 + orig.b*0.189),
        min(1.0, orig.r*0.349 + orig.g*0.686 + orig.b*0.168),
        min(1.0, orig.r*0.272 + orig.g*0.534 + orig.b*0.131));
    float w = u_warmth / 255.0;
    s.r = min(1.0, s.r + w*0.5);
    s.g = min(1.0, s.g + w*0.2);
    s.b = max(0.0, s.b - w*0.3);
    vec3 result = mix(orig.rgb, s, u_intensity);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_TINT=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_intensity;
uniform vec3 u_tintColor;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float lum = dot(orig.rgb, vec3(0.2126, 0.7152, 0.0722));
    // Soft light blend preserves saturation better than multiply
    vec3 tinted = mix(u_tintColor * lum, orig.rgb * u_tintColor, 0.5);
    // Preserve original luminance
    float tintLum = dot(tinted, vec3(0.2126, 0.7152, 0.0722));
    tinted *= lum / max(tintLum, 0.001);
    vec3 result = mix(orig.rgb, clamp(tinted, 0.0, 1.0), u_intensity);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_BRICON=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_brightness;  // -1..+1 (from briValue/100)
uniform float u_contrast;    // 0..2 (from conValue/100)
uniform float u_saturation;  // 0..2 (from satValue/100)
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec3 c = orig.rgb + u_brightness;
    c = (c - 0.5) * u_contrast + 0.5;
    if (abs(u_saturation - 1.0) > 0.01) {
        float gray = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = gray + (c - gray) * u_saturation;
    }
    fragColor = vec4(mix(orig.rgb, clamp(c, 0.0, 1.0), u_opacity), 1.0);
}`,FRAG_THRESHOLD=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_level;   // 0–1
uniform float u_invert;  // 0 or 1
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float lum = dot(orig.rgb, vec3(0.2126, 0.7152, 0.0722));
    // Smooth threshold with anti-aliased edge (softness ~2% of range)
    float soft = 0.02;
    float val = smoothstep(u_level - soft, u_level + soft, lum);
    if (u_invert > 0.5) val = 1.0 - val;
    fragColor = vec4(mix(orig.rgb, vec3(val), u_opacity), 1.0);
}`,FRAG_EXPOSURE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_ev;  // exposure value in EV stops
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec3 result = clamp(orig.rgb * pow(2.0, u_ev), 0.0, 1.0);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_COLORTEMP=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_temp;  // -1..+1 (warm to cool)
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec3 c = orig.rgb;
    float t = u_temp;
    // Perceptual warm/cool using luminance-preserving curves
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // Warm: boost R in highlights, orange in mids, reduce B
    // Cool: boost B in shadows, teal in mids, reduce R
    vec3 warm = vec3(
        c.r + t * 0.12 * (0.5 + lum * 0.5),
        c.g + t * 0.03 * (1.0 - abs(lum - 0.5) * 1.5),
        c.b - t * 0.10 * (0.3 + (1.0 - lum) * 0.7)
    );
    // Preserve overall luminance
    float newLum = dot(warm, vec3(0.2126, 0.7152, 0.0722));
    float lumAdj = lum / max(newLum, 0.001);
    vec3 result = clamp(warm * mix(1.0, lumAdj, 0.6), 0.0, 1.0);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_GRAIN=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_intensity;
uniform float u_size;
uniform float u_mono;
uniform float u_opacity;
uniform float u_animate; // 0.0 = static grain (default), 1.0 = animated (audio-linked)
out vec4 fragColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float lum = dot(orig.rgb, vec3(0.2126, 0.7152, 0.0722));
    // Grain strongest in midtones, weaker in shadows/highlights
    float grainMask = 1.0 - abs(lum - 0.5) * 2.0;
    grainMask = mix(0.3, 1.0, grainMask);
    vec2 cell = floor(v_texCoord * u_resolution / u_size);
    // Static grain uses fixed seed; animated grain changes per frame
    float seed = u_animate > 0.5 ? floor(u_time * 24.0) : 0.0;
    vec3 n;
    if (u_mono > 0.5) {
        float v = (hash(cell+seed) - 0.5) * u_intensity * 0.314;
        n = vec3(v);
    } else {
        n = vec3(
            (hash(cell+seed) - 0.5),
            (hash(cell+seed+100.0) - 0.5),
            (hash(cell+seed+200.0) - 0.5)) * u_intensity * 0.314;
    }
    vec3 result = clamp(orig.rgb + n * grainMask, 0.0, 1.0);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_GLITCH=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_intensity;
uniform float u_freq;
uniform float u_speed;
uniform float u_channelShift;
uniform float u_blockSize;
uniform float u_mode;      // 0=shift,1=tear,2=corrupt,3=vhs,4=slice,5=drift,6=static
uniform float u_opacity;
out vec4 fragColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
float hash3(vec3 p) { return fract(sin(dot(p, vec3(12.9898,78.233,45.164)))*43758.5453); }
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 uv = v_texCoord;
    float seed = floor(u_time * u_speed);
    float bsz = max(4.0, u_blockSize);
    float blockY = floor(uv.y * u_resolution.y / bsz);
    float h = hash(vec2(blockY, seed));
    float chrOff = u_channelShift / u_resolution.x;
    vec3 result;

    if (u_mode < 0.5) {
        // SHIFT: block row shift + RGB separation
        if (h > 1.0 - u_freq) {
            float offset = (hash(vec2(blockY+1.0, seed)) - 0.5) * u_intensity * 0.2;
            uv.x = fract(uv.x + offset);
        }
        result = vec3(
            texture(u_texture, vec2(uv.x + chrOff, uv.y)).r,
            texture(u_texture, uv).g,
            texture(u_texture, vec2(uv.x - chrOff, uv.y)).b);
        float h2 = hash(vec2(blockY + 50.0, seed));
        if (h2 > 1.0 - u_freq * 0.3) result = vec3(result.r, result.b, result.g);

    } else if (u_mode < 1.5) {
        // TEAR: horizontal tear bands
        float tearH = bsz * 1.5 / u_resolution.y;
        float tearSeed = hash(vec2(blockY * 0.7, seed));
        if (tearSeed > 1.0 - u_freq) {
            float shift = (hash(vec2(blockY + 3.0, seed)) - 0.5) * u_intensity * 0.3;
            uv.x = clamp(uv.x + shift, 0.0, 1.0);
        }
        result = texture(u_texture, uv).rgb;

    } else if (u_mode < 2.5) {
        // CORRUPT: block displacement + channel swap
        float blockX = floor(uv.x * u_resolution.x / bsz);
        float hb = hash(vec2(blockX + blockY * 100.0, seed));
        if (hb > 1.0 - u_freq * 0.5) {
            float ox = (hash(vec2(blockX + 10.0, seed + blockY)) - 0.5) * u_intensity * 0.15;
            float oy = (hash(vec2(blockY + 20.0, seed + blockX)) - 0.5) * u_intensity * 0.08;
            uv = clamp(uv + vec2(ox, oy), 0.0, 1.0);
            float sw = hash(vec2(blockX + blockY, seed + 77.0));
            vec4 s = texture(u_texture, uv);
            result = sw > 0.66 ? vec3(s.b, s.g, s.r) : (sw > 0.33 ? vec3(s.g, s.r, s.b) : s.rgb);
        } else {
            result = orig.rgb;
        }

    } else if (u_mode < 3.5) {
        // VHS: tracking lines + color bleed + noise band
        if (h > 1.0 - u_freq * 0.5) {
            float shift = (hash(vec2(blockY + 1.0, seed)) - 0.5) * u_intensity * 0.12;
            uv.x = clamp(uv.x + shift, 0.0, 1.0);
        }
        float bleed = chrOff * 1.5;
        result = vec3(
            texture(u_texture, vec2(clamp(uv.x + bleed, 0.0, 1.0), uv.y)).r,
            texture(u_texture, uv).g,
            texture(u_texture, vec2(clamp(uv.x - bleed, 0.0, 1.0), uv.y)).b);
        // Noise band
        float bandCenter = fract(seed * 0.1) ;
        float bandDist = abs(uv.y - bandCenter);
        if (bandDist < 0.015) {
            result += vec3(0.2);
        }

    } else if (u_mode < 4.5) {
        // SLICE: image cut into slices that shift independently
        float numSlices = floor(u_freq * 25.0) + 3.0;
        float sliceIdx = floor(uv.y * numSlices);
        float sliceH = hash(vec2(sliceIdx, seed));
        float shift = (sliceH - 0.5) * u_intensity * 0.25;
        // Some slices shift more
        if (hash(vec2(sliceIdx + 99.0, seed)) > 0.7) shift *= 2.5;
        uv.x = clamp(uv.x + shift, 0.0, 1.0);
        // Occasional black gap
        float gapChance = hash(vec2(sliceIdx + 200.0, seed));
        if (gapChance > 0.92 && u_intensity > 0.3) {
            result = vec3(0.0);
        } else {
            result = vec3(
                texture(u_texture, vec2(uv.x + chrOff * 0.5, uv.y)).r,
                texture(u_texture, uv).g,
                texture(u_texture, vec2(uv.x - chrOff * 0.5, uv.y)).b);
        }

    } else if (u_mode < 5.5) {
        // DRIFT: pixels melt downward with column-based displacement
        float colIdx = floor(uv.x * u_resolution.x / max(2.0, bsz * 0.5));
        float driftH = hash(vec2(colIdx, seed));
        float driftAmt = 0.0;
        if (driftH < u_freq) {
            driftAmt = hash(vec2(colIdx + 5.0, seed)) * u_intensity * 0.3;
            // Smoothed by neighboring columns
            float dL = hash(vec2(colIdx - 1.0, seed)) < u_freq ? hash(vec2(colIdx + 4.0, seed)) * u_intensity * 0.3 : 0.0;
            float dR = hash(vec2(colIdx + 1.0, seed)) < u_freq ? hash(vec2(colIdx + 6.0, seed)) * u_intensity * 0.3 : 0.0;
            driftAmt = driftAmt * 0.5 + (dL + dR) * 0.25;
        }
        vec2 dUv = vec2(uv.x, clamp(uv.y - driftAmt, 0.0, 1.0));
        result = texture(u_texture, dUv).rgb;
        // Channel split on drifted areas
        if (driftAmt > 0.01) {
            float rX = clamp(dUv.x + chrOff, 0.0, 1.0);
            result.r = texture(u_texture, vec2(rX, dUv.y)).r;
        }

    } else {
        // STATIC: TV static + scanline interference + rolling bar
        float inBand = 0.0;
        float bandCenter = fract(seed * 0.07);
        float bandSize = 0.1 + u_intensity * 0.15;
        if (abs(uv.y - bandCenter) < bandSize) inBand = 1.0;
        float rowNoise = inBand > 0.5 ? u_intensity * 0.8 : u_intensity * 0.12;
        float scanShift = inBand > 0.5 ? (hash(vec2(blockY + 7.0, seed)) - 0.5) * u_intensity * 0.15 : 0.0;
        vec2 sUv = vec2(clamp(uv.x + scanShift, 0.0, 1.0), uv.y);
        // Per-pixel snow
        float snowH = hash3(vec3(gl_FragCoord.xy, seed));
        if (snowH < rowNoise * u_freq) {
            float v = hash(gl_FragCoord.xy + seed);
            result = vec3(v);
        } else {
            result = texture(u_texture, sUv).rgb;
        }
        // Rolling bar
        float barPos = fract(u_time * 0.5);
        float barDist = abs(uv.y - barPos);
        if (barDist < 0.012 && u_intensity > 0.3) {
            result += vec3(0.15);
        }
    }

    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_EMBOSS=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_angle;     // radians
uniform float u_strength;  // 0–1
uniform float u_colorMode; // 0 = gray, 1 = color-preserve
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 texel = 1.0 / u_resolution;
    float dx = cos(u_angle), dy = sin(u_angle);
    vec2 d = vec2(dx, dy) * texel;
    vec3 s1 = texture(u_texture, v_texCoord + d).rgb;
    vec3 s2 = texture(u_texture, v_texCoord - d).rgb;
    vec3 result;
    if (u_colorMode > 0.5) {
        float eGray = dot(s1 - s2, vec3(1.0/3.0));
        float factor = (eGray + 0.5) / 0.5;
        result = mix(orig.rgb, clamp(orig.rgb * factor, 0.0, 1.0), u_strength);
    } else {
        vec3 embossed = s1 - s2 + 0.5;
        result = mix(orig.rgb, clamp(embossed, 0.0, 1.0), u_strength);
    }
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_PIXELATE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_size;  // block size in pixels
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 cellSize = vec2(u_size) / u_resolution;
    vec2 cellPos = floor(v_texCoord / cellSize + 0.5) * cellSize;
    // 4-sample average for smoother color representation
    vec2 halfCell = cellSize * 0.25;
    vec3 result = (
        texture(u_texture, clamp(cellPos + vec2(-halfCell.x, -halfCell.y), 0.0, 1.0)).rgb +
        texture(u_texture, clamp(cellPos + vec2( halfCell.x, -halfCell.y), 0.0, 1.0)).rgb +
        texture(u_texture, clamp(cellPos + vec2(-halfCell.x,  halfCell.y), 0.0, 1.0)).rgb +
        texture(u_texture, clamp(cellPos + vec2( halfCell.x,  halfCell.y), 0.0, 1.0)).rgb
    ) * 0.25;
    // Subtle grid line at block edges
    vec2 edge = abs(fract(v_texCoord / cellSize) - 0.5) * 2.0;
    float grid = smoothstep(0.9, 1.0, max(edge.x, edge.y));
    result = mix(result, result * 0.7, grid * 0.3);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_ASCII=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform sampler2D u_glyphs;
uniform vec2 u_resolution;
uniform vec4 u_videoRect;     // video area: x, y (from the bottom), width, height, all 0..1
uniform float u_cell;         // cell width in canvas pixels (height is 1.5x)
uniform float u_rampCount;    // tone characters in u_glyphs
uniform float u_atlasCount;   // all slots: tone characters + 4 outline characters
uniform float u_contrast;     // 1 = as filmed
uniform float u_invert;
uniform float u_edgeLimit;    // Sobel strength that makes an outline; very large = off
uniform float u_colorMode;    // 0 mono, 1 colour, 2 green, 3 amber, 4 cyan
uniform float u_opacity;
out vec4 fragColor;

vec2 cellPx() { return vec2(u_cell, floor(u_cell * 1.5 + 0.5)); }
vec2 vidPx() { return u_videoRect.zw * u_resolution; }
// A point given in pixels from the video's top-left corner, as a texture coordinate.
vec2 toUV(vec2 px) { vec2 r = px / vidPx(); return u_videoRect.xy + vec2(r.x, 1.0 - r.y) * u_videoRect.zw; }
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float cellLum(vec2 cell) { return lum(texture(u_texture, toUV((cell + 0.5) * cellPx())).rgb); }

void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 rel = (v_texCoord - u_videoRect.xy) / u_videoRect.zw;
    if (rel.x < 0.0 || rel.y < 0.0 || rel.x > 1.0 || rel.y > 1.0) { fragColor = orig; return; }
    vec2 cp = cellPx();
    vec2 p = vec2(rel.x, 1.0 - rel.y) * vidPx();
    vec2 q = p / cp;
    vec2 cell = floor(q);
    vec2 local = fract(q);

    // the cell's colour: four samples spread over it
    vec2 o = cp * 0.25;
    vec2 c0 = (cell + 0.5) * cp;
    vec3 rgb = (texture(u_texture, toUV(c0 + vec2(-o.x, -o.y))).rgb + texture(u_texture, toUV(c0 + vec2(o.x, -o.y))).rgb +
                texture(u_texture, toUV(c0 + vec2(-o.x, o.y))).rgb + texture(u_texture, toUV(c0 + vec2(o.x, o.y))).rgb) * 0.25;
    // colour mode judges a cell by how strong its colour is, so a red flower isn't read as a dark hole
    float base = u_colorMode > 0.5 && u_colorMode < 1.5 ? max(rgb.r, max(rgb.g, rgb.b)) : lum(rgb);
    float t = clamp((base - 0.5) * u_contrast + 0.5, 0.0, 1.0);
    if (u_invert > 0.5) t = 1.0 - t;
    float slot = min(floor(t * u_rampCount), u_rampCount - 1.0);

    if (u_edgeLimit < 100.0) {
        float tl = cellLum(cell + vec2(-1, -1)), tc = cellLum(cell + vec2(0, -1)), tr = cellLum(cell + vec2(1, -1));
        float ml = cellLum(cell + vec2(-1, 0)),                                    mr = cellLum(cell + vec2(1, 0));
        float bl = cellLum(cell + vec2(-1, 1)),  bc = cellLum(cell + vec2(0, 1)),  br = cellLum(cell + vec2(1, 1));
        float gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
        float gy = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr);
        if (length(vec2(gx, gy)) > u_edgeLimit) {
            float a = mod(degrees(atan(gy, gx)) + 180.0, 180.0);
            float e = (a < 22.5 || a >= 157.5) ? 2.0 : a < 67.5 ? 1.0 : a < 112.5 ? 0.0 : 3.0; // | / -             slot = u_rampCount + e;
            t = max(t, 0.75);
        }
    }

    // smooth sampling of the character without seams at cell borders
    vec2 dx = dFdx(q) * vec2(1.0 / u_atlasCount, 1.0), dy = dFdy(q) * vec2(1.0 / u_atlasCount, 1.0);
    float ink = textureGrad(u_glyphs, vec2((slot + local.x) / u_atlasCount, local.y), dx, dy).r;

    vec3 tint = u_colorMode < 0.5 ? vec3(t) : u_colorMode < 1.5 ? rgb : u_colorMode < 2.5 ? vec3(0.0, t, 0.0)
              : u_colorMode < 3.5 ? vec3(t, t * 0.75, 0.0) : vec3(0.0, t, t);
    fragColor = vec4(mix(orig.rgb, tint * ink, u_opacity), 1.0);
}`,FRAG_GRADMAP=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec3 u_color1;
uniform vec3 u_color2;
uniform vec3 u_color3;
uniform float u_midpoint;
uniform float u_intensity;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float lum = dot(orig.rgb, vec3(0.299, 0.587, 0.114));
    vec3 mapped;
    if (lum <= u_midpoint) {
        float t = u_midpoint > 0.0 ? lum / u_midpoint : 0.0;
        mapped = mix(u_color1, u_color3, t);
    } else {
        float t = u_midpoint < 1.0 ? (lum - u_midpoint) / (1.0 - u_midpoint) : 1.0;
        mapped = mix(u_color3, u_color2, t);
    }
    vec3 result = mix(orig.rgb, mapped, u_intensity);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_THERMAL=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_intensity;
uniform float u_palette;
uniform float u_opacity;
out vec4 fragColor;
vec3 thermalLookup(float lum, float pal) {
    const vec3 d[14] = vec3[14](
        vec3(0,0,.125),vec3(0,0,.314),vec3(.063,0,.502),vec3(.188,0,.627),
        vec3(.314,0,.706),vec3(.502,0,.627),vec3(.627,0,.392),vec3(.753,.125,0),
        vec3(.863,.314,0),vec3(.941,.549,0),vec3(1,.784,0),vec3(1,.941,.235),
        vec3(1,1,.627),vec3(1,1,1));
    const vec3 ir[12] = vec3[12](
        vec3(0,0,0),vec3(.039,0,.118),vec3(.157,0,.314),vec3(.314,0,.471),
        vec3(.471,0,.549),vec3(.627,.078,.314),vec3(.784,.235,.078),
        vec3(.902,.471,0),vec3(.98,.706,.078),vec3(1,.902,.314),
        vec3(1,1,.706),vec3(1,1,1));
    const vec3 rb[10] = vec3[10](
        vec3(0,0,.502),vec3(0,0,.784),vec3(0,.314,1),vec3(0,.706,.863),
        vec3(0,.863,.471),vec3(.314,1,0),vec3(.784,1,0),
        vec3(1,.706,0),vec3(1,.314,0),vec3(1,0,.502));
    const vec3 ar[9] = vec3[9](
        vec3(0,.078,.235),vec3(0,.157,.392),vec3(0,.314,.588),
        vec3(.118,.471,.706),vec3(.314,.627,.824),vec3(.502,.784,.902),
        vec3(.706,.863,.941),vec3(.863,.941,1),vec3(1,1,1));
    const vec3 ni[9] = vec3[9](
        vec3(0,0,0),vec3(0,.039,0),vec3(0,.118,.024),
        vec3(0,.235,.059),vec3(0,.392,.098),vec3(.024,.549,.137),
        vec3(.059,.706,.235),vec3(.314,.863,.471),vec3(.706,1,.706));
    if (pal < 0.5) {
        float p = lum * 13.0; int lo = int(floor(p));
        return mix(d[min(lo,13)], d[min(lo+1,13)], fract(p));
    } else if (pal < 1.5) {
        float p = lum * 11.0; int lo = int(floor(p));
        return mix(ir[min(lo,11)], ir[min(lo+1,11)], fract(p));
    } else if (pal < 2.5) {
        float p = lum * 9.0; int lo = int(floor(p));
        return mix(rb[min(lo,9)], rb[min(lo+1,9)], fract(p));
    } else if (pal < 3.5) {
        float p = lum * 8.0; int lo = int(floor(p));
        return mix(ar[min(lo,8)], ar[min(lo+1,8)], fract(p));
    } else {
        float p = lum * 8.0; int lo = int(floor(p));
        return mix(ni[min(lo,8)], ni[min(lo+1,8)], fract(p));
    }
}
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float lum = dot(orig.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 thermal = thermalLookup(lum, u_palette);
    vec3 result = mix(orig.rgb, thermal, u_intensity);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_RGBSHIFT=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform vec2 u_rOffset;
uniform vec2 u_bOffset;
uniform float u_intensity;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 texel = 1.0 / u_resolution;
    vec2 rOff = u_rOffset * texel * u_intensity;
    vec2 bOff = u_bOffset * texel * u_intensity;
    float r = texture(u_texture, v_texCoord + rOff).r;
    float b = texture(u_texture, v_texCoord + bOff).b;
    vec3 result = vec3(r, orig.g, b);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_WAVE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_amplitude;
uniform float u_frequency;
uniform float u_speed;
uniform float u_mode;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 uv = v_texCoord;
    float t = u_time * u_speed * 0.05;
    float amp = u_amplitude * 0.5 / u_resolution.x;
    if (u_mode < 0.5) {
        float off = sin(uv.y * u_frequency * 0.05 * u_resolution.y + t) * amp;
        uv.x = clamp(uv.x + off, 0.0, 1.0);
    } else if (u_mode < 1.5) {
        float off = sin(uv.x * u_frequency * 0.05 * u_resolution.x + t) * amp;
        uv.y = clamp(uv.y + off, 0.0, 1.0);
    } else {
        vec2 delta = uv - 0.5;
        float dist = length(delta * u_resolution);
        float wave = sin(dist * u_frequency * 0.05 + t) * amp;
        vec2 dir = normalize(delta + 0.0001);
        uv = clamp(uv + dir * wave, 0.0, 1.0);
    }
    vec3 result = texture(u_texture, uv).rgb;
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_DITHER=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform vec4 u_videoRect;     // video area: x, y (from the bottom), width, height, all 0..1
uniform float u_strength;     // 0..1 mix with the original
uniform float u_pixelation;   // block size in canvas pixels
uniform float u_matrix;       // 2, 4 or 8
uniform float u_palCount;     // colours used (2..18)
uniform vec3 u_pal[18];       // 0..255
uniform float u_opacity;
out vec4 fragColor;

float bayer(ivec2 b, int n) {
    if (n == 2) { const float m2[4] = float[4](0.0,2.0,3.0,1.0); return m2[b.y * 2 + b.x]; }
    if (n == 4) { const float m4[16] = float[16](0.0,8.0,2.0,10.0, 12.0,4.0,14.0,6.0, 3.0,11.0,1.0,9.0, 15.0,7.0,13.0,5.0); return m4[b.y * 4 + b.x]; }
    const float m8[64] = float[64](
        0.0,32.0,8.0,40.0,2.0,34.0,10.0,42.0,  48.0,16.0,56.0,24.0,50.0,18.0,58.0,26.0,
        12.0,44.0,4.0,36.0,14.0,46.0,6.0,38.0,  60.0,28.0,52.0,20.0,62.0,30.0,54.0,22.0,
        3.0,35.0,11.0,43.0,1.0,33.0,9.0,41.0,   51.0,19.0,59.0,27.0,49.0,17.0,57.0,25.0,
        15.0,47.0,7.0,39.0,13.0,45.0,5.0,37.0,  63.0,31.0,55.0,23.0,61.0,29.0,53.0,21.0);
    return m8[b.y * 8 + b.x];
}

void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 rel = (v_texCoord - u_videoRect.xy) / u_videoRect.zw;
    if (rel.x < 0.0 || rel.y < 0.0 || rel.x > 1.0 || rel.y > 1.0) { fragColor = orig; return; }
    vec2 vid = u_videoRect.zw * u_resolution;
    vec2 p = floor(vec2(rel.x, 1.0 - rel.y) * vid);            // pixel from the video's top-left
    float px = max(1.0, u_pixelation);
    vec2 block = floor(p / px);
    // the block's own colour (its middle), so Pixelation makes real blocks
    vec2 mid = min(block * px + floor(px * 0.5), vid - 1.0) + 0.5;
    vec2 uv = u_videoRect.xy + vec2(mid.x / vid.x, 1.0 - mid.y / vid.y) * u_videoRect.zw;
    vec3 src = texture(u_texture, uv).rgb * 255.0;
    int n = int(u_matrix + 0.5);
    ivec2 b = ivec2(mod(block, float(n)));
    float threshold = bayer(b, n) / float(n * n) * 255.0;
    vec3 c = src + (threshold - 128.0) * 0.5;
    // nearest palette colour, redmean distance (as the CPU version)
    vec3 best = u_pal[0]; float bestD = 1e20;
    int count = int(u_palCount + 0.5);
    for (int i = 0; i < 18; i++) {
        if (i >= count) break;
        vec3 q = u_pal[i], d = c - q;
        float rMean = (c.r + q.r) * 0.5;
        float dist = (2.0 + rMean / 256.0) * d.r * d.r + 4.0 * d.g * d.g + (2.0 + (255.0 - rMean) / 256.0) * d.b * d.b;
        if (dist < bestD) { bestD = dist; best = q; }
    }
    vec3 outc = mix(orig.rgb, best / 255.0, u_strength);
    fragColor = vec4(mix(orig.rgb, outc, u_opacity), 1.0);
}`,FRAG_SWIRL=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_angle;
uniform float u_radius;
uniform float u_opacity;
out vec4 fragColor;
${VIDEO_RECT_GLSL}
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    // Work in pixels around the video's centre; radius is a share of the video's shorter side (like the CPU version)
    vec2 vpx = vrRect().zw * u_resolution;
    vec2 delta = (vrToLocal(v_texCoord) - 0.5) * vpx;
    float dist = length(delta) / (0.5 * min(vpx.x, vpx.y));
    float radius = u_radius;
    vec2 uv = v_texCoord;
    if (dist < radius) {
        float pct = (radius - dist) / radius;
        float theta = pct * pct * u_angle;
        float s = sin(theta), c = cos(theta);
        delta = vec2(delta.x * c - delta.y * s, delta.x * s + delta.y * c);
        uv = vrClamp(vrToCanvas(delta / vpx + 0.5), u_resolution);
    }
    vec3 result = texture(u_texture, uv).rgb;
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_RIPPLE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_amplitude;
uniform float u_frequency;
uniform float u_speed;
uniform float u_damping;
uniform float u_opacity;
out vec4 fragColor;
${VIDEO_RECT_GLSL}
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    // Rings spread from the video's centre, measured in pixels so they stay round on any clip shape
    vec2 vpx = vrRect().zw * u_resolution;
    vec2 delta = (vrToLocal(v_texCoord) - 0.5) * vpx;
    float dist = length(delta);
    float maxR = length(vpx) * 0.5;
    float dampFactor = u_damping > 0.0 ? exp(-dist / maxR * u_damping * 3.0) : 1.0;
    float wave = sin(dist * u_frequency * 0.05 - u_time * u_speed * 0.1) * u_amplitude * 0.3 * dampFactor;
    vec2 dir = normalize(delta + 0.0001);
    vec2 uv = vrClamp(v_texCoord + dir * wave / u_resolution, u_resolution);
    vec3 result = texture(u_texture, uv).rgb;
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_NTSC=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_chromaBleed;
uniform float u_instability;
uniform float u_noise;
uniform float u_rolling;
uniform float u_opacity;
out vec4 fragColor;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 texel = 1.0 / u_resolution;
    vec3 result = orig.rgb;
    if (u_chromaBleed > 0.0) {
        float bleed = u_chromaBleed * 8.0 * texel.x;
        result.r = result.r * 0.5 + texture(u_texture, vec2(v_texCoord.x + bleed, v_texCoord.y)).r * 0.5;
        result.b = result.b * 0.5 + texture(u_texture, vec2(v_texCoord.x - bleed, v_texCoord.y)).b * 0.5;
    }
    if (u_instability > 0.0) {
        float jitter = (hash(vec2(floor(v_texCoord.y * u_resolution.y * 0.5), floor(u_time * 30.0))) - 0.5) * u_instability * 0.118;
        result.r += jitter;
        result.g -= jitter * 0.5;
    }
    if (u_noise > 0.0) {
        float n = hash(v_texCoord * u_resolution + u_time * 1000.0);
        if (n > 1.0 - u_noise * 0.4) {
            float noiseVal = (hash(v_texCoord * u_resolution + u_time * 999.0) - 0.5) * u_noise * 0.314;
            result += vec3(noiseVal);
        }
    }
    if (u_rolling > 0.5) {
        float barPos = fract(u_time * 0.5);
        float barWidth = 0.08;
        float dist = abs(v_texCoord.y - barPos);
        if (dist < barWidth) result += vec3(0.118 * (1.0 - dist / barWidth));
    }
    fragColor = vec4(mix(orig.rgb, clamp(result, 0.0, 1.0), u_opacity), 1.0);
}`,FRAG_COLORBAL=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec3 u_shadow;
uniform vec3 u_mid;
uniform vec3 u_hi;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float lum = dot(orig.rgb, vec3(0.299, 0.587, 0.114));
    float sw = max(0.0, 1.0 - lum * 3.0);
    float mw = max(0.0, 1.0 - abs(lum - 0.5) * 4.0);
    float hw = max(0.0, lum * 3.0 - 2.0);
    vec3 shift = u_shadow * sw + u_mid * mw + u_hi * hw;
    vec3 result = clamp(orig.rgb + shift, 0.0, 1.0);
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_RGBGAIN=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_rGain;
uniform float u_gGain;
uniform float u_bGain;
uniform float u_gamma;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float invG = u_gamma > 0.0 ? 1.0 / u_gamma : 1.0;
    vec3 result = pow(clamp(orig.rgb * vec3(u_rGain, u_gGain, u_bGain), 0.0, 1.0), vec3(invG));
    fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
}`,FRAG_CURVE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_intensity;   // 0-1
uniform float u_mode;        // 0=barrel,1=pincushion,2=fisheye,3=squeeze,4=mustache
uniform float u_fringe;      // chromatic fringe amount 0-1
uniform float u_opacity;
uniform vec2 u_resolution;
out vec4 fragColor;
${VIDEO_RECT_GLSL}

vec2 distort(vec2 uv, float k) {
    vec2 centered = uv - 0.5;
    float r2 = dot(centered, centered);
    float mode = u_mode;
    float factor;
    if (mode < 0.5) {
        // Barrel: edges push outward
        factor = 1.0 + k * r2;
    } else if (mode < 1.5) {
        // Pincushion: edges pull inward
        factor = 1.0 - k * r2;
    } else if (mode < 2.5) {
        // Fisheye: stronger radial with r^4 term
        factor = 1.0 + k * r2 + k * 0.5 * r2 * r2;
    } else if (mode < 3.5) {
        // Squeeze: horizontal barrel + vertical pincushion
        float kx = 1.0 + k * centered.x * centered.x;
        float ky = 1.0 - k * 0.5 * centered.y * centered.y;
        return vec2(centered.x * kx, centered.y * ky) + 0.5;
    } else {
        // Mustache: barrel center + pincushion edges (r^2 - r^4)
        factor = 1.0 + k * (r2 - 2.5 * r2 * r2);
    }
    return centered * factor + 0.5;
}

void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    float k = u_intensity * 2.0;
    // Bend around the video's centre, not the canvas's, and never sample the bars beside it
    vec2 lv = vrToLocal(v_texCoord);

    if (u_fringe > 0.01) {
        // Chromatic fringe: offset R and B channels slightly
        float fk = u_fringe * 0.15;
        vec2 uvR = vrToCanvas(distort(lv, k * (1.0 + fk)));
        vec2 uvG = vrToCanvas(distort(lv, k));
        vec2 uvB = vrToCanvas(distort(lv, k * (1.0 - fk)));
        float r = texture(u_texture, vrClampInner(uvR, u_resolution)).r;
        float g = texture(u_texture, vrClampInner(uvG, u_resolution)).g;
        float b = texture(u_texture, vrClampInner(uvB, u_resolution)).b;
        vec3 result = vec3(r, g, b);
        fragColor = vec4(mix(orig.rgb, result, u_opacity), 1.0);
    } else {
        vec2 uv = vrToCanvas(distort(lv, k));
        vec4 result = texture(u_texture, vrClampInner(uv, u_resolution));
        fragColor = vec4(mix(orig.rgb, result.rgb, u_opacity), 1.0);
    }
}`,FRAG_BLEND=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform sampler2D u_original;
uniform float u_blendMode;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec3 base = texture(u_original, v_texCoord).rgb;
    vec3 blend = texture(u_texture, v_texCoord).rgb;
    vec3 result;
    if (u_blendMode < 0.5) {
        result = blend;
    } else if (u_blendMode < 1.5) {
        result = base * blend;
    } else if (u_blendMode < 2.5) {
        result = 1.0 - (1.0 - base) * (1.0 - blend);
    } else if (u_blendMode < 3.5) {
        result = vec3(
            base.r < 0.5 ? 2.0*base.r*blend.r : 1.0-2.0*(1.0-base.r)*(1.0-blend.r),
            base.g < 0.5 ? 2.0*base.g*blend.g : 1.0-2.0*(1.0-base.g)*(1.0-blend.g),
            base.b < 0.5 ? 2.0*base.b*blend.b : 1.0-2.0*(1.0-base.b)*(1.0-blend.b));
    } else if (u_blendMode < 4.5) {
        result = vec3(
            blend.r < 0.5 ? base.r-(1.0-2.0*blend.r)*base.r*(1.0-base.r) : base.r+(2.0*blend.r-1.0)*(sqrt(base.r)-base.r),
            blend.g < 0.5 ? base.g-(1.0-2.0*blend.g)*base.g*(1.0-base.g) : base.g+(2.0*blend.g-1.0)*(sqrt(base.g)-base.g),
            blend.b < 0.5 ? base.b-(1.0-2.0*blend.b)*base.b*(1.0-base.b) : base.b+(2.0*blend.b-1.0)*(sqrt(base.b)-base.b));
    } else if (u_blendMode < 5.5) {
        result = vec3(
            blend.r < 0.5 ? 2.0*base.r*blend.r : 1.0-2.0*(1.0-base.r)*(1.0-blend.r),
            blend.g < 0.5 ? 2.0*base.g*blend.g : 1.0-2.0*(1.0-base.g)*(1.0-blend.g),
            blend.b < 0.5 ? 2.0*base.b*blend.b : 1.0-2.0*(1.0-base.b)*(1.0-blend.b));
    } else if (u_blendMode < 6.5) {
        result = abs(base - blend);
    } else {
        result = base + blend - 2.0 * base * blend;
    }
    fragColor = vec4(mix(base, result, u_opacity), 1.0);
}`,FRAG_DATAMOSH=`#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;   // current frame
uniform sampler2D u_history;   // persistent history (accumulates)
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_opacity;
uniform float u_decay;         // 0=max melt persistence, 1=fast refresh
uniform float u_threshold;     // motion sensitivity (lower=more melt)
uniform float u_intensity;     // displacement magnitude
uniform float u_mode;          // 0=melt, 1=shatter

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Estimate motion direction from frame difference (poor-man's optical flow)
vec2 estimateMotion(vec2 uv, float px) {
    float cL = length(texture(u_texture, uv - vec2(px, 0.0)).rgb - texture(u_history, uv - vec2(px, 0.0)).rgb);
    float cR = length(texture(u_texture, uv + vec2(px, 0.0)).rgb - texture(u_history, uv + vec2(px, 0.0)).rgb);
    float cU = length(texture(u_texture, uv + vec2(0.0, px)).rgb - texture(u_history, uv + vec2(0.0, px)).rgb);
    float cD = length(texture(u_texture, uv - vec2(0.0, px)).rgb - texture(u_history, uv - vec2(0.0, px)).rgb);
    return vec2(cR - cL, cU - cD);
}

void main() {
    vec2 uv = v_texCoord;
    vec2 px = 1.0 / u_resolution;
    vec4 current = texture(u_texture, uv);
    vec4 history = texture(u_history, uv);

    // Motion vector at multiple scales for robust flow
    vec2 motionNear = estimateMotion(uv, px.x * 2.0);
    vec2 motionFar  = estimateMotion(uv, px.x * 5.0);
    vec2 motion = mix(motionNear, motionFar, 0.35);
    float motionMag = length(motion);

    // Refresh rate — very slow so melt persists hard
    float refresh = u_decay * 0.08;

    vec3 result;

    if (u_mode < 0.5) {
        // ── MELT MODE (classic I-frame removal) ──
        // Large displacement scale — this is what makes it dramatic
        float dispScale = u_intensity * 0.15;
        vec2 disp = motion * dispScale;

        // Multi-tap displaced history — smoother, more liquid melt
        vec2 d1 = clamp(uv + disp, 0.0, 1.0);
        vec2 d2 = clamp(uv + disp * 1.3, 0.0, 1.0);
        vec2 d3 = clamp(uv + disp * 0.6, 0.0, 1.0);
        vec3 melted = (texture(u_history, d1).rgb * 0.5 +
                       texture(u_history, d2).rgb * 0.25 +
                       texture(u_history, d3).rgb * 0.25);

        // Motion mask — even tiny motion keeps the melt going
        float motionMask = smoothstep(u_threshold * 0.02, u_threshold * 0.15, motionMag);

        // Almost always keep the displaced history — barely let current in
        float keepMelt = 1.0 - refresh - (1.0 - motionMask) * refresh * 4.0;
        keepMelt = clamp(keepMelt, 0.0, 0.99);
        result = mix(current.rgb, melted, keepMelt);

        // Chromatic aberration along motion direction
        float cShift = motionMag * u_intensity * 0.025;
        vec2 chromaDir = normalize(motion + vec2(0.001));
        result.r = mix(result.r, texture(u_history, clamp(d1 + chromaDir * cShift, 0.0, 1.0)).r, motionMask * 0.6);
        result.b = mix(result.b, texture(u_history, clamp(d1 - chromaDir * cShift, 0.0, 1.0)).b, motionMask * 0.6);

        // Boost saturation in melted areas — makes colors pop like real datamosh
        float lum = dot(result, vec3(0.299, 0.587, 0.114));
        result = mix(vec3(lum), result, 1.0 + motionMask * 0.4);

    } else {
        // ── SHATTER MODE (extreme melt + multi-directional) ──
        // Even larger displacement + perpendicular spread
        float dispScale = u_intensity * 0.22;
        vec2 disp = motion * dispScale;
        vec2 perpDisp = vec2(-motion.y, motion.x) * dispScale * 0.4;

        // 5-tap: forward, spread left/right, further forward, and a wild offset
        vec2 d1 = clamp(uv + disp, 0.0, 1.0);
        vec2 d2 = clamp(uv + disp + perpDisp, 0.0, 1.0);
        vec2 d3 = clamp(uv + disp - perpDisp, 0.0, 1.0);
        vec2 d4 = clamp(uv + disp * 1.8, 0.0, 1.0);
        vec2 d5 = clamp(uv + disp * 0.4 + perpDisp * 1.5, 0.0, 1.0);

        vec3 melted = texture(u_history, d1).rgb * 0.3 +
                      texture(u_history, d2).rgb * 0.2 +
                      texture(u_history, d3).rgb * 0.2 +
                      texture(u_history, d4).rgb * 0.15 +
                      texture(u_history, d5).rgb * 0.15;

        float motionMask = smoothstep(u_threshold * 0.01, u_threshold * 0.1, motionMag);

        float keepMelt = 1.0 - refresh * 0.5 - (1.0 - motionMask) * refresh * 2.0;
        keepMelt = clamp(keepMelt, 0.0, 0.995);
        result = mix(current.rgb, melted, keepMelt);

        // Heavy chromatic shatter
        float cShift = motionMag * u_intensity * 0.04;
        result.r = texture(u_history, clamp(d1 + vec2(cShift, cShift * 0.5), 0.0, 1.0)).r * keepMelt +
                   current.r * (1.0 - keepMelt);
        result.b = texture(u_history, clamp(d2 - vec2(cShift * 0.5, cShift), 0.0, 1.0)).b * keepMelt +
                   current.b * (1.0 - keepMelt);

        // Aggressive saturation boost
        float lum = dot(result, vec3(0.299, 0.587, 0.114));
        result = mix(vec3(lum), result, 1.0 + motionMask * 0.7);
    }

    fragColor = vec4(mix(current.rgb, result, u_opacity), 1.0);
}`,FRAG_DOTS=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform vec4 u_videoRect;     // video area: x, y (from the bottom), width, height, all 0..1
uniform float u_scale;        // grid step in canvas pixels
uniform float u_angle;        // radians
uniform float u_veil;         // white veil 0..1 (Opacity)
uniform float u_opacity;
out vec4 fragColor;

void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 res = u_resolution;
    // the part of the video on the canvas, in pixels from the top-left (as the CPU's visible bounds)
    vec2 a = vec2(u_videoRect.x, 1.0 - u_videoRect.y - u_videoRect.w) * res;
    vec2 b = a + u_videoRect.zw * res;
    a = max(a, vec2(0.0)); b = min(b, res);
    vec2 p = vec2(v_texCoord.x, 1.0 - v_texCoord.y) * res;
    if (p.x < a.x || p.y < a.y || p.x > b.x || p.y > b.y) { fragColor = orig; return; }
    vec2 c = (a + b) * 0.5;
    float half_ = max(b.x - a.x, b.y - a.y) * 0.75;
    float cs = cos(u_angle), sn = sin(u_angle);
    vec2 d = p - c;
    vec2 local = vec2(d.x * cs + d.y * sn, -d.x * sn + d.y * cs);
    vec2 g = -half_ + floor((local + half_) / u_scale + 0.5) * u_scale;   // nearest dot centre on the grid
    vec2 at = vec2(g.x * cs - g.y * sn, g.x * sn + g.y * cs) + c;          // ...on the canvas
    vec2 texel = clamp(floor(at), vec2(0.0), res - 1.0) + 0.5;
    vec3 under = texture(u_texture, vec2(texel.x / res.x, 1.0 - texel.y / res.y)).rgb;
    float bri = dot(under, vec3(0.299, 0.587, 0.114));
    float r = u_scale * 0.45 * (1.0 - bri);
    float cover = r > 0.3 ? clamp(r - length(local - g) + 0.5, 0.0, 1.0) : 0.0;
    vec3 col = mix(mix(orig.rgb, vec3(1.0), u_veil), vec3(0.0), cover);
    fragColor = vec4(mix(orig.rgb, col, u_opacity), 1.0);
}`,FRAG_REMAP=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform vec4 u_videoRect;
uniform float u_mode, u_a, u_b, u_c, u_d, u_time, u_opacity;
out vec4 fragColor;
const float TAU = 6.28318530718;
vec2 S, E;   // visible video: first pixel, one past the last
vec3 px(vec2 q) {               // the pixel at q (rounded), held inside the video
    q = clamp(floor(q + 0.5), S, E - 1.0);
    return texelFetch(u_texture, ivec2(q.x, u_resolution.y - 1.0 - q.y), 0).rgb;
}
float ch(vec2 q, int c) { return px(q)[c]; }
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 res = u_resolution;
    vec2 a = vec2(u_videoRect.x, 1.0 - u_videoRect.y - u_videoRect.w) * res;
    S = floor(max(a, vec2(0.0)));
    E = floor(min(a + u_videoRect.zw * res, res));
    vec2 p = vec2(floor(v_texCoord.x * res.x), floor((1.0 - v_texCoord.y) * res.y));
    if (p.x < S.x || p.y < S.y || p.x >= E.x || p.y >= E.y) { fragColor = orig; return; }
    vec2 size = E - S, c = (S + E) * 0.5, d = p - c;
    int mode = int(u_mode + 0.5);
    vec3 col = orig.rgb;
    if (mode <= 3) {                                    // the blurs: 8 samples
        float dist = length(d), ang = atan(d.y, d.x);
        vec3 sum = vec3(0.0);
        for (int k = 0; k < 8; k++) {
            float f = float(k) / 7.0 - 0.5;
            vec2 q;
            if (mode == 0) q = p + vec2(cos(u_b), sin(u_b)) * (f * u_a);                 // motion: along an angle
            else if (mode == 1) { float a2 = ang + f * u_a * 0.01; q = c + dist * vec2(cos(a2), sin(a2)); }   // radial: around the middle
            else if (mode == 2) q = c + d * (1.0 + f * u_a * 0.15);                        // zoom: toward the middle
            else { float a2 = ang + f * u_a * 0.08; q = c + dist * vec2(cos(a2), sin(a2)); }                  // circ
            sum += px(q);
        }
        col = sum / 8.0;
    } else if (mode == 4) {                             // polar → rect
        vec2 n = (p - S) / size;
        float ang = n.x * TAU + u_a, r = n.y * min(size.x, size.y) * 0.5;
        vec2 q = floor(c + r * vec2(cos(ang), sin(ang)) + 0.5);
        col = (q.x >= S.x && q.x < E.x && q.y >= S.y && q.y < E.y) ? px(q) : vec3(0.0);
    } else if (mode == 5) {                             // rect → polar
        float ang = atan(d.y, d.x) - u_a;
        if (ang < 0.0) ang += TAU;
        col = px(vec2(S.x + ang / TAU * size.x, S.y + length(d) / (min(size.x, size.y) * 0.5) * size.y));
    } else if (mode == 6) {                             // reed glass: u_a rib width, u_b distortion
        float rib = mod(p.x - S.x, u_a) / u_a;
        float off = floor(sin(rib * 3.14159265359) * u_b * 0.3 + 0.5);
        if (u_c > 0.5) col = vec3(ch(vec2(p.x + off, p.y), 0), ch(vec2(p.x + floor(off * 0.7 + 0.5), p.y), 1), ch(vec2(p.x + floor(off * 0.4 + 0.5), p.y), 2));
        else col = px(vec2(p.x + off, p.y));
    } else {                                            // elastic grid: u_a size, u_b warp, u_c speed, u_d animated
        vec2 n = (p - S) / size;
        float t = u_d > 0.5 ? u_time * 1.2 * u_c : 0.0; // was frameCount * speed * 0.02: the same at 60 fps, now steady at any speed
        float ox = sin(n.y * u_a * 0.7 + t) * cos(n.x * u_a * 0.5 + t * 0.7) * u_b;
        float oy = cos(n.x * u_a * 0.6 + t * 1.1) * sin(n.y * u_a * 0.8 + t * 0.5) * u_b;
        col = px(p + vec2(ox, oy));
    }
    fragColor = vec4(mix(orig.rgb, col, u_opacity), 1.0);
}`,FRAG_PALETTE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform vec4 u_videoRect;
uniform vec3 u_pal[18];
uniform float u_palCount, u_intensity, u_opacity;
out vec4 fragColor;
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 rel = (v_texCoord - u_videoRect.xy) / u_videoRect.zw;
    if (rel.x < 0.0 || rel.y < 0.0 || rel.x > 1.0 || rel.y > 1.0) { fragColor = orig; return; }
    vec3 c = orig.rgb * 255.0, best = u_pal[0]; float bestD = 1e20;
    for (int i = 0; i < 18; i++) {
        if (i >= int(u_palCount + 0.5)) break;
        vec3 d = c - u_pal[i]; float dist = dot(d, d);
        if (dist < bestD) { bestD = dist; best = u_pal[i]; }
    }
    vec3 col = mix(orig.rgb, best / 255.0, u_intensity);
    fragColor = vec4(mix(orig.rgb, col, u_opacity), 1.0);
}`,GLSL_CANVAS_PX=`
vec2 cpS, cpE;
void canvasArea() {
    vec2 a = vec2(u_videoRect.x, 1.0 - u_videoRect.y - u_videoRect.w) * u_resolution;
    cpS = max(a, vec2(0.0)); cpE = min(a + u_videoRect.zw * u_resolution, u_resolution);
}
vec2 canvasPx() { return vec2(v_texCoord.x, 1.0 - v_texCoord.y) * u_resolution; }
vec3 colorAt(vec2 q) {          // the pixel under canvas point q (floored), as the CPU reads pixels[]
    q = clamp(floor(q), vec2(0.0), u_resolution - 1.0) + 0.5;
    return texture(u_texture, vec2(q.x / u_resolution.x, 1.0 - q.y / u_resolution.y)).rgb;
}
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float erfa(float x) { float x2 = x * x, a = 0.147; return sign(x) * sqrt(1.0 - exp(-x2 * (1.27324 + a * x2) / (1.0 + a * x2))); }
`,FRAG_LED=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform vec4 u_videoRect;
uniform float u_cell, u_gap, u_blur, u_bright, u_circle, u_d, u_opacity;   // u_cell, u_gap, u_blur in CSS px; u_d = pixel density
out vec4 fragColor;
${GLSL_CANVAS_PX}
float shapeCover(vec2 q, vec2 o, float cs) {        // 0..1 of the cell shape at q (CSS px), cell top-left o
    if (u_circle > 0.5) return clamp(cs * 0.5 - length(q - o - cs * 0.5) + 0.5, 0.0, 1.0);
    vec2 h = vec2(cs * 0.5), r = vec2(cs * 0.15), dq = abs(q - o - h) - (h - r);
    float sd = length(max(dq, 0.0)) + min(max(dq.x, dq.y), 0.0) - r.x;
    return clamp(0.5 - sd, 0.0, 1.0);
}
float glowCover(vec2 q, vec2 o, float cs, float sig) {   // the cell's shape blurred (rounded corners ignored)
    if (sig <= 0.0) return 0.0;
    float k = 1.0 / (sig * 1.41421356);
    if (u_circle > 0.5) { float r = length(q - o - cs * 0.5); return clamp(0.5 * (1.0 - erfa((r - cs * 0.5) * k)), 0.0, 1.0); }
    vec2 a = (o - q) * k, b = (o + cs - q) * k;
    return 0.25 * (erfa(b.x) - erfa(a.x)) * (erfa(b.y) - erfa(a.y));
}
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    canvasArea();
    vec2 P = canvasPx();
    if (P.x < cpS.x || P.y < cpS.y || P.x >= cpE.x || P.y >= cpE.y) { fragColor = orig; return; }
    vec2 q = P / u_d;                                // CSS px, like the CPU drawing
    vec2 start = floor(cpS / u_d);
    float step = u_cell + u_gap;
    vec2 cell = floor((q - start) / step);
    vec3 col = vec3(0.0);                            // black screen
    float sig = u_blur * 0.5;
    for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
        vec2 c = cell + vec2(dx, dy);
        if (c.x < 0.0 || c.y < 0.0) continue;
        vec2 o = start + c * step;
        if (o.x >= cpE.x / u_d || o.y >= cpE.y / u_d) continue;
        vec3 cc = min(floor(colorAt((o + u_cell * 0.5) * u_d) * 255.0 * u_bright + 0.5), 255.0) / 255.0;
        float g = glowCover(q, o, u_cell, sig);
        col = mix(col, cc, g);                       // its glow, then the cell itself, over what is there
        col = mix(col, cc, shapeCover(q, o, u_cell));
    }
    fragColor = vec4(mix(orig.rgb, col, u_opacity), 1.0);
}`,FRAG_PRINTSTAMP=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform vec4 u_videoRect;
uniform float u_size, u_contrast, u_grain, u_d, u_time, u_opacity;
out vec4 fragColor;
${GLSL_CANVAS_PX}
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    canvasArea();
    vec2 P = canvasPx();
    if (P.x < cpS.x || P.y < cpS.y || P.x >= cpE.x || P.y >= cpE.y) { fragColor = orig; return; }
    vec2 q = P / u_d, start = cpS / u_d;
    float frame = floor(u_time * 60.0);
    vec3 paper = vec3(245.0, 240.0, 230.0) / 255.0, ink = vec3(20.0, 15.0, 10.0) / 255.0;
    vec3 col = paper;
    vec2 cell = floor((q - start) / u_size);
    for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
        vec2 c = cell + vec2(dx, dy);
        vec2 mid = start + (c + 0.5) * u_size;
        if (c.x < 0.0 || c.y < 0.0 || mid.x - u_size * 0.5 >= cpE.x / u_d || mid.y - u_size * 0.5 >= cpE.y / u_d) continue;
        float bri = dot(colorAt(mid * u_d), vec3(0.299, 0.587, 0.114));
        bri = clamp(0.5 + (bri - 0.5) * u_contrast, 0.0, 1.0);
        float r = (1.0 - bri) * u_size * 0.48;
        if (r < 0.3) continue;
        vec2 j = u_grain > 0.0 ? (vec2(hash12(c + frame * 1.31), hash12(c.yx + frame * 2.17)) - 0.5) * u_grain * 2.0 : vec2(0.0);
        col = mix(col, ink, clamp(r - length(q - mid - j) + 0.5, 0.0, 1.0));
    }
    // specks: about min(200, grain * 500) a frame over the video, each up to 30 * grain / 255 dark
    if (u_grain > 0.0) {
        vec2 area = (cpE - cpS) / u_d;
        float chance = min(200.0, floor(u_grain * 500.0 + 0.5)) / max(1.0, area.x * area.y);
        vec2 at = floor(q);
        if (hash12(at + frame * 7.7) < chance) col = mix(col, vec3(0.0), hash12(at.yx + frame * 3.3) * 30.0 * u_grain / 255.0);
    }
    fragColor = vec4(mix(orig.rgb, col, u_opacity), 1.0);
}`,FRAG_TONE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform vec4 u_videoRect;
uniform float u_mode, u_a, u_b, u_c, u_time, u_opacity;
uniform vec3 u_tint;
out vec4 fragColor;
float rnd(vec2 p, float k) { vec3 p3 = fract(vec3(p.xyx + k * 17.13) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 rel = (v_texCoord - u_videoRect.xy) / u_videoRect.zw;
    if (rel.x < 0.0 || rel.y < 0.0 || rel.x > 1.0 || rel.y > 1.0) { fragColor = orig; return; }
    vec3 c = orig.rgb * 255.0;
    vec2 p = floor(v_texCoord * u_resolution);
    float f = floor(u_time * 60.0);
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    int mode = int(u_mode + 0.5);
    vec3 col;
    if (mode == 0) {                                   // xerox: u_a contrast, u_b noise, u_c darkness (0..1)
        float th = 128.0 - (u_a - 0.5) * 80.0 + u_c * 40.0;
        if (u_b > 0.0) lum += (rnd(p, f) - 0.5) * u_b * 60.0;
        float v = lum > th ? 255.0 : 0.0;
        if (u_b > 0.0 && v == 255.0) v -= rnd(p, f + 0.5) * u_b * 20.0;
        col = vec3(clamp(floor(v + 0.5), 0.0, 255.0));
    } else if (mode == 1) {                            // grunge: u_a levels, u_b grain, u_tint
        float st = 255.0 / (u_a - 1.0);
        lum = floor(lum / st + 0.5) * st;
        if (u_b > 0.0) lum += (rnd(p, f) - 0.5) * u_b * 80.0;
        col = floor(u_tint * clamp(lum, 0.0, 255.0) / 255.0 + 0.5);
    } else {                                           // y2k blue: u_a shift, u_b glow, u_c grain
        vec3 t = vec3(lum * (1.0 - u_a * 0.7), lum * (1.0 - u_a * 0.3), min(255.0, lum + u_a * 80.0));
        if (u_b > 0.0 && lum > 150.0) { float gf = (lum - 150.0) / 105.0 * u_b; t += (255.0 - t) * gf * vec3(0.3, 0.5, 0.7); }
        if (u_c > 0.0) t += (rnd(p, f) - 0.5) * u_c * 40.0;
        col = clamp(floor(t + 0.5), 0.0, 255.0);
    }
    fragColor = vec4(mix(orig.rgb, col / 255.0, u_opacity), 1.0);
}`,FRAG_JITTER=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform vec4 u_videoRect;
uniform float u_off, u_block, u_mode, u_time, u_opacity;   // u_off, u_block in canvas px; u_mode 0 random, 1 shake, 2 perlin
out vec4 fragColor;
float rnd(vec2 p, float k) { vec3 p3 = fract(vec3(p.xyx + k * 17.13) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
// p5's noise(): value noise on a lattice, cosine-eased, 4 layers each half as strong (p5 reseeds it on every load,
// so only its character matters, not its exact pattern)
float vnoise(vec3 x) {
    vec3 i = floor(x), f = 0.5 * (1.0 - cos(fract(x) * 3.14159265359));
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float pnoise(vec3 x) { float r = 0.0, a = 0.5; for (int k = 0; k < 4; k++) { r += a * vnoise(x); x *= 2.0; a *= 0.5; } return r; }
void main() {
    vec4 orig = texture(u_texture, v_texCoord);
    vec2 res = u_resolution;
    vec2 a = vec2(u_videoRect.x, 1.0 - u_videoRect.y - u_videoRect.w) * res;
    vec2 S = floor(max(a, vec2(0.0))), E = floor(min(a + u_videoRect.zw * res, res));
    vec2 p = vec2(floor(v_texCoord.x * res.x), floor((1.0 - v_texCoord.y) * res.y));
    if (p.x < S.x || p.y < S.y || p.x >= E.x || p.y >= E.y) { fragColor = orig; return; }
    vec2 b = S + floor((p - S) / u_block) * u_block;   // the block's top-left
    vec2 o;
    if (u_mode > 1.5) { float t = u_time * 3.0; vec2 n = b * 0.02; o = floor((vec2(pnoise(vec3(n, t)), pnoise(vec3(n + 100.0, t))) - 0.5) * u_off * 4.0 + 0.5); }
    else if (u_mode > 0.5) { float t = u_time * 3.0; o = floor(vec2(sin(t * 7.0 + b.y * 0.01) * u_off, cos(t * 5.0 + b.x * 0.01) * u_off * 0.3) + 0.5); }
    else { float f = floor(u_time * 60.0); o = floor((vec2(rnd(b, f), rnd(b.yx, f + 0.5)) - 0.5) * u_off * 2.0 + 0.5); }
    vec2 q = clamp(b + o, S, E - 1.0);
    vec3 col = texelFetch(u_texture, ivec2(q.x, res.y - 1.0 - q.y), 0).rgb;
    fragColor = vec4(mix(orig.rgb, col, u_opacity), 1.0);
}`,FRAG_PXSORT_GPU=`#version 300 es
precision highp float;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_opacity;
uniform float u_lo;         // luminance low threshold (0-1)
uniform float u_hi;         // luminance high threshold (0-1)
uniform float u_direction;  // 0=horizontal, 1=vertical

float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
    vec2 uv = v_texCoord;
    vec3 col = texture(u_texture, uv).rgb;
    float lum = dot(col, vec3(0.299, 0.587, 0.114));

    if (lum >= u_lo && lum <= u_hi) {
        // Normalized position in the threshold range
        float t = (lum - u_lo) / max(u_hi - u_lo, 0.001);
        // Displacement magnitude in pixels, scaled by range position
        float maxDisp = 30.0 / (u_direction < 0.5 ? u_resolution.x : u_resolution.y);
        // Add subtle noise to break up uniform bands
        float noise = hash(floor(uv * u_resolution)) * 0.3;
        float disp = (t - 0.5 + noise) * maxDisp;
        vec2 sortUV;
        if (u_direction < 0.5) {
            sortUV = vec2(clamp(uv.x + disp, 0.0, 1.0), uv.y);
        } else {
            sortUV = vec2(uv.x, clamp(uv.y + disp, 0.0, 1.0));
        }
        vec3 sorted = texture(u_texture, sortUV).rgb;
        fragColor = vec4(mix(col, sorted, u_opacity), 1.0);
    } else {
        fragColor = vec4(col, 1.0);
    }
}`,FRAG_KALEID=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform float u_segments;
uniform float u_rotation;
uniform float u_opacity;
uniform vec2 u_resolution;
out vec4 fragColor;
${VIDEO_RECT_GLSL}
void main() {
    // Mirror around the video's centre in pixels (true angles on any clip shape)
    vec2 vpx = vrRect().zw * u_resolution;
    vec2 p = (vrToLocal(v_texCoord) - 0.5) * vpx;
    float angle = atan(p.y, p.x) + u_rotation;
    float r = length(p);
    float segAngle = 6.28318530718 / max(u_segments, 2.0);
    angle = mod(angle + segAngle * 100.0, segAngle);
    if (angle > segAngle * 0.5) angle = segAngle - angle;
    // Points that land past the video's edge fold back in like a mirror, so the corners never go black
    vec2 l = vec2(cos(angle), sin(angle)) * r / vpx + 0.5;
    l = 1.0 - abs(mod(l, 2.0) - 1.0);
    vec2 kaleidUV = vrClamp(vrToCanvas(l), u_resolution);
    vec4 orig = texture(u_texture, v_texCoord);
    vec4 kaleid = texture(u_texture, kaleidUV);
    fragColor = mix(orig, kaleid, u_opacity);
}`,FRAG_FEEDBACK=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform sampler2D u_history;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_opacity;
uniform float u_decay;
uniform float u_zoom;
uniform float u_rotation;
uniform float u_hueShift;
out vec4 fragColor;
vec3 rgb2hsv(vec3 c) {
    vec4 K = vec4(0.0, -1.0/3.0, 2.0/3.0, -1.0);
    vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
    vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
    float d = q.x - min(q.w, q.y);
    float e = 1.0e-10;
    return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
}
vec3 hsv2rgb(vec3 c) {
    vec4 K = vec4(1.0, 2.0/3.0, 1.0/3.0, 3.0);
    vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
    return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
}
void main() {
    vec4 current = texture(u_texture, v_texCoord);
    vec2 uv = v_texCoord - 0.5;
    float cs = cos(u_rotation); float sn = sin(u_rotation);
    uv = mat2(cs, -sn, sn, cs) * uv;
    uv /= (1.0 + u_zoom);
    uv += 0.5;
    vec4 history = texture(u_history, clamp(uv, 0.0, 1.0));
    if (u_hueShift > 0.001) {
        vec3 hsv = rgb2hsv(history.rgb);
        hsv.x = fract(hsv.x + u_hueShift);
        history.rgb = hsv2rgb(hsv);
    }
    vec3 result = mix(current.rgb, history.rgb, u_decay);
    fragColor = mix(current, vec4(result, 1.0), u_opacity);
}`,FRAG_DELAY=`#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec2 v_texCoord;
out vec4 fragColor;
uniform sampler2D u_texture;
uniform sampler2DArray u_frames;
uniform vec2 u_ages[32], u_resolution;
uniform int u_count;
uniform float u_opacity, u_history, u_depth, u_split, u_clock, u_direction, u_map;
${VIDEO_RECT_GLSL}

vec3 past(vec2 uv, float age) {
    if (age <= 0.0) return texture(u_texture, uv).rgb;
    int lo = 0, hi = u_count - 1;
    for (int i = 0; i < 5; ++i) {
        int mid = (lo + hi) / 2;
        if (u_ages[mid].x < age) lo = mid + 1;
        else hi = mid;
    }
    vec2 b = u_ages[lo];
    // Stay inside the small saved frame, or its soft edge mixes in the black bars.
    vec2 saved = vrToCanvas(clamp(vrToLocal(uv),.0042,.9958));
    vec3 older = texture(u_frames, vec3(saved,b.y)).rgb;
    if (age >= b.x) return older;
    vec2 a = lo == 0 ? vec2(0.) : u_ages[lo-1];
    vec3 newer = lo == 0 ? texture(u_texture,uv).rgb : texture(u_frames,vec3(saved,a.y)).rgb;
    return mix(newer,older,(age-a.x)/max(.000001,b.x-a.x));
}
vec2 mapped(vec2 p) {
    p = 1. - abs(mod(p,2.)-1.);
    if (u_direction > .5) p = p.yx;
    return vrClamp(vrToCanvas(vec2(p.x,1.-p.y)),u_resolution);
}
void main() {
    vec4 live = texture(u_texture,v_texCoord);
    if (u_history <= 0. || u_ages[u_count-1].x <= 0.) { fragColor = live; return; }
    vec2 p = vrToLocal(v_texCoord);
    p.y = 1.-p.y;
    if (u_direction > .5) p = p.yx;
    float age = p.x;
    vec2 uv = v_texCoord;
    float blueAge;
    if (u_map == 1.) {
        age += sin(6.2831853*p.y+3.*p.x)*p.x*(1.-p.x)*u_depth;
    } else if (u_map == 2.) {
        age = length(p-.5)*1.41421356;
    } else if (u_map == 3.) {
        float x = (p.x-.5)*384./216., y = p.y-.5;
        float r = clamp(4.+(.6+3.2*u_depth)*(sin(4.2*x-2.1*u_clock+1.8*y)+.65*cos(5.*y+1.5*u_clock)),0.,7.99);
        uv = mapped(p+vec2(16.*sin(1.8*r)/384.,6.*cos(1.5*r)/216.));
        age = r/8.;
    }
    age = clamp(age,0.,1.);
    vec3 colour = past(uv,age*u_history);
    if (u_split > 0.) {
        blueAge = u_map == 3. ? (floor(age*8.)+1.)/8. : age;
        float blue = past(mapped(p+vec2(u_split*27./384.,0.)),blueAge*u_history).b;
        colour.b = mix(colour.b,blue,min(.5,u_split));
    }
    fragColor = vec4(mix(live.rgb,colour,u_opacity),live.a);
}`,FRAG_TIMEWARP=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform sampler2D u_history;
uniform float u_time;
uniform float u_speed;
uniform float u_direction;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 current = texture(u_texture, v_texCoord);
    vec4 history = texture(u_history, v_texCoord);
    float scanPos = fract(u_time * u_speed * 0.5);
    float coord = u_direction < 0.5 ? v_texCoord.x : v_texCoord.y;
    float edge = smoothstep(scanPos - 0.005, scanPos + 0.005, coord);
    vec3 result = mix(history.rgb, current.rgb, edge);
    float lineDist = abs(coord - scanPos);
    float line = smoothstep(0.01, 0.0, lineDist);
    result = mix(result, vec3(1.0), line * 0.9);
    fragColor = mix(current, vec4(result, 1.0), u_opacity);
}`,FRAG_FLOWFIELD=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_scale;
uniform float u_strength;
uniform float u_speed;
uniform float u_opacity;
out vec4 fragColor;
vec3 mod289v3(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec2 mod289v2(vec2 x){return x-floor(x*(1.0/289.0))*289.0;}
vec3 permute(vec3 x){return mod289v3(((x*34.0)+1.0)*x);}
float snoise(vec2 v){
    const vec4 C=vec4(0.211324865405187,0.366025403784439,-0.577350269189626,0.024390243902439);
    vec2 i=floor(v+dot(v,C.yy));
    vec2 x0=v-i+dot(i,C.xx);
    vec2 i1=(x0.x>x0.y)?vec2(1.0,0.0):vec2(0.0,1.0);
    vec4 x12=x0.xyxy+C.xxzz;x12.xy-=i1;
    i=mod289v2(i);
    vec3 p=permute(permute(i.y+vec3(0.0,i1.y,1.0))+i.x+vec3(0.0,i1.x,1.0));
    vec3 m=max(0.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.0);
    m=m*m;m=m*m;
    vec3 x=2.0*fract(p*C.www)-1.0;
    vec3 h=abs(x)-0.5;
    vec3 ox=floor(x+0.5);
    vec3 a0=x-ox;
    m*=1.79284291400159-0.85373472095314*(a0*a0+h*h);
    vec3 g;g.x=a0.x*x0.x+h.x*x0.y;g.yz=a0.yz*x12.xz+h.yz*x12.yw;
    return 130.0*dot(m,g);
}
vec2 curlNoise(vec2 p){
    float eps=0.01;
    float dx=snoise(p+vec2(0.0,eps))-snoise(p-vec2(0.0,eps));
    float dy=snoise(p+vec2(eps,0.0))-snoise(p-vec2(eps,0.0));
    return vec2(dx,-dy)/(2.0*eps);
}
void main(){
    vec2 uv=v_texCoord;
    float t=u_time*u_speed*0.3;
    vec2 nc=uv*u_scale+vec2(t*0.1,t*0.07);
    vec2 d=curlNoise(nc);
    d+=curlNoise(nc*2.0+5.0)*0.5;
    d+=curlNoise(nc*4.0+10.0)*0.25;
    vec2 displaced=clamp(uv+d*u_strength*0.003,0.0,1.0);
    vec4 orig=texture(u_texture,v_texCoord);
    vec4 flowed=texture(u_texture,displaced);
    fragColor=mix(orig,flowed,u_opacity);
}`,FRAG_FREEZE=`#version 300 es
precision highp float;
in vec2 v_texCoord;
uniform sampler2D u_texture;
uniform sampler2D u_history;
uniform float u_hold;
uniform float u_opacity;
out vec4 fragColor;
void main() {
    vec4 current = texture(u_texture, v_texCoord);
    vec4 frozen = texture(u_history, v_texCoord);
    vec3 result = mix(current.rgb, frozen.rgb, u_hold);
    fragColor = mix(current, vec4(result, 1.0), u_opacity);
}`,BLEND_NORMAL=0,BLEND_MULTIPLY=1,BLEND_SCREEN=2,BLEND_OVERLAY=3,BLEND_SOFT_LIGHT=4,BLEND_HARD_LIGHT=5,BLEND_DIFFERENCE=6,BLEND_EXCLUSION=7,MOTION_CARRY=["fade","held","value","phase","eased","box","rows","travel","spin","angle","levels","shown"];class ShaderFXPipeline{constructor(){this.gl=null,this.glCanvas=null,this.quadVAO=null,this._videoRect=new Float32Array([0,0,1,1]),this.quadVBO=null,this.sourceTexture=null,this.framebuffers=[null,null],this.fbTextures=[null,null],this.programs=new Map,this.effectChain=[],this.activeEffects=new Set,this.effectOpacity=new Map,this.effectBlendMode=new Map,this.width=0,this.height=0,this.enabled=!1,this.ready=!1,this._pingPongIdx=0,this._blendProgram=null,this._historyFBO=null,this._historyTexture=null,this._historyValid=!1,this._persistFBOs=new Map}init(t,i){this.width=t,this.height=i,this.glCanvas=document.createElement("canvas"),this.glCanvas.width=t,this.glCanvas.height=i,this.glCanvas.style.display="none";const e=this.glCanvas.getContext("webgl2",{alpha:!1,depth:!1,stencil:!1,antialias:!1,premultipliedAlpha:!1,preserveDrawingBuffer:!0});return e?(this.gl=e,console.log("[ShaderFX] WebGL2 context created:",e.getParameter(e.VERSION)),this.glCanvas.addEventListener("webglcontextlost",o=>{o.preventDefault(),this.ready=!1,this.clearDelay(),this.dropPerson(),this._persistFBOs.clear(),this._historyFBO=this._historyTexture=this._blendProgram=null,this.programs.clear();for(const r of Object.keys(SHADER_EFFECT_REGISTRY))delete SHADER_EFFECT_REGISTRY[r];console.warn("[ShaderFX] Context lost")}),this.glCanvas.addEventListener("webglcontextrestored",()=>{console.log("[ShaderFX] Context restored — reinitializing"),this.ready=!1,this._initQuad(),this.sourceTexture=this._createTexture(),this._initFramebuffers(),this._initHistoryFBO(),_asciiAtlas=null,this.registerEffect("passthrough",VERT_PASSTHROUGH,FRAG_PASSTHROUGH),this.ready=!0;try{registerCoreShaderEffects(),shaderFX.setEffectChain(SHADER_CHAIN_ORDER)}catch{}}),this._initQuad(),this.sourceTexture=this._createTexture(),this._initFramebuffers(),this._initHistoryFBO(),this.registerEffect("passthrough",VERT_PASSTHROUGH,FRAG_PASSTHROUGH),this.ready=!0,this.enabled=!0,console.log("[ShaderFX] Pipeline ready ("+t+"x"+i+")"),!0):(console.warn("[ShaderFX] WebGL2 not available"),!1)}_initQuad(){const t=this.gl,i=new Float32Array([-1,-1,0,0,1,-1,1,0,-1,1,0,1,1,1,1,1]);this.quadVAO=t.createVertexArray(),t.bindVertexArray(this.quadVAO),this.quadVBO=t.createBuffer(),t.bindBuffer(t.ARRAY_BUFFER,this.quadVBO),t.bufferData(t.ARRAY_BUFFER,i,t.STATIC_DRAW),t.enableVertexAttribArray(0),t.vertexAttribPointer(0,2,t.FLOAT,!1,16,0),t.enableVertexAttribArray(1),t.vertexAttribPointer(1,2,t.FLOAT,!1,16,8),t.bindVertexArray(null)}_createTexture(){const t=this.gl,i=t.createTexture();return t.bindTexture(t.TEXTURE_2D,i),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),i}_initFramebuffers(){const t=this.gl;for(let i=0;i<2;i++){const e=this._createTexture();t.bindTexture(t.TEXTURE_2D,e),t.texImage2D(t.TEXTURE_2D,0,t.RGBA8,this.width,this.height,0,t.RGBA,t.UNSIGNED_BYTE,null);const o=t.createFramebuffer();t.bindFramebuffer(t.FRAMEBUFFER,o),t.framebufferTexture2D(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,t.TEXTURE_2D,e,0),t.checkFramebufferStatus(t.FRAMEBUFFER)!==t.FRAMEBUFFER_COMPLETE&&console.error("[ShaderFX] FBO "+i+" incomplete"),this.framebuffers[i]=o,this.fbTextures[i]=e}t.bindFramebuffer(t.FRAMEBUFFER,null)}_initHistoryFBO(){const t=this.gl;this._historyFBO&&(t.deleteTexture(this._historyTexture),t.deleteFramebuffer(this._historyFBO));const i=this._createTexture();t.bindTexture(t.TEXTURE_2D,i),t.texImage2D(t.TEXTURE_2D,0,t.RGBA8,this.width,this.height,0,t.RGBA,t.UNSIGNED_BYTE,null);const e=t.createFramebuffer();t.bindFramebuffer(t.FRAMEBUFFER,e),t.framebufferTexture2D(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,t.TEXTURE_2D,i,0),t.checkFramebufferStatus(t.FRAMEBUFFER)!==t.FRAMEBUFFER_COMPLETE&&console.error("[ShaderFX] History FBO incomplete"),t.clearColor(0,0,0,1),t.clear(t.COLOR_BUFFER_BIT),t.bindFramebuffer(t.FRAMEBUFFER,null),this._historyFBO=e,this._historyTexture=i,this._historyValid=!1}_compileShader(t,i){const e=this.gl,o=e.createShader(t);return t===e.FRAGMENT_SHADER&&/floor\(u_time \* /.test(i)&&(i=i.replace(/floor\(u_time \* ([^)]+)\)/g,"floor(u_time * (u_reseedMax > 0.0 ? min($1, u_reseedMax) : $1))"),i=i.replace(/(precision [a-z]+ float;)/,`$1
uniform float u_reseedMax;`)),e.shaderSource(o,i),e.compileShader(o),e.getShaderParameter(o,e.COMPILE_STATUS)?o:(console.error(`[ShaderFX] Compile error:
`+e.getShaderInfoLog(o)),e.deleteShader(o),null)}_linkProgram(t,i){const e=this.gl,o=this._compileShader(e.VERTEX_SHADER,t),r=this._compileShader(e.FRAGMENT_SHADER,i);if(!o||!r)return null;const a=e.createProgram();return e.attachShader(a,o),e.attachShader(a,r),e.bindAttribLocation(a,0,"a_position"),e.bindAttribLocation(a,1,"a_texCoord"),e.linkProgram(a),e.getProgramParameter(a,e.LINK_STATUS)?(e.detachShader(a,o),e.detachShader(a,r),e.deleteShader(o),e.deleteShader(r),a):(console.error(`[ShaderFX] Link error:
`+e.getProgramInfoLog(a)),e.deleteProgram(a),null)}registerEffect(t,i,e){const o=this._linkProgram(i,e);if(!o)return console.error("[ShaderFX] Failed:",t),!1;const r=this.gl,a={},s=r.getProgramParameter(o,r.ACTIVE_UNIFORMS);for(let l=0;l<s;l++){const u=r.getActiveUniform(o,l);a[u.name]={location:r.getUniformLocation(o,u.name),type:u.type,size:u.size}}return this.programs.set(t,{program:o,uniforms:a}),this.effectOpacity.has(t)||this.effectOpacity.set(t,1),console.log("[ShaderFX] Registered:",t,"("+s+" uniforms)"),!0}setUniform(t,i,e){const o=this.programs.get(t);if(!o)return;const r=o.uniforms[i];if(!r)return;const a=this.gl;switch(a.useProgram(o.program),r.type){case a.FLOAT:a.uniform1f(r.location,e);break;case a.FLOAT_VEC2:a.uniform2fv(r.location,e);break;case a.FLOAT_VEC3:a.uniform3fv(r.location,e);break;case a.FLOAT_VEC4:a.uniform4fv(r.location,e);break;case a.INT:case a.SAMPLER_2D:a.uniform1i(r.location,e);break;case a.FLOAT_MAT3:a.uniformMatrix3fv(r.location,!1,e);break;case a.FLOAT_MAT4:a.uniformMatrix4fv(r.location,!1,e);break;default:a.uniform1f(r.location,e)}}setTexture(t,i,e){const o=this.programs.get(t);o&&((o.textures||(o.textures={}))[i]=e)}setEffectChain(t){this.effectChain=t.filter(i=>this.programs.has(i))}setEffectOpacity(t,i){this.effectOpacity.set(t,Math.max(0,Math.min(1,i)))}setEffectBlendMode(t,i){this.effectBlendMode.set(t,i)}_renderPass(t,i,e,o,r=this.width,a=this.height){const s=this.gl;if(s.bindFramebuffer(s.FRAMEBUFFER,e),s.viewport(0,0,r,a),s.useProgram(t.program),s.activeTexture(s.TEXTURE0),s.bindTexture(s.TEXTURE_2D,i),t.uniforms.u_texture&&s.uniform1i(t.uniforms.u_texture.location,0),t.uniforms.u_resolution&&s.uniform2f(t.uniforms.u_resolution.location,this.width,this.height),t.uniforms.u_videoRect&&s.uniform4fv(t.uniforms.u_videoRect.location,this._videoRect),t.uniforms.u_time&&s.uniform1f(t.uniforms.u_time.location,performance.now()/1e3),t.uniforms.u_opacity&&s.uniform1f(t.uniforms.u_opacity.location,o),t.uniforms.u_reseedMax&&s.uniform1f(t.uniforms.u_reseedMax.location,window.HODFlashSafe?HODFlashSafe.reseedMax():0),t.textures){let l=1;for(const u in t.textures)!t.uniforms[u]||!t.textures[u]||(s.activeTexture(s.TEXTURE0+l),s.bindTexture(s.TEXTURE_2D,t.textures[u]),s.uniform1i(t.uniforms[u].location,l++));s.activeTexture(s.TEXTURE0)}s.bindVertexArray(this.quadVAO),s.drawArrays(s.TRIANGLE_STRIP,0,4),s.bindVertexArray(null)}_commitHistory(t,i){const e=this.gl;e.bindFramebuffer(e.READ_FRAMEBUFFER,this.framebuffers[this._pingPongIdx]);for(const o of t?[i]:[i,null])e.bindFramebuffer(e.DRAW_FRAMEBUFFER,o),e.blitFramebuffer(0,0,this.width,this.height,0,0,this.width,this.height,e.COLOR_BUFFER_BIT,e.NEAREST);e.bindFramebuffer(e.FRAMEBUFFER,t),e.activeTexture(e.TEXTURE0)}_renderDatamosh(t,i,e){const o=this.gl,r=this.programs.get("datamosh");if(r){if(!this._historyValid){const a=this.programs.get("passthrough");a&&(o.bindFramebuffer(o.FRAMEBUFFER,this._historyFBO),o.viewport(0,0,this.width,this.height),o.useProgram(a.program),o.activeTexture(o.TEXTURE0),o.bindTexture(o.TEXTURE_2D,t),a.uniforms.u_texture&&o.uniform1i(a.uniforms.u_texture.location,0),o.bindVertexArray(this.quadVAO),o.drawArrays(o.TRIANGLE_STRIP,0,4),o.bindVertexArray(null)),this._historyValid=!0}o.bindFramebuffer(o.FRAMEBUFFER,i||this.framebuffers[this._pingPongIdx]),o.viewport(0,0,this.width,this.height),o.useProgram(r.program),o.activeTexture(o.TEXTURE0),o.bindTexture(o.TEXTURE_2D,t),r.uniforms.u_texture&&o.uniform1i(r.uniforms.u_texture.location,0),o.activeTexture(o.TEXTURE1),o.bindTexture(o.TEXTURE_2D,this._historyTexture),r.uniforms.u_history&&o.uniform1i(r.uniforms.u_history.location,1),r.uniforms.u_resolution&&o.uniform2f(r.uniforms.u_resolution.location,this.width,this.height),r.uniforms.u_time&&o.uniform1f(r.uniforms.u_time.location,performance.now()/1e3),r.uniforms.u_opacity&&o.uniform1f(r.uniforms.u_opacity.location,e),o.bindVertexArray(this.quadVAO),o.drawArrays(o.TRIANGLE_STRIP,0,4),o.bindVertexArray(null),this._commitHistory(i,this._historyFBO)}}_getPersistFBO(t){if(this._persistFBOs.has(t))return this._persistFBOs.get(t);const i=this.gl,e=this._createTexture();i.bindTexture(i.TEXTURE_2D,e),i.texImage2D(i.TEXTURE_2D,0,i.RGBA8,this.width,this.height,0,i.RGBA,i.UNSIGNED_BYTE,null);const o=i.createFramebuffer();i.bindFramebuffer(i.FRAMEBUFFER,o),i.framebufferTexture2D(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0,i.TEXTURE_2D,e,0),i.clearColor(0,0,0,1),i.clear(i.COLOR_BUFFER_BIT),i.bindFramebuffer(i.FRAMEBUFFER,null);const r={fbo:o,texture:e,valid:!1};return this._persistFBOs.set(t,r),r}_renderPersistentFX(t,i,e,o){const r=this.gl,a=this.programs.get(t);if(!a)return;const s=this._getPersistFBO(t);if(!s.valid){const l=this.programs.get("passthrough");l&&(r.bindFramebuffer(r.FRAMEBUFFER,s.fbo),r.viewport(0,0,this.width,this.height),r.useProgram(l.program),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,i),l.uniforms.u_texture&&r.uniform1i(l.uniforms.u_texture.location,0),r.bindVertexArray(this.quadVAO),r.drawArrays(r.TRIANGLE_STRIP,0,4),r.bindVertexArray(null)),s.valid=!0}r.bindFramebuffer(r.FRAMEBUFFER,e||this.framebuffers[this._pingPongIdx]),r.viewport(0,0,this.width,this.height),r.useProgram(a.program),r.activeTexture(r.TEXTURE0),r.bindTexture(r.TEXTURE_2D,i),a.uniforms.u_texture&&r.uniform1i(a.uniforms.u_texture.location,0),r.activeTexture(r.TEXTURE1),r.bindTexture(r.TEXTURE_2D,s.texture),a.uniforms.u_history&&r.uniform1i(a.uniforms.u_history.location,1),a.uniforms.u_resolution&&r.uniform2f(a.uniforms.u_resolution.location,this.width,this.height),a.uniforms.u_time&&r.uniform1f(a.uniforms.u_time.location,performance.now()/1e3),a.uniforms.u_opacity&&r.uniform1f(a.uniforms.u_opacity.location,o),r.bindVertexArray(this.quadVAO),r.drawArrays(r.TRIANGLE_STRIP,0,4),r.bindVertexArray(null),this._commitHistory(e,s.fbo)}_computeVideoRect(){const t=new Float32Array([0,0,1,1]);return typeof videoX>"u"||typeof width>"u"||!(videoW>0)||!(videoH>0)||!(width>0)||!(height>0)?t:new Float32Array([videoX/width,1-(videoY+videoH)/height,videoW/width,videoH/height])}clearMotion(){this.motion?.size&&(this.carried=new Map([...this.motion].map(([t,i])=>[t,Object.fromEntries(MOTION_CARRY.filter(e=>i[e]!==void 0).map(e=>[e,i[e]]))])));for(const t of this.motion?.values()||[])t.dispose();this.motion=new Map}dropPerson(){this.personLayer?.dispose(),this.personLayer=null}clearDelay(){this.clearMotion();for(const t of this.delays||[])t.dispose();this.delays=[],this.clock?.reset(),this.stamp=null,this.clean=!1}beginFrame(t,i,e,o){for(this.delayWarning="",this.clock||(this.clock=new SourceClock),this.delays||(this.delays=[]);this.delays.length>(this.passes||0);)this.delays.pop().dispose();this.passes=0,this.clean=!1;const r=this.stamp,a=e!==this.clock.crop;if((t!==this.clock.video||t.currentSrc!==this.clock.url||t.srcObject!==this.clock.stream)&&(this.clearDelay(),this.dropPerson()),this.stamp=this.clock.read(t,i,e),a||this.stamp==null||this.stamp<r){this.clearMotion();for(const l of this.delays)l.times.length=0}if(!o||this.stamp==null||!this.ready||!this.enabled)return;const s=this.delayRing(0,"source");if(this.clean=!0,!!s.texture&&s.due(this.stamp)){const l=this.gl;l.activeTexture(l.TEXTURE0),l.bindTexture(l.TEXTURE_2D,this.sourceTexture),l.pixelStorei(l.UNPACK_FLIP_Y_WEBGL,!0),l.texImage2D(l.TEXTURE_2D,0,l.RGBA,l.RGBA,l.UNSIGNED_BYTE,p5Canvas),l.pixelStorei(l.UNPACK_FLIP_Y_WEBGL,!1),s.capture(this.stamp,this.sourceTexture,this.width,this.height)}}prepareMotion(t){if(!this.ready||!this.enabled||this.stamp==null)return;this.motion||(this.motion=new Map);let i=!1;for(const e of new Set([...t,...this.motion.keys()])){const o=this.motion.get(e)||Object.assign(new MotionLayer(this,e),this.carried?.get(e));e==="outline"&&o.last==null&&(o.fade=this.inkFade||0);const r=o.last==null?0:Math.min(.1,Math.max(0,this.stamp-o.last));o.last=this.stamp;const a=t.includes(e),s=typeof BODY_EFFECTS<"u"&&BODY_EFFECTS[e],l=e==="outline"||s;l&&(o.held=a?(o.held||0)+r:0);const u=l&&o.held<.36?0:.8;if(o.fade=Math.min(1,Math.max(0,(o.fade||0)+r*(a?u:-1.2))),this.clock.video?.paused&&(o.fade=t.includes(e)?1:0),e==="outline"&&(this.inkFade=o.fade),o.amount=o.fade*o.fade*(3-2*o.fade),!t.includes(e)&&(!o.amount||activeEffects.has(e)||HODPatch.isActive())){e==="outline"&&(this.inkFade=0),o.dispose(),this.motion.delete(e);continue}this.motion.set(e,o);try{if(!this.programs.has(e)||e!=="outline"&&!this.programs.has("_motionMix"))throw Error("Shader unavailable");if(e==="feedback"||s?.person?.()){i=!0;const f=this.personLayer||(this.personLayer=new MotionLayer(this,"person"));f.samplePerson(),o.mask=s&&f.smooth||f.mask,o.present=f.present,o.maskStamp=f.maskStamp}e==="datamosh"&&o.analyse()}catch{this.motionFailure(e)}}this.carried=null,i||this.dropPerson()}motionFailure(t){this.motion.get(t)?.dispose(),this.motion.delete(t),this.delayWarning=FX_UI_CONFIG[t].label+" bypassed. GPU resources unavailable."}delayRing(t,i){let e=this.delays[t];return(!e||e.key!==i)&&(e?.dispose(),e=this.delays[t]=new FrameHistory(this.gl,this.width,this.height),e.key=i),e}delayPass(t,i){const e=this.programs.get("_delay");if(this.stamp==null)return this.programs.get("passthrough");const o=this.passes++;if(!e||o>=2)return this.delayWarning=o>=2?"Only two Delay layers fit. Extra Delay bypassed.":"Delay bypassed. Shader unavailable.",this.programs.get("passthrough");const r=this.clean&&o===0,a=this.delayRing(o,r?"source":i);if(!a.texture)return this.delayWarning="Delay bypassed. Insufficient GPU memory.",this.programs.get("passthrough");a.reduced&&(this.delayWarning="Delay is using lower resolution to fit GPU memory."),r||a.capture(this.stamp,t,this.width,this.height),a.bind(e,this.stamp);const s=Math.min(.1,Math.max(0,this.stamp-a.lastTime)),l=timewarpDepth/100,u=timewarpMap==="delta"?.6:2;return a.depth=a.lastTime==null||this.stamp<a.lastTime?l:Math.max(a.depth-s*u,Math.min(a.depth+s*u,l)),a.lastTime=this.stamp,this.setUniform("_delay","u_depth",a.depth),this.setUniform("_delay","u_history",timewarpHistory),this.setUniform("_delay","u_split",timewarpSplit/100),this.setUniform("_delay","u_direction",timewarpDir==="vertical"?1:0),this.setUniform("_delay","u_map",["straight","wave","radial","delta"].indexOf(timewarpMap)),this.setUniform("_delay","u_clock",this.stamp*.2),e}process(t,i="stack"){if(!this.ready||!this.enabled)return;const e=this.gl,o=this.effectChain.filter(a=>this.activeEffects.has(a));if(o.length===0)return;(t.width!==this.width||t.height!==this.height)&&this.resize(t.width,t.height),this._videoRect=this._computeVideoRect(),e.activeTexture(e.TEXTURE0),e.pixelStorei(e.UNPACK_FLIP_Y_WEBGL,!0),e.bindTexture(e.TEXTURE_2D,this.sourceTexture),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,e.RGBA,e.UNSIGNED_BYTE,t),e.pixelStorei(e.UNPACK_FLIP_Y_WEBGL,!1),this._pingPongIdx=0;let r=this.sourceTexture;for(let a=0;a<o.length;a++){const s=o[a],l=s==="timewarp"&&timewarpMode==="delay",u=this.motion?.get(s),f=s==="datamosh"&&datamoshStyle==="live";let d=l?this.delayPass(r,i+":"+o.slice(0,a).join(",")):this.programs.get(s),_=1;const x=s==="feedback"&&feedbackStyle==="subject";if(typeof BODY_EFFECTS<"u"&&BODY_EFFECTS[s]){if(!u)continue;try{d=renderBodyStudy(u,r,i+":"+o.slice(0,a).join(",")),_=u.amount}catch{this.motionFailure(s);continue}}if(s==="outline"&&(_=u?.amount??(this.inkFade||0),u?.advance(outlineWeight/100,.35),this.setUniform("outline","u_radius",1+4*(u?.value??outlineWeight/100)),this.setUniform("outline","u_ink",_hexToGL(outlineInk)),this.setUniform("outline","u_paper",_hexToGL(outlinePaper))),(f||x)&&(d=this.programs.get("passthrough"),_=0,u))try{const c=i+":"+o.slice(0,a).join(",");u.route!==c&&(u.route=c,u.time=null,u.recovery=null,u.painted=!1,f&&u.history&&this._renderPass(this.programs.get("passthrough"),r,u.history[0].fbo,1)),d=x?u.trail(r):u.carry(r),_=u.amount}catch{this.motionFailure(s)}if(!d)continue;const m=a===o.length-1,g=l&&(timewarpHistory===0||d===this.programs.get("passthrough"))?0:this.effectBlendMode.get(s)||0,h=_*(this.effectOpacity.get(s)??1);if(s==="datamosh"&&!f){const c=m?null:this.framebuffers[this._pingPongIdx];this._renderDatamosh(r,c,h),m||(r=this.fbTextures[this._pingPongIdx],this._pingPongIdx=1-this._pingPongIdx);continue}if(s==="feedback"&&!x||s==="timewarp"&&!l||s==="freeze"){const c=m?null:this.framebuffers[this._pingPongIdx];this._renderPersistentFX(s,r,c,h),m||(r=this.fbTextures[this._pingPongIdx],this._pingPongIdx=1-this._pingPongIdx);continue}if(g===0){const c=m?null:this.framebuffers[this._pingPongIdx];this._renderPass(d,r,c,h),m||(r=this.fbTextures[this._pingPongIdx],this._pingPongIdx=1-this._pingPongIdx)}else{const c=r;this._renderPass(d,r,this.framebuffers[this._pingPongIdx],1);const y=this.fbTextures[this._pingPongIdx],p=1-this._pingPongIdx,v=this._blendProgram;if(!v){m||(r=this.fbTextures[this._pingPongIdx],this._pingPongIdx=1-this._pingPongIdx);continue}const b=!m&&c===this.fbTextures[p]?this._getPersistFBO("blendScratch"):null,C=m?null:b?.fbo||this.framebuffers[p];e.bindFramebuffer(e.FRAMEBUFFER,C),e.viewport(0,0,this.width,this.height),e.useProgram(v.program),e.activeTexture(e.TEXTURE0),e.bindTexture(e.TEXTURE_2D,y),e.uniform1i(v.uniforms.u_texture.location,0),e.activeTexture(e.TEXTURE1),e.bindTexture(e.TEXTURE_2D,c),e.uniform1i(v.uniforms.u_original.location,1),e.uniform1f(v.uniforms.u_blendMode.location,g),e.uniform1f(v.uniforms.u_opacity.location,h),e.bindVertexArray(this.quadVAO),e.drawArrays(e.TRIANGLE_STRIP,0,4),e.bindVertexArray(null),m||(r=b?.texture||this.fbTextures[p],this._pingPongIdx=1-p)}}typeof drawingContext<"u"&&drawingContext&&drawingContext.drawImage(this.glCanvas,0,0)}resize(t,i){if(t===this.width&&i===this.height)return;this.clearDelay(),this.width=t,this.height=i,this.glCanvas.width=t,this.glCanvas.height=i;const e=this.gl;for(let o=0;o<2;o++){e.bindTexture(e.TEXTURE_2D,this.fbTextures[o]),e.texImage2D(e.TEXTURE_2D,0,e.RGBA8,t,i,0,e.RGBA,e.UNSIGNED_BYTE,null),e.bindFramebuffer(e.FRAMEBUFFER,this.framebuffers[o]),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,this.fbTextures[o],0);let r=e.checkFramebufferStatus(e.FRAMEBUFFER);r!==e.FRAMEBUFFER_COMPLETE&&console.warn("[ShaderFX] Framebuffer "+o+" incomplete after resize:",r)}e.bindFramebuffer(e.FRAMEBUFFER,null),this._historyTexture&&(e.bindTexture(e.TEXTURE_2D,this._historyTexture),e.texImage2D(e.TEXTURE_2D,0,e.RGBA8,t,i,0,e.RGBA,e.UNSIGNED_BYTE,null),e.bindFramebuffer(e.FRAMEBUFFER,this._historyFBO),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,this._historyTexture,0),e.clearColor(0,0,0,1),e.clear(e.COLOR_BUFFER_BIT),e.bindFramebuffer(e.FRAMEBUFFER,null),this._historyValid=!1);for(const[o,r]of this._persistFBOs)e.bindTexture(e.TEXTURE_2D,r.texture),e.texImage2D(e.TEXTURE_2D,0,e.RGBA8,t,i,0,e.RGBA,e.UNSIGNED_BYTE,null),e.bindFramebuffer(e.FRAMEBUFFER,r.fbo),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,r.texture,0),e.clearColor(0,0,0,1),e.clear(e.COLOR_BUFFER_BIT),e.bindFramebuffer(e.FRAMEBUFFER,null),r.valid=!1;console.log("[ShaderFX] Resized to",t,"x",i)}enableEffect(t){this.activeEffects.add(t)}disableEffect(t){this.activeEffects.delete(t)}toggleEffect(t){this.activeEffects.has(t)?this.activeEffects.delete(t):this.activeEffects.add(t)}isEffectActive(t){return this.activeEffects.has(t)}destroy(){if(!this.gl)return;const t=this.gl;this.clearDelay(),this.dropPerson(),_asciiAtlas&&_asciiAtlas.gl===t&&(t.deleteTexture(_asciiAtlas.texture),_asciiAtlas=null),this.programs.forEach(({program:i})=>t.deleteProgram(i)),this.programs.clear(),t.deleteTexture(this.sourceTexture);for(let i=0;i<2;i++)t.deleteTexture(this.fbTextures[i]),t.deleteFramebuffer(this.framebuffers[i]);this._historyFBO&&(t.deleteTexture(this._historyTexture),t.deleteFramebuffer(this._historyFBO));for(const[,i]of this._persistFBOs)t.deleteTexture(i.texture),t.deleteFramebuffer(i.fbo);this._persistFBOs.clear(),t.deleteBuffer(this.quadVBO),t.deleteVertexArray(this.quadVAO),this.glCanvas.remove(),this.gl=null,this.ready=!1,this.enabled=!1,console.log("[ShaderFX] Pipeline destroyed")}}const SHADER_CHAIN_ORDER=["sepia","tint","palette","bricon","exposure","colortemp","levels","duotone","threshold","gradmap","thermal","rgbgain","colorbal","chroma","rgbshift","blursharp","emboss","jitter","mblur","wave","swirl","ripple","curve","reedglass","polar2rect","rect2polar","radblur","zoomblur","circblur","elgrid","bloom","pixel","dither","pxsortgpu","glitch","noise","grain","crt","ntsc","kaleid","flowfield","datamosh","feedback","timewarp","freeze","outline","cityblocks","bluecarbon","thermalwave","gestures","depthecho","y2kblue","xerox","grunge","halftone","ascii","dots","led","printstamp","scanlines","vignette"],SHADER_EFFECT_REGISTRY={},_pd=()=>typeof pixelDensity=="function"?pixelDensity():1;function _hexToGL(n){return n=n||"#000000",[parseInt(n.slice(1,3),16)/255,parseInt(n.slice(3,5),16)/255,parseInt(n.slice(5,7),16)/255]}let _asciiAtlas=null;function _asciiGlyphAtlas(){const n=shaderFX.gl;if(!n||typeof asciiRamp!="function")return null;const t=asciiRamp(ASCII_CHARSETS[asciiCharSet]||ASCII_CHARSETS.classic),i=!!(document.fonts&&document.fonts.check('16px "Commit Mono"')),e=t+"|"+i;if(_asciiAtlas&&_asciiAtlas.key===e&&_asciiAtlas.gl===n)return _asciiAtlas;const o=Array.from(t+ASCII_EDGE_CHARS),r=32,a=48,s=document.createElement("canvas");s.width=r*o.length,s.height=a;const l=s.getContext("2d");l.fillStyle="#000",l.fillRect(0,0,s.width,a),l.fillStyle="#fff",l.font="bold "+ASCII_GLYPH_PX+"px "+ASCII_FONT,l.textAlign="center",l.textBaseline="middle",o.forEach((f,d)=>l.fillText(f,d*r+r/2,a/2+2));const u=_asciiAtlas&&_asciiAtlas.gl===n&&_asciiAtlas.texture||n.createTexture();return n.activeTexture(n.TEXTURE0),n.bindTexture(n.TEXTURE_2D,u),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),n.texImage2D(n.TEXTURE_2D,0,n.RGBA,n.RGBA,n.UNSIGNED_BYTE,s),n.generateMipmap(n.TEXTURE_2D),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MIN_FILTER,n.LINEAR_MIPMAP_LINEAR),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MAG_FILTER,n.LINEAR),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_S,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_T,n.CLAMP_TO_EDGE),_asciiAtlas={key:e,gl:n,texture:u,ramp:Array.from(t).length,slots:o.length},_asciiAtlas}function registerCoreShaderEffects(){const n={green:[0,1,0],amber:[1,.749,0],cyan:[0,1,1],blue:[0,.392,1]},t=[{name:"bloom",frag:FRAG_BLOOM,sync:()=>{shaderFX.setUniform("bloom","u_intensity",bloomIntensity/100),shaderFX.setUniform("bloom","u_threshold",bloomThreshold/100),shaderFX.setUniform("bloom","u_radius",bloomRadius/100),shaderFX.setUniform("bloom","u_spread",bloomSpread/100),shaderFX.setUniform("bloom","u_exposure",bloomExposure/100),shaderFX.setUniform("bloom","u_blend",bloomBlendMode==="screen"?1:bloomBlendMode==="softlight"?2:0),shaderFX.setUniform("bloom","u_anamorphic",bloomAnamorphic?1:0)}},{name:"blursharp",frag:FRAG_BLUR_SHARP,sync:()=>{shaderFX.setUniform("blursharp","u_amount",blursharpAmount)}},{name:"crt",frag:FRAG_CRT,sync:()=>{shaderFX.setUniform("crt","u_chroma",crtChroma),shaderFX.setUniform("crt","u_static",crtStatic/100),shaderFX.setUniform("crt","u_scanWeight",crtScanWeight),shaderFX.setUniform("crt","u_curvature",crtCurvature/100),shaderFX.setUniform("crt","u_density",typeof pixelDensity=="function"?pixelDensity():1)}},{name:"vignette",frag:FRAG_VIGNETTE,sync:()=>{shaderFX.setUniform("vignette","u_intensity",vigIntensity/100),shaderFX.setUniform("vignette","u_radius",vigRadius/100),shaderFX.setUniform("vignette","u_color",_hexToGL(vigColor))}},{name:"duotone",frag:FRAG_DUOTONE,sync:()=>{shaderFX.setUniform("duotone","u_shadow",_hexToGL(duoShadow)),shaderFX.setUniform("duotone","u_highlight",_hexToGL(duoHighlight)),shaderFX.setUniform("duotone","u_intensity",duoIntensity/100)}},{name:"chroma",frag:FRAG_CHROMATIC,sync:()=>{shaderFX.setUniform("chroma","u_offset",chromaOffset),shaderFX.setUniform("chroma","u_radial",chromaMode==="radial"?1:0)}},{name:"noise",frag:FRAG_NOISE,sync:()=>{shaderFX.setUniform("noise","u_intensity",noiseIntensity/100),shaderFX.setUniform("noise","u_scale",noiseScale),shaderFX.setUniform("noise","u_mono",noiseColorMode==="mono"?1:0)}},{name:"scanlines",frag:FRAG_SCANLINES,sync:()=>{shaderFX.setUniform("scanlines","u_intensity",scanIntensity/100),shaderFX.setUniform("scanlines","u_count",scanCount),shaderFX.setUniform("scanlines","u_vertical",scanVertical?1:0)}},{name:"levels",frag:FRAG_LEVELS,sync:()=>{shaderFX.setUniform("levels","u_inBlack",levelsInBlack/255),shaderFX.setUniform("levels","u_inWhite",levelsInWhite/255),shaderFX.setUniform("levels","u_gamma",levelsGamma),shaderFX.setUniform("levels","u_outBlack",levelsOutBlack/255),shaderFX.setUniform("levels","u_outWhite",levelsOutWhite/255)}},{name:"halftone",frag:FRAG_HALFTONE,sync:()=>{shaderFX.setUniform("halftone","u_spacing",halfSpacing),shaderFX.setUniform("halftone","u_angle",halfAngle*Math.PI/180),shaderFX.setUniform("halftone","u_contrast",halfContrast/50);let e=_hexToGL(halfInverted?halfPaperColor:halfInkColor),o=_hexToGL(halfInverted?halfInkColor:halfPaperColor);shaderFX.setUniform("halftone","u_ink",e),shaderFX.setUniform("halftone","u_paper",o),shaderFX.setUniform("halftone","u_colorMode",halfColorMode==="color"?1:0)}},{name:"sepia",frag:FRAG_SEPIA,sync:()=>{shaderFX.setUniform("sepia","u_intensity",sepiaIntensity/100),shaderFX.setUniform("sepia","u_warmth",sepiaWarmth)}},{name:"tint",frag:FRAG_TINT,sync:()=>{shaderFX.setUniform("tint","u_intensity",tintIntensity/100);let e=tintPreset==="custom"?_hexToGL(tintCustomColor):n[tintPreset]||n.green;shaderFX.setUniform("tint","u_tintColor",e)}},{name:"bricon",frag:FRAG_BRICON,sync:()=>{shaderFX.setUniform("bricon","u_brightness",briValue/100),shaderFX.setUniform("bricon","u_contrast",conValue/100),shaderFX.setUniform("bricon","u_saturation",satValue/100)}},{name:"threshold",frag:FRAG_THRESHOLD,sync:()=>{shaderFX.setUniform("threshold","u_level",thresholdLevel/255),shaderFX.setUniform("threshold","u_invert",thresholdInvert?1:0)}},{name:"exposure",frag:FRAG_EXPOSURE,sync:()=>{shaderFX.setUniform("exposure","u_ev",exposureEV/10)}},{name:"colortemp",frag:FRAG_COLORTEMP,sync:()=>{shaderFX.setUniform("colortemp","u_temp",colortempValue/100)}},{name:"grain",frag:FRAG_GRAIN,sync:()=>{shaderFX.setUniform("grain","u_intensity",grainIntensity/100);let e=Math.max(1,Math.round((grainSize-5)/35*7+1));shaderFX.setUniform("grain","u_size",e),shaderFX.setUniform("grain","u_mono",grainColorMode==="mono"?1:0);const o=typeof fxAudioSync<"u"&&fxAudioSync&&fxAudioSync.grain&&fxAudioSync.grain.enabled;shaderFX.setUniform("grain","u_animate",o?1:0)}},{name:"glitch",frag:FRAG_GLITCH,sync:()=>{shaderFX.setUniform("glitch","u_intensity",glitchIntensity/100),shaderFX.setUniform("glitch","u_freq",glitchFreq/100),shaderFX.setUniform("glitch","u_speed",Math.max(1,glitchSpeed/10)),shaderFX.setUniform("glitch","u_channelShift",glitchChannelShift*.3),shaderFX.setUniform("glitch","u_blockSize",Math.max(4,glitchBlockSize*.5));let e={shift:0,tear:1,corrupt:2,vhs:3,slice:4,drift:5,static:6}[glitchMode]||0;shaderFX.setUniform("glitch","u_mode",e)}},{name:"emboss",frag:FRAG_EMBOSS,sync:()=>{shaderFX.setUniform("emboss","u_angle",embossAngle*Math.PI/180),shaderFX.setUniform("emboss","u_strength",embossStrength/100),shaderFX.setUniform("emboss","u_colorMode",embossColor?1:0)}},{name:"ascii",frag:FRAG_ASCII,sync:()=>{const e=_asciiGlyphAtlas();e&&(shaderFX.setTexture("ascii","u_glyphs",e.texture),shaderFX.setUniform("ascii","u_rampCount",e.ramp),shaderFX.setUniform("ascii","u_atlasCount",e.slots),shaderFX.setUniform("ascii","u_cell",Math.max(2,asciiCellSize*(typeof pixelDensity=="function"?pixelDensity():1))),shaderFX.setUniform("ascii","u_contrast",asciiContrast/100),shaderFX.setUniform("ascii","u_invert",asciiInvert?1:0),shaderFX.setUniform("ascii","u_edgeLimit",asciiEdges>0?asciiEdgeLimit(asciiEdges):1e3),shaderFX.setUniform("ascii","u_colorMode",{mono:0,color:1,green:2,amber:3,cyan:4}[asciiColorMode]??0))}},...[["mblur",0,()=>[mblurIntensity/100*15*_pd(),mblurAngle*Math.PI/180,0,0]],["radblur",1,()=>[radblurIntensity/100*20*_pd(),0,0,0]],["zoomblur",2,()=>[zoomblurIntensity/100,0,0,0]],["circblur",3,()=>[circblurIntensity/100,0,0,0]],["polar2rect",4,()=>[polar2rectRotation*Math.PI/180,0,0,0]],["rect2polar",5,()=>[rect2polarRotation*Math.PI/180,0,0,0]],["reedglass",6,()=>[Math.max(2,reedWidth)*_pd(),reedDistortion*_pd(),reedChromatic?1:0,0]],["elgrid",7,()=>[Math.max(4,elgridSize),elgridWarp*.3*_pd(),elgridSpeed,elgridAnimated?1:0]]].map(([e,o,r])=>({name:e,frag:FRAG_REMAP,sync:()=>{const[a,s,l,u]=r();shaderFX.setUniform(e,"u_mode",o),shaderFX.setUniform(e,"u_a",a),shaderFX.setUniform(e,"u_b",s),shaderFX.setUniform(e,"u_c",l),shaderFX.setUniform(e,"u_d",u)}})),...[["xerox",0,()=>[xeroxContrast/100,xeroxNoise/100,xeroxDarkness/100]],["grunge",1,()=>[Math.max(2,grungePosterize),grungeGrain/100,0]],["y2kblue",2,()=>[y2kBlueShift/100,y2kGlow/100,y2kGrain/100]]].map(([e,o,r])=>({name:e,frag:FRAG_TONE,sync:()=>{const[a,s,l]=r();shaderFX.setUniform(e,"u_mode",o),shaderFX.setUniform(e,"u_a",a),shaderFX.setUniform(e,"u_b",s),shaderFX.setUniform(e,"u_c",l);const u=typeof hexToRGBArray=="function"?hexToRGBArray(grungeTint):[204,102,119];shaderFX.setUniform(e,"u_tint",u)}})),{name:"jitter",frag:FRAG_JITTER,sync:()=>{shaderFX.setUniform("jitter","u_off",Math.round(jitterIntensity/100*15)*_pd()),shaderFX.setUniform("jitter","u_block",Math.max(1,jitterBlockSize)*_pd()),shaderFX.setUniform("jitter","u_mode",jitterMode==="perlin"?2:jitterMode==="shake"?1:0)}},{name:"palette",frag:FRAG_PALETTE,sync:()=>{const e=PALETTES[palettePreset]||PALETTES.noir,o=new Float32Array(54);e.slice(0,18).forEach((r,a)=>o.set(r,a*3)),shaderFX.setUniform("palette","u_pal[0]",o),shaderFX.setUniform("palette","u_palCount",Math.min(18,e.length)),shaderFX.setUniform("palette","u_intensity",paletteIntensity/100)}},{name:"led",frag:FRAG_LED,sync:()=>{const e=Math.max(3,ledCellSize);shaderFX.setUniform("led","u_cell",e),shaderFX.setUniform("led","u_gap",Math.max(1,ledGap)),shaderFX.setUniform("led","u_blur",e*(ledGlow/100)*.5),shaderFX.setUniform("led","u_bright",ledBrightness/100),shaderFX.setUniform("led","u_circle",ledShape==="circle"?1:0),shaderFX.setUniform("led","u_d",_pd())}},{name:"printstamp",frag:FRAG_PRINTSTAMP,sync:()=>{shaderFX.setUniform("printstamp","u_size",Math.max(1,printstampDotSize)),shaderFX.setUniform("printstamp","u_contrast",printstampContrast/50),shaderFX.setUniform("printstamp","u_grain",printstampGrain/100),shaderFX.setUniform("printstamp","u_d",_pd())}},{name:"dots",frag:FRAG_DOTS,sync:()=>{const e=typeof pixelDensity=="function"?pixelDensity():1;shaderFX.setUniform("dots","u_scale",Math.max(2,dotsScale)*e),shaderFX.setUniform("dots","u_angle",dotsAngle*Math.PI/180),shaderFX.setUniform("dots","u_veil",dotsOpacity/100)}},{name:"pixel",frag:FRAG_PIXELATE,sync:()=>{shaderFX.setUniform("pixel","u_size",Math.max(2,pixelSize))}},{name:"gradmap",frag:FRAG_GRADMAP,sync:()=>{shaderFX.setUniform("gradmap","u_color1",_hexToGL(gradColor1)),shaderFX.setUniform("gradmap","u_color2",_hexToGL(gradColor2)),shaderFX.setUniform("gradmap","u_color3",_hexToGL(gradColor3)),shaderFX.setUniform("gradmap","u_midpoint",gradMidpoint/100),shaderFX.setUniform("gradmap","u_intensity",gradIntensity/100)}},{name:"thermal",frag:FRAG_THERMAL,sync:()=>{shaderFX.setUniform("thermal","u_intensity",thermalIntensity/100);let e={default:0,iron:1,rainbow:2,arctic:3,night:4}[thermalPalette]||0;shaderFX.setUniform("thermal","u_palette",e)}},{name:"rgbshift",frag:FRAG_RGBSHIFT,sync:()=>{shaderFX.setUniform("rgbshift","u_rOffset",[rgbShiftRX,rgbShiftRY]),shaderFX.setUniform("rgbshift","u_bOffset",[rgbShiftBX,rgbShiftBY]),shaderFX.setUniform("rgbshift","u_intensity",rgbShiftIntensity/100)}},{name:"wave",frag:FRAG_WAVE,sync:()=>{shaderFX.setUniform("wave","u_amplitude",waveAmp),shaderFX.setUniform("wave","u_frequency",waveFreq),shaderFX.setUniform("wave","u_speed",waveSpeed);let e={horizontal:0,vertical:1,circular:2}[waveMode]||0;shaderFX.setUniform("wave","u_mode",e)}},{name:"dither",frag:FRAG_DITHER,sync:()=>{const e=ditherPaletteColors(),o=new Float32Array(54);e.forEach((r,a)=>o.set(r,a*3)),shaderFX.setUniform("dither","u_pal[0]",o),shaderFX.setUniform("dither","u_palCount",e.length),shaderFX.setUniform("dither","u_matrix",ditherAlgorithm==="bayer2"?2:ditherAlgorithm==="bayer8"?8:4),shaderFX.setUniform("dither","u_strength",ditherStrength/100),shaderFX.setUniform("dither","u_pixelation",Math.max(1,Math.round(ditherPixelation)))}},{name:"swirl",frag:FRAG_SWIRL,sync:()=>{shaderFX.setUniform("swirl","u_angle",swirlAngle*Math.PI/180),shaderFX.setUniform("swirl","u_radius",swirlRadius/100)}},{name:"ripple",frag:FRAG_RIPPLE,sync:()=>{shaderFX.setUniform("ripple","u_amplitude",rippleAmp),shaderFX.setUniform("ripple","u_frequency",rippleFreq),shaderFX.setUniform("ripple","u_speed",rippleSpeed),shaderFX.setUniform("ripple","u_damping",rippleDamping/100)}},{name:"ntsc",frag:FRAG_NTSC,sync:()=>{shaderFX.setUniform("ntsc","u_chromaBleed",ntscChromaBleed/100),shaderFX.setUniform("ntsc","u_instability",ntscInstability/100),shaderFX.setUniform("ntsc","u_noise",ntscNoise/100),shaderFX.setUniform("ntsc","u_rolling",ntscRolling?1:0)}},{name:"colorbal",frag:FRAG_COLORBAL,sync:()=>{shaderFX.setUniform("colorbal","u_shadow",[colorbalShadowR*.5/255,colorbalShadowG*.5/255,colorbalShadowB*.5/255]),shaderFX.setUniform("colorbal","u_mid",[colorbalMidR*.5/255,colorbalMidG*.5/255,colorbalMidB*.5/255]),shaderFX.setUniform("colorbal","u_hi",[colorbalHiR*.5/255,colorbalHiG*.5/255,colorbalHiB*.5/255])}},{name:"rgbgain",frag:FRAG_RGBGAIN,sync:()=>{shaderFX.setUniform("rgbgain","u_rGain",rgbGainR/100),shaderFX.setUniform("rgbgain","u_gGain",rgbGainG/100),shaderFX.setUniform("rgbgain","u_bGain",rgbGainB/100),shaderFX.setUniform("rgbgain","u_gamma",rgbGainGamma)}},{name:"curve",frag:FRAG_CURVE,sync:()=>{let e={barrel:0,pinch:1,fisheye:2,squeeze:3,mustache:4}[curveDirection]||0;shaderFX.setUniform("curve","u_intensity",curveIntensity/100),shaderFX.setUniform("curve","u_mode",e),shaderFX.setUniform("curve","u_fringe",curveFringe/100)}},{name:"datamosh",frag:FRAG_DATAMOSH,sync:()=>{shaderFX.setUniform("datamosh","u_decay",datamoshDecay/100),shaderFX.setUniform("datamosh","u_threshold",datamoshThreshold/100),shaderFX.setUniform("datamosh","u_intensity",datamoshIntensity/100);let e={melt:0,shatter:1}[datamoshMode]||0;shaderFX.setUniform("datamosh","u_mode",e)}},{name:"pxsortgpu",frag:FRAG_PXSORT_GPU,sync:()=>{shaderFX.setUniform("pxsortgpu","u_lo",pxsortgpuLo/255),shaderFX.setUniform("pxsortgpu","u_hi",pxsortgpuHi/255),shaderFX.setUniform("pxsortgpu","u_direction",pxsortgpuDir==="vertical"?1:0)}},{name:"kaleid",frag:FRAG_KALEID,sync:()=>{shaderFX.setUniform("kaleid","u_segments",kaleidSegments),shaderFX.setUniform("kaleid","u_rotation",kaleidRotation*Math.PI/180)}},...Object.entries(BODY_EFFECTS).map(([e,o])=>({name:e,frag:o.frag,sync:()=>{}})),{name:"outline",frag:FRAG_OUTLINE,sync:()=>{}},{name:"feedback",frag:FRAG_FEEDBACK,sync:()=>{shaderFX.setUniform("feedback","u_decay",feedbackDecay/100),shaderFX.setUniform("feedback","u_zoom",feedbackZoom*.01),shaderFX.setUniform("feedback","u_rotation",feedbackRotation*Math.PI/180*.15),shaderFX.setUniform("feedback","u_hueShift",(window.HODFlashSafe?HODFlashSafe.hueStep(feedbackHueShift):feedbackHueShift)/360)}},{name:"timewarp",frag:FRAG_TIMEWARP,sync:()=>{shaderFX.setUniform("timewarp","u_speed",timewarpSpeed/100),shaderFX.setUniform("timewarp","u_direction",timewarpDir==="vertical"?1:0)}},{name:"flowfield",frag:FRAG_FLOWFIELD,sync:()=>{shaderFX.setUniform("flowfield","u_scale",flowfieldScale),shaderFX.setUniform("flowfield","u_strength",flowfieldStrength),shaderFX.setUniform("flowfield","u_speed",flowfieldSpeed)}},{name:"freeze",frag:FRAG_FREEZE,sync:()=>{_freezeCounter++;let e=_freezeCounter%Math.max(1,freezeRate)!==0?1:0;shaderFX.setUniform("freeze","u_hold",e)}}];let i=0;for(const e of t)shaderFX.registerEffect(e.name,VERT_PASSTHROUGH,e.frag)&&(SHADER_EFFECT_REGISTRY[e.name]={sync:e.sync},i++);registerBodyPasses(shaderFX),registerStudyPasses(shaderFX),registerStreamPasses(shaderFX),registerParticlePass(shaderFX);for(const[e,o]of Object.entries(MOTION_PROGRAMS))shaderFX.registerEffect(e,VERT_PASSTHROUGH,o);return shaderFX.registerEffect("_delay",VERT_PASSTHROUGH,FRAG_DELAY),shaderFX.registerEffect("_blend",VERT_PASSTHROUGH,FRAG_BLEND)&&(shaderFX._blendProgram=shaderFX.programs.get("_blend")),console.log("[ShaderFX] Registered "+i+"/"+t.length+" core effects + blend pass"),i}const GPU_MISSING={dither:()=>ditherAlgorithm==="floyd",halftone:()=>halfSpread!==0||halfShape!=="circle",pixel:()=>pixelMode!=="square",crt:()=>crtPhosphor!=="none",glitch:()=>glitchSeed!==0,noise:()=>noiseAlgo!=="random",particlesphere:()=>sphereShape!=="morph"};function gpuSkips(n){const t=GPU_MISSING[n];if(!t)return!1;try{return!!t()}catch{return!1}}function syncShaderFromCPU(){if(shaderFX.activeEffects.clear(),!(typeof activeEffects>"u"||!masterFxEnabled))for(const n of activeEffects)typeof hiddenEffects<"u"&&hiddenEffects.has(n)||SHADER_EFFECT_REGISTRY[n]&&!gpuSkips(n)&&(shaderFX.enableEffect(n),SHADER_EFFECT_REGISTRY[n].sync())}function hasShaderVersion(n){return shaderFX.ready&&shaderFX.enabled&&!!SHADER_EFFECT_REGISTRY[n]&&!gpuSkips(n)}const shaderFX=new ShaderFXPipeline;window.shaderFX=shaderFX;function delayNotice(n){const t=document.getElementById("delay-status");t&&t.textContent!==n&&(t.textContent=n,t.hidden=!n)}function resetShaderHistory(){delayNotice(""),_caBuffer=null,_flowBuffer=null,shaderFX.clearDelay(),shaderFX._historyValid=!1;for(const n of shaderFX._persistFBOs.values())n.valid=!1;_freezeCounter=0}function initShaderFX(){if(typeof p5Canvas>"u"||!p5Canvas)return console.warn("[ShaderFX] p5Canvas not available — deferring init"),!1;const n=shaderFX.init(p5Canvas.width,p5Canvas.height);return n&&(registerCoreShaderEffects(),shaderFX.setEffectChain(SHADER_CHAIN_ORDER),console.log("[ShaderFX] Phase 2.5 ready — 31 GPU effects + blend modes")),n}function processShaderFX(){if(!globalThis.HODLooks?.active&&!(typeof HODPatch<"u"&&HODPatch.isActive())&&(!shaderFX.ready&&!shaderFX.glCanvas&&typeof p5Canvas<"u"&&p5Canvas&&initShaderFX(),!(!shaderFX.ready||!shaderFX.enabled))){if(syncShaderFromCPU(),masterFxEnabled)for(const n of shaderFX.motion?.keys()||[])!activeEffects.has(n)&&!timelineSegments.some(t=>t.effect===n)&&shaderFX.enableEffect(n);shaderFX.activeEffects.size!==0&&(typeof drawingContext<"u"&&typeof videoX<"u"&&videoW>0?(drawingContext.save(),drawingContext.beginPath(),drawingContext.rect(videoX,videoY,videoW,videoH),drawingContext.clip(),shaderFX.process(p5Canvas),drawingContext.restore()):shaderFX.process(p5Canvas))}}
