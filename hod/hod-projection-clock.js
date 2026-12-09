let pendingTick=null;self.onmessage=()=>{pendingTick===null&&(pendingTick=setTimeout(()=>{pendingTick=null,self.postMessage("frame")},1e3/30))};
