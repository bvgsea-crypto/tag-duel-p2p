const base='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
let detector;
export async function loadVision(){
  if(detector)return;
  const {FilesetResolver,PoseLandmarker}=await import(base+'/vision_bundle.mjs');
  const files=await FilesetResolver.forVisionTasks(base+'/wasm');
  detector=await PoseLandmarker.createFromOptions(files,{
    baseOptions:{modelAssetPath:'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'},
    runningMode:'IMAGE',numPoses:2,outputSegmentationMasks:true
  });
}
const visible=p=>p?.visibility>=.55 && p.x>0 && p.y>0 && p.x<1 && p.y<1;
const mix=(a,b,t=.5)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function zoneAtCenter(points,w,h){
  const p=points.map(q=>({x:(q.x-.5)*w,y:(q.y-.5)*h}));
  const shoulder=mix(p[11],p[12]), hip=mix(p[23],p[24]);
  const length=distance(shoulder,hip);
  if(length<10)return null;
  // Project along the torso so the two boundaries follow a leaning player.
  const t=(-shoulder.x*(hip.x-shoulder.x)-shoulder.y*(hip.y-shoulder.y))/(length*length);
  if(t<-.1 && visible(points[0]) && Math.hypot(p[0].x,p[0].y)<length*.34)return 'head';
  return t>=1?'lower':'upper';
}
export function matches(a,b){
  return a.length===b.length && a.every((x,i)=>Math.abs(x-b[i])<85)
    && a.reduce((sum,x,i)=>sum+Math.abs(x-b[i]),0)/a.length<34;
}
export function enrollment(){
  const samples=[];
  return {
    get percent(){return Math.floor(samples.length*100/24)},
    add(features){
      if(samples.length===24)return;
      if(samples.length && !matches(samples[0],features))samples.length=0;
      samples.push(features);
    },
    accepts(features){return samples.length===24&&samples.filter(s=>matches(s,features)).length>=12}
  };
}
let canvas,ctx;
export function analyze(video,profile){
  if(video.readyState<2||!video.videoWidth||!video.clientWidth)return {};
  canvas??=document.createElement('canvas');
  ctx??=canvas.getContext('2d',{willReadFrequently:true});
  // Match the centered object-fit:cover preview, including portrait cropping.
  const ratio=video.clientWidth/video.clientHeight;
  const sw=Math.min(video.videoWidth,video.videoHeight*ratio),sh=sw/ratio;
  const w=Math.round(512*Math.min(1,ratio)),h=Math.round(512*Math.min(1,1/ratio));
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  ctx.drawImage(video,(video.videoWidth-sw)/2,(video.videoHeight-sh)/2,sw,sh,0,0,w,h);
  let result={};
  detector.detect(canvas,({landmarks,segmentationMasks})=>{
    if(landmarks.length!==1)return;
    const p=landmarks[0],mask=segmentationMasks?.[0];
    if(!mask||![11,12,23,24,25,26].every(i=>visible(p[i])))return;
    const confidence=mask.getAsFloat32Array();
    const inside=(x,y)=>confidence[Math.floor(y*mask.height)*mask.width+Math.floor(x*mask.width)]>.65;
    const shoulders=mix(p[11],p[12]),hips=mix(p[23],p[24]);
    const size=distance(shoulders,hips);
    if(size<.07)return;
    const features=[];
    // Sample masked patches on the shirt and each thigh. Keep only RGB means and proportions.
    for(const point of [mix(shoulders,hips,.23),mix(shoulders,hips,.65),mix(p[23],p[25]),mix(p[24],p[26])]){
      const x=Math.floor(point.x*w),y=Math.floor(point.y*h);
      const pixels=ctx.getImageData(x-3,y-3,7,7).data;
      const rgb=[0,0,0];
      let count=0;
      for(let i=0;i<49;i++){
        if(!inside((x+i%7-3)/w,(y+Math.floor(i/7)-3)/h))continue;
        count++;
        for(let j=0;j<3;j++)rgb[j]+=pixels[i*4+j];
      }
      if(count<10)return;
      features.push(...rgb.map(n=>n/count));
    }
    features.push(150*distance(p[11],p[12])/size,150*distance(p[23],p[24])/size);
    if(profile.percent<100){
      if([0,27,28,31,32].every(i=>visible(p[i]))&&p[0].y>.055&&size>.12)profile.add(features);
      return;
    }
    if(profile.accepts(features))result={matched:true,zone:inside(.5,.5)?zoneAtCenter(p,w,h):null};
  });
  return result;
}
