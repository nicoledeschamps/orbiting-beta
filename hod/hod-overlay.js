let overlayEnabled=!1,overlayOpacity=.5,overlayBlendMode="normal",overlayVideo=null,overlayImage=null,overlayType="none",overlayLoop=!0,overlayMuted=!0,overlayFit="cover",_overlayFileURL=null,_overlayLoadGen=0;const OVERLAY_BLEND_MODES=[{name:"Normal",value:"source-over"},{name:"Multiply",value:"multiply"},{name:"Screen",value:"screen"},{name:"Overlay",value:"overlay"},{name:"Soft Light",value:"soft-light"},{name:"Hard Light",value:"hard-light"},{name:"Difference",value:"difference"},{name:"Exclusion",value:"exclusion"},{name:"Darken",value:"darken"},{name:"Lighten",value:"lighten"},{name:"Color Dodge",value:"color-dodge"},{name:"Color Burn",value:"color-burn"}];function loadOverlayFile(t){if(!t)return;disposeOverlay();const a=t.name?t.name.split(".").pop().toLowerCase():"",l=t.type.startsWith("video/")||["mp4","mov","webm","m4v","avi","mkv","qt"].includes(a),i=t.type.startsWith("image/")||["png","jpg","jpeg","gif","webp","bmp","svg"].includes(a);if(!l&&!i){console.warn("[Overlay] Unsupported file type:",t.type,a),_showOverlayError("Unsupported file type: "+(a||t.type||"unknown"));return}_overlayFileURL=URL.createObjectURL(t);const r=++_overlayLoadGen,o=_overlayFileURL;if(l){overlayType="video";const e=document.createElement("video");overlayVideo=e,e.src=o,e.loop=overlayLoop,e.muted=overlayMuted,e.playsInline=!0,e.crossOrigin="anonymous",e.addEventListener("loadeddata",()=>{r===_overlayLoadGen&&(overlayEnabled=!0,e.play().catch(()=>{}),_updateOverlayUI(),console.log("[Overlay] Video loaded:",e.videoWidth+"x"+e.videoHeight))}),e.addEventListener("error",n=>{if(r!==_overlayLoadGen){e.pause(),e.removeAttribute("src"),URL.revokeObjectURL(o);return}console.error("[Overlay] Video load error:",n),_showOverlayError("Failed to load video overlay"),disposeOverlay()}),e.load()}else{overlayType="image";const e=new Image;overlayImage=e,e.crossOrigin="anonymous",e.onload=()=>{r===_overlayLoadGen&&(overlayEnabled=!0,_updateOverlayUI(),console.log("[Overlay] Image loaded:",e.width+"x"+e.height))},e.onerror=()=>{if(r!==_overlayLoadGen){URL.revokeObjectURL(o);return}console.error("[Overlay] Image load error"),_showOverlayError("Failed to load image overlay"),disposeOverlay()},e.src=o}}function disposeOverlay(){_overlayLoadGen++,overlayVideo&&(overlayVideo.pause(),overlayVideo.removeAttribute("src"),overlayVideo.load(),overlayVideo=null),overlayImage=null,overlayType="none",overlayEnabled=!1,_overlayFileURL&&(URL.revokeObjectURL(_overlayFileURL),_overlayFileURL=null),_updateOverlayUI()}function drawOverlay(){if(!overlayEnabled||overlayOpacity<=0)return;const t=overlayType==="video"?overlayVideo:overlayType==="image"?overlayImage:null;if(!t||overlayType==="video"&&(overlayVideo.readyState<2||overlayVideo.videoWidth===0))return;const a=overlayType==="video"?t.videoWidth:t.width,l=overlayType==="video"?t.videoHeight:t.height;if(a===0||l===0)return;let i,r,o,e;const n=a/l,s=videoW/videoH;overlayFit==="stretch"?(i=videoX,r=videoY,o=videoW,e=videoH):overlayFit==="cover"?(n>s?(e=videoH,o=e*n):(o=videoW,e=o/n),i=videoX+(videoW-o)/2,r=videoY+(videoH-e)/2):(n>s?(o=videoW,e=o/n):(e=videoH,o=e*n),i=videoX+(videoW-o)/2,r=videoY+(videoH-e)/2);const d=drawingContext;d.save(),d.beginPath(),d.rect(videoX,videoY,videoW,videoH),d.clip(),d.globalAlpha=overlayOpacity;const c=OVERLAY_BLEND_MODES.find(v=>v.name.toLowerCase().replace(/\s/g,"-")===overlayBlendMode);d.globalCompositeOperation=c?c.value:"source-over",d.drawImage(t,i,r,o,e),d.restore()}function syncOverlayPlayback(t){!overlayVideo||overlayType!=="video"||(t?overlayVideo.play().catch(()=>{}):overlayVideo.pause())}function seekOverlay(t){!overlayVideo||overlayType!=="video"||(overlayVideo.currentTime=t)}function buildOverlayPanel(){const t=document.getElementById("fx-overlay-panel");if(!t)return;t.innerHTML=`
        <span class="tab-desc">Overlay a video or image on top of your tracked scene</span>

        <label class="overlay-upload-zone" id="overlay-upload-zone" for="overlay-file-input">
            <input type="file" id="overlay-file-input" accept="video/*,image/*" style="position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;pointer-events:none">
            <div class="overlay-upload-content" id="overlay-upload-content">
                <span class="overlay-upload-icon">&#x1F4F9;</span>
                <span class="overlay-upload-text">Drop video/image or click to upload</span>
            </div>
            <div class="overlay-loaded-content" id="overlay-loaded-content" style="display:none">
                <span class="overlay-filename" id="overlay-filename"></span>
                <button class="overlay-remove-btn" id="overlay-remove-btn" title="Remove overlay">&times;</button>
            </div>
        </label>

        <div class="overlay-controls" id="overlay-controls" style="display:none">
            <div class="overlay-toggle-row">
                <span>Overlay</span>
                <label class="fx-toggle-switch">
                    <input type="checkbox" id="overlay-enable-toggle" checked>
                    <span class="toggle-slider"></span>
                </label>
            </div>

            <label>Opacity</label>
            <div class="slider-row">
                <input type="range" id="overlay-opacity-slider" min="0" max="100" value="50" class="styled-slider">
                <span class="slider-value" id="overlay-opacity-val">50%</span>
            </div>

            <label>Blend Mode</label>
            <select id="overlay-blend-select" class="overlay-select"></select>

            <label>Fit</label>
            <div class="selector-row" id="overlay-fit-buttons">
                <button class="selector-btn" data-value="cover">Cover</button>
                <button class="selector-btn" data-value="contain">Contain</button>
                <button class="selector-btn" data-value="stretch">Stretch</button>
            </div>

            <div class="overlay-video-controls" id="overlay-video-controls" style="display:none">
                <div class="overlay-toggle-row">
                    <span>Loop</span>
                    <label class="fx-toggle-switch">
                        <input type="checkbox" id="overlay-loop-toggle" checked>
                        <span class="toggle-slider"></span>
                    </label>
                </div>
                <div class="overlay-toggle-row">
                    <span>Mute</span>
                    <label class="fx-toggle-switch">
                        <input type="checkbox" id="overlay-mute-toggle" checked>
                        <span class="toggle-slider"></span>
                    </label>
                </div>
            </div>
        </div>
    `;const a=document.getElementById("overlay-blend-select");OVERLAY_BLEND_MODES.forEach(e=>{const n=document.createElement("option");n.value=e.name.toLowerCase().replace(/\s/g,"-"),n.textContent=e.name,a.appendChild(n)});const l=document.getElementById("overlay-file-input"),i=document.getElementById("overlay-upload-zone");l.addEventListener("change",()=>{l.files.length>0&&loadOverlayFile(l.files[0])}),i.addEventListener("dragover",e=>{e.preventDefault(),i.classList.add("drag-over")}),i.addEventListener("dragleave",()=>i.classList.remove("drag-over")),i.addEventListener("drop",e=>{e.preventDefault(),i.classList.remove("drag-over");const n=e.dataTransfer.files[0];n&&loadOverlayFile(n)}),document.getElementById("overlay-remove-btn").addEventListener("click",e=>{e.stopPropagation(),e.preventDefault(),disposeOverlay(),l.value=""}),document.getElementById("overlay-enable-toggle").addEventListener("change",e=>{overlayEnabled=e.target.checked});const r=document.getElementById("overlay-opacity-slider"),o=document.getElementById("overlay-opacity-val");r.addEventListener("input",()=>{overlayOpacity=parseInt(r.value)/100,o.textContent=r.value+"%"}),a.addEventListener("change",()=>{overlayBlendMode=a.value}),document.querySelectorAll("#overlay-fit-buttons .selector-btn").forEach(e=>{e.dataset.value===overlayFit&&e.classList.add("active"),e.addEventListener("click",()=>{document.querySelectorAll("#overlay-fit-buttons .selector-btn").forEach(n=>n.classList.remove("active")),e.classList.add("active"),overlayFit=e.dataset.value})}),document.getElementById("overlay-loop-toggle").addEventListener("change",e=>{overlayLoop=e.target.checked,overlayVideo&&(overlayVideo.loop=overlayLoop)}),document.getElementById("overlay-mute-toggle").addEventListener("change",e=>{overlayMuted=e.target.checked,overlayVideo&&(overlayVideo.muted=overlayMuted)})}function _showOverlayError(t){const a=document.getElementById("overlay-upload-content");if(!a)return;const l=document.createElement("div");l.textContent=t,l.style.cssText="color:#f87171;font-size:10px;padding:4px 0;text-align:center",a.appendChild(l),setTimeout(()=>l.remove(),4e3)}function _updateOverlayUI(){const t=document.getElementById("overlay-upload-content"),a=document.getElementById("overlay-loaded-content"),l=document.getElementById("overlay-controls"),i=document.getElementById("overlay-video-controls"),r=document.getElementById("overlay-filename"),o=document.getElementById("overlay-enable-toggle");if(t)if(overlayType==="none")t.style.display="",a.style.display="none",l.style.display="none";else{if(t.style.display="none",a.style.display="",l.style.display="",i.style.display=overlayType==="video"?"":"none",r){const e=document.getElementById("overlay-file-input");r.textContent=e&&e.files[0]?e.files[0].name:overlayType==="video"?"Video overlay":"Image overlay"}o&&(o.checked=overlayEnabled)}}
