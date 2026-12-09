import {generateMapTileLayout,projectShareMapPoint,type MapDisplayMode} from './socialCardUtils';
import {shareMapMetrics} from './shareMapMetrics';
import type {MapPoint} from './mapRoute';
import type {KmSplit} from './runningMetrics';
import {createFollowRenderer,DEFAULT_FOLLOW_SETTINGS,type FollowSettings} from './routeVideoFollow';
import {DEFAULT_VIDEO_FRAMING,normalizeVideoFraming,type RouteVideoFraming} from './routeVideoFraming';
import {drawPerspectivePlane,routeCamera,projectCameraPoint,orientCameraPoint,type RouteVideoView} from './routeVideoCamera';
import {routeVideoKilometerCheck,prepareVideoRoute,videoRoutePosition,ROUTE_VIDEO_WIDTH,ROUTE_VIDEO_HEIGHT} from './routeVideo';
import {createMapLibreVideoEngine,type MapLibreVideoEngine} from './routeVideoMapLibre';

export interface RouteVideoSceneInput {
 points:MapPoint[];title:string;athleteName?:string;date?:string;distanceKm:number;durationSeconds:number;avgPace:string;
 follow?:boolean;mapMode:MapDisplayMode;routeColor?:string;logoUrl?:string;showLogo?:boolean;showKm?:boolean;showKmPace?:boolean;kmSplits?:KmSplit[];
}
export interface RouteVideoScene {
 draw:(canvas:HTMLCanvasElement,progress:number,view?:RouteVideoView,framing?:RouteVideoFraming,followSettings?:FollowSettings)=>void;
 prepareFrame?:(progress:number,view?:RouteVideoView,framing?:RouteVideoFraming,followSettings?:FollowSettings,signal?:AbortSignal)=>Promise<void>;
 dispose:()=>void;
 warnings:string[];
}
const abortError=()=>new DOMException('Geração cancelada.','AbortError');
function loadImage(src:string,signal?:AbortSignal):Promise<HTMLImageElement> {
 return new Promise((resolve,reject)=>{
  const img=new Image();let done=false;
  const finish=(error?:Error)=>{if(done)return;done=true;clearTimeout(timer);signal?.removeEventListener('abort',aborted);img.onload=null;img.onerror=null;if(error){img.src='';reject(error);}else resolve(img);};
  const aborted=()=>finish(abortError());const timer=setTimeout(()=>finish(new Error('Imagem indisponível.')),7000);
  img.crossOrigin='anonymous';img.onload=()=>finish();img.onerror=()=>finish(new Error('Imagem indisponível.'));
  signal?.addEventListener('abort',aborted,{once:true});if(signal?.aborted){aborted();return;}img.src=src;
 });
}
const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
function fittedText(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,width:number,size:number,min=18){
 let fontSize=size;ctx.font=`800 ${fontSize}px Arial, sans-serif`;
 while(ctx.measureText(text).width>width&&fontSize>min){fontSize--;ctx.font=`800 ${fontSize}px Arial, sans-serif`;}
 let shown=text;while(shown.length>1&&ctx.measureText(shown).width>width)shown=shown.slice(0,-2)+'…';
 ctx.fillText(shown,x,y);
}
const timeText=(seconds:number)=>{if(!Number.isFinite(seconds)||seconds<=0)return '—';const s=Math.round(seconds),h=Math.floor(s/3600),m=Math.floor(s%3600/60);return `${h?h+':':''}${h?String(m).padStart(2,'0'):m}:${String(s%60).padStart(2,'0')}`;};
const dateText=(date?:string)=>{if(!date)return '';const match=date.match(/^(\d{4})-(\d{2})-(\d{2})/);return match?`${match[3]}/${match[2]}/${match[1]}`:date.slice(0,30);};

function roundedRectPath(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number){
 const radius=Math.min(r,w/2,h/2);
 ctx.beginPath();
 ctx.moveTo(x+radius,y);
 ctx.lineTo(x+w-radius,y);
 ctx.quadraticCurveTo(x+w,y,x+w,y+radius);
 ctx.lineTo(x+w,y+h-radius);
 ctx.quadraticCurveTo(x+w,y+h,x+w-radius,y+h);
 ctx.lineTo(x+radius,y+h);
 ctx.quadraticCurveTo(x,y+h,x,y+h-radius);
 ctx.lineTo(x,y+radius);
 ctx.quadraticCurveTo(x,y,x+radius,y);
 ctx.closePath();
}

/** Load map assets once, then draw only locally. No video upload or database calls. */
export async function createRouteVideoScene(input:RouteVideoSceneInput,signal?:AbortSignal):Promise<RouteVideoScene> {
 const route=prepareVideoRoute(input.points),width=ROUTE_VIDEO_WIDTH,height=ROUTE_VIDEO_HEIGHT,mapX=0,mapY=0;
 if(signal?.aborted)throw abortError();
 const warnings:string[]=[];
 const color=input.routeColor||'#10b981';

 const mapLibre:MapLibreVideoEngine|null=input.mapMode!=='transparent'
  ? await createMapLibreVideoEngine({
     route,
     mapMode:input.mapMode,
     routeColor:color,
     distanceKm:input.distanceKm,
     showKm:input.showKm,
     showKmPace:input.showKmPace,
     kmSplits:input.kmSplits,
     width,
     height,
     signal,
    })
  : null;

 if(signal?.aborted){mapLibre?.dispose();throw abortError();}

 const layout=generateMapTileLayout(route.points,width,height,mapLibre?'transparent':input.mapMode,120);
 const [loaded,follow]=mapLibre
  ? [[],null]
  : await Promise.all([
     Promise.all(layout.tiles.map(async tile=>{
      try{return {tile,image:await loadImage(tile.url,signal)};}catch(error){if(signal?.aborted)throw error;if(tile.fallbackUrl){try{return {tile,image:await loadImage(tile.fallbackUrl,signal)};}catch{if(signal?.aborted)throw abortError();}}return null;}
     })),
     input.follow?createFollowRenderer(route.points,input.mapMode,color,loadImage,signal,input,width,height):Promise.resolve(null),
    ]);
 if(signal?.aborted){mapLibre?.dispose();follow?.dispose();throw abortError();}

 const completeMap=!mapLibre&&layout.tiles.length>0&&loaded.every(Boolean);
 if(!mapLibre&&layout.tiles.length&&!completeMap)warnings.push('O mapa não carregou por completo. O vídeo usará o percurso GPS em fundo limpo.');
 const base=document.createElement('canvas');base.width=width;base.height=height;
 const baseCtx=base.getContext('2d');if(!baseCtx){mapLibre?.dispose();follow?.dispose();throw new Error('Seu navegador não conseguiu preparar o vídeo.');}
 baseCtx.fillStyle='#061b20';baseCtx.fillRect(0,0,width,height);
 if(completeMap){for(const item of loaded)if(item)baseCtx.drawImage(item.image,item.tile.x,item.tile.y,item.tile.width,item.tile.height);baseCtx.fillStyle=input.mapMode==='satellite'?'rgba(2,6,23,.18)':'rgba(2,6,23,.1)';baseCtx.fillRect(0,0,width,height);}
 else if(!mapLibre){baseCtx.strokeStyle='rgba(52,211,153,.09)';baseCtx.lineWidth=1;for(let x=0;x<width;x+=48){baseCtx.beginPath();baseCtx.moveTo(x,0);baseCtx.lineTo(x,height);baseCtx.stroke();}for(let y=0;y<height;y+=48){baseCtx.beginPath();baseCtx.moveTo(0,y);baseCtx.lineTo(width,y);baseCtx.stroke();}}
 // Validate origin cleanliness before a recording is started.
 try{baseCtx.getImageData(0,0,1,1);}catch{base.width=0;mapLibre?.dispose();follow?.dispose();throw new Error('Este fundo de mapa não permite exportação. Selecione o traçado em fundo limpo.');}
 let logo:HTMLImageElement|null=null;
 const logoSrc=input.logoUrl||'/logo.png?v=11';
 if(input.showLogo!==false&&logoSrc){try{logo=await loadImage(logoSrc,signal);}catch(error){if(signal?.aborted){mapLibre?.dispose();follow?.dispose();throw error;}warnings.push('A logo não carregou; a identificação ProRun LB será mantida em texto.');}}
 if(follow)warnings.push(...follow.warnings);
 if(mapLibre)warnings.push(...mapLibre.warnings);
 const projected=route.points.map(point=>projectShareMapPoint(layout,point));
 const km=shareMapMetrics(route.points,input.distanceKm,input.kmSplits||[]).markers.map(m=>({...m,...projectShareMapPoint(layout,m.point)}));
 let disposed=false;
 const plane=document.createElement('canvas'),surface=document.createElement('canvas'),panel=document.createElement('canvas');
 for(const buffer of [plane,surface,panel]){buffer.width=width;buffer.height=height;}
 const panelCtx=panel.getContext('2d');if(!panelCtx){mapLibre?.dispose();follow?.dispose();throw new Error('Não foi possível preparar o enquadramento.');}
 const planeCtx=plane.getContext('2d');if(!planeCtx){mapLibre?.dispose();follow?.dispose();throw new Error('Não foi possível preparar o mapa do vídeo.');}
 const trace=(ctx:CanvasRenderingContext2D,end:number,position?:{x:number;y:number})=>{ctx.beginPath();ctx.moveTo(projected[0].x,projected[0].y);for(let i=1;i<end;i++)ctx.lineTo(projected[i].x,projected[i].y);if(position)ctx.lineTo(position.x,position.y);};
 return {
  warnings,
  dispose(){disposed=true;mapLibre?.dispose();follow?.dispose();base.width=0;base.height=0;plane.width=0;plane.height=0;surface.width=0;surface.height=0;panel.width=0;panel.height=0;logo=null;},
  prepareFrame:mapLibre?async(rawProgress,view='overhead',framing=DEFAULT_VIDEO_FRAMING,followSettings=DEFAULT_FOLLOW_SETTINGS,frameSignal)=>{
   if(disposed)return;
   await mapLibre.prepareFrame(clamp(rawProgress,0,1),view,framing,followSettings,frameSignal);
  }:undefined,
  draw(canvas,rawProgress,view='overhead',framing=DEFAULT_VIDEO_FRAMING,followSettings=DEFAULT_FOLLOW_SETTINGS){
  if(disposed)return;const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Vídeo indisponível neste navegador.');
  if(canvas.width!==ROUTE_VIDEO_WIDTH)canvas.width=ROUTE_VIDEO_WIDTH;if(canvas.height!==ROUTE_VIDEO_HEIGHT)canvas.height=ROUTE_VIDEO_HEIGHT;
  const progress=clamp(rawProgress,0,1),position=videoRoutePosition(route,progress),head=projectShareMapPoint(layout,position.point);
  ctx.fillStyle='#03151a';ctx.fillRect(0,0,canvas.width,canvas.height);

  // 1. Mapa em Tela Cheia 9:16 (Story)
  if(mapLibre){
   mapLibre.drawPanel(panelCtx,progress,view,framing,followSettings);
   ctx.drawImage(panel,mapX,mapY);
  }
  else if(view==='follow'&&follow){follow.draw(panelCtx,progress,followSettings,framing);ctx.drawImage(panel,mapX,mapY);}
  else{
  const frame=normalizeVideoFraming(framing);
  const manualFrame=Math.abs(frame.zoom-1)>1e-6||Math.abs(frame.panX)>1e-6||Math.abs(frame.panY)>1e-6||Math.abs(frame.rotation??0)>1e-6;
  const camera=routeCamera(width,height,progress,head,manualFrame);
  const isOnPlane=(point:{x:number;y:number})=>{if(view!=='immersive')return true;const p=orientCameraPoint(point,camera);return p.x>=0&&p.x<=width&&p.y>=0&&p.y<=height;};
  const pointOnScreen=(point:{x:number;y:number})=>view==='immersive'?projectCameraPoint(point,camera):point;
  const mapCtx=planeCtx;mapCtx.clearRect(0,0,width,height);mapCtx.drawImage(base,0,0);
  mapCtx.lineCap='round';mapCtx.lineJoin='round';trace(mapCtx,projected.length);mapCtx.strokeStyle='rgba(255,255,255,.27)';mapCtx.lineWidth=10;mapCtx.stroke();
  if(progress>0){trace(mapCtx,position.index,head);mapCtx.strokeStyle='rgba(2,6,23,.9)';mapCtx.lineWidth=13;mapCtx.stroke();mapCtx.strokeStyle=color;mapCtx.lineWidth=7;mapCtx.stroke();}
  const output=panelCtx;output.clearRect(0,0,width,height);output.textAlign='left';
  if(view==='immersive')drawPerspectivePlane(output,plane,camera,surface);else output.drawImage(plane,0,0);
  if(input.showKm){const labelStep=Math.max(1,Math.ceil(km.length/7));for(let i=0;i<km.length;i++){
   if(!isOnPlane(km[i]))continue;const marker={...km[i],...pointOnScreen(km[i])};if(marker.km>input.distanceKm*progress+1e-6)continue;
   if(marker.y<170||marker.y>height-340)continue;
   output.beginPath();output.arc(marker.x,marker.y,4.5,0,Math.PI*2);output.fillStyle='#fff';output.fill();
   if(i%labelStep!==0&&i!==km.length-1)continue;
   const label=`${marker.km} km${input.showKmPace&&marker.pace?' · '+marker.pace+'/km':''}`;output.font='800 15px Arial, sans-serif';
   const labelWidth=output.measureText(label).width+18,x=clamp(marker.x-labelWidth/2,8,width-labelWidth-8),y=clamp(marker.y-31,150,height-368);
   output.fillStyle='rgba(2,6,23,.9)';output.fillRect(x,y,labelWidth,25);output.fillStyle='#fff';output.fillText(label,x+9,y+18);
  }}
  const origin=pointOnScreen(projected[0]),cursor=pointOnScreen(head);
  if(isOnPlane(projected[0])){output.beginPath();output.arc(origin.x,origin.y,7,0,Math.PI*2);output.fillStyle='#fff';output.fill();}
  output.beginPath();output.arc(cursor.x,cursor.y,11,0,Math.PI*2);output.fillStyle='#fff';output.fill();output.strokeStyle='#065f46';output.lineWidth=4;output.stroke();
  output.beginPath();output.arc(cursor.x,cursor.y,4,0,Math.PI*2);output.fillStyle='#10b981';output.fill();
  ctx.save();ctx.beginPath();ctx.rect(mapX,mapY,width,height);ctx.clip();
  ctx.translate(mapX+width/2+frame.panX*width,mapY+height/2+frame.panY*height);ctx.rotate((frame.rotation??0)*Math.PI/180);ctx.scale(frame.zoom,frame.zoom);ctx.drawImage(panel,-width/2,-height/2);ctx.restore();
  }

  // 2. Degradês transparentes suaves no topo e na base para leitura limpa sobre o mapa
  const topScrim=ctx.createLinearGradient(0,0,0,220);
  topScrim.addColorStop(0,'rgba(2,6,23,.76)');
  topScrim.addColorStop(.55,'rgba(2,6,23,.34)');
  topScrim.addColorStop(1,'rgba(2,6,23,0)');
  ctx.fillStyle=topScrim;
  ctx.fillRect(0,0,width,220);

  const bottomScrim=ctx.createLinearGradient(0,820,0,height);
  bottomScrim.addColorStop(0,'rgba(2,6,23,0)');
  bottomScrim.addColorStop(.38,'rgba(2,6,23,.48)');
  bottomScrim.addColorStop(.78,'rgba(2,6,23,.82)');
  bottomScrim.addColorStop(1,'rgba(2,6,23,.92)');
  ctx.fillStyle=bottomScrim;
  ctx.fillRect(0,820,width,height-820);

  // 3. Cabeçalho Transparente dentro do Mapa (Logo normal + Nome + Data + Status)
  ctx.save();
  ctx.shadowColor='rgba(0,0,0,.78)';
  ctx.shadowBlur=10;
  ctx.shadowOffsetY=2;
  if(logo){
   ctx.save();
   roundedRectPath(ctx,34,40,60,60,13);
   ctx.fillStyle='#000000';
   ctx.fill();
   ctx.clip();
   ctx.drawImage(logo,34,40,60,60);
   ctx.restore();
   ctx.save();
   ctx.shadowColor='transparent';
   roundedRectPath(ctx,34,40,60,60,13);
   ctx.strokeStyle='rgba(255,255,255,.26)';
   ctx.lineWidth=1.5;
   ctx.stroke();
   ctx.restore();
  }
  const textX=logo?110:34;
  ctx.textAlign='left';
  ctx.fillStyle='#34d399';
  ctx.font='900 22px Arial, sans-serif';
  ctx.fillText('PRORUN LB',textX,62);
  ctx.fillStyle='#ffffff';
  fittedText(ctx,input.athleteName||'Treino de corrida',textX,93,395,27,18);
  const formattedDate=dateText(input.date);
  if(formattedDate){
   ctx.fillStyle='rgba(226,232,240,.88)';
   ctx.font='700 18px Arial, sans-serif';
   ctx.fillText(formattedDate,34,128);
  }

  // Pílula translúcida discreta de status no canto superior direito
  const badgeText=progress>=1?'CONCLUÍDO':'PERCURSO';
  ctx.save();
  ctx.shadowColor='transparent';
  roundedRectPath(ctx,538,44,148,34,17);
  ctx.fillStyle='rgba(2,6,23,.48)';
  ctx.fill();
  ctx.strokeStyle='rgba(52,211,153,.42)';
  ctx.lineWidth=1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(558,61,4.5,0,Math.PI*2);
  ctx.fillStyle='#10b981';
  ctx.fill();
  ctx.fillStyle='#ecfdf5';
  ctx.font='800 13px Arial, sans-serif';
  ctx.fillText(badgeText,572,66);
  ctx.restore();

  // 4. Alerta translúcido flutuante por KM concluído
  const checkpoint=routeVideoKilometerCheck(km,input.distanceKm,progress);
  if(checkpoint){
   ctx.save();
   ctx.shadowColor='rgba(0,0,0,.45)';
   ctx.shadowBlur=14;
   roundedRectPath(ctx,34,864,652,74,18);
   ctx.fillStyle='rgba(2,44,34,.72)';
   ctx.fill();
   ctx.shadowColor='transparent';
   ctx.strokeStyle='rgba(52,211,153,.45)';
   ctx.lineWidth=1.5;
   ctx.stroke();
   ctx.beginPath();ctx.arc(74,901,18,0,Math.PI*2);ctx.fillStyle='#10b981';ctx.fill();
   ctx.beginPath();ctx.moveTo(66,901);ctx.lineTo(72,907);ctx.lineTo(83,894);ctx.strokeStyle='#fff';ctx.lineWidth=3.5;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke();
   ctx.textAlign='left';ctx.fillStyle='#fff';ctx.font='900 23px Arial, sans-serif';
   ctx.fillText(`KM ${checkpoint.km} CONCLUÍDO`,106,checkpoint.pace?895:909);
   if(checkpoint.pace){ctx.fillStyle='#a7f3d0';ctx.font='700 19px Arial, sans-serif';ctx.fillText(`PACE DO KM · ${checkpoint.pace}/km`,106,922);}
   ctx.restore();
  }

  // 5. Métricas Essenciais Transparentes na Base do Mapa
  ctx.fillStyle='#ffffff';
  fittedText(ctx,input.title||'TREINO CONCLUÍDO',34,992,652,35,20);
  const stats=[
   {value:Number.isFinite(input.distanceKm)&&input.distanceKm>0?input.distanceKm.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}):'—',label:'DISTÂNCIA · KM'},
   {value:input.avgPace&&input.avgPace!=='0:00'?input.avgPace.replace(/\s*\/km$/,''):'—',label:'PACE MÉDIO · /KM'},
   {value:timeText(input.durationSeconds),label:'TEMPO TOTAL'},
  ];
  stats.forEach((stat,i)=>{
   const x=34+i*226;
   ctx.fillStyle='#ffffff';
   fittedText(ctx,stat.value,x,1078,210,i===0?52:44,22);
   ctx.fillStyle='#a7f3d0';
   ctx.font='800 14px Arial, sans-serif';
   ctx.fillText(stat.label,x,1108);
  });

  ctx.save();
  ctx.shadowColor='transparent';
  ctx.fillStyle='rgba(16,185,129,.78)';
  ctx.fillRect(34,1138,652,2.5);
  ctx.restore();

  ctx.fillStyle='#f8fafc';
  ctx.font='900 20px Arial, sans-serif';
  ctx.fillText('CADA TREINO CONTA.',34,1178);
  ctx.fillStyle='rgba(203,213,225,.9)';
  ctx.font='700 15px Arial, sans-serif';
  ctx.fillText('PRORUN LB · SEU TREINO EM MOVIMENTO',34,1208);
  ctx.fillStyle='rgba(226,232,240,.62)';
  ctx.font='12px Arial, sans-serif';
  ctx.fillText(mapLibre?'Mapa 3D: OpenFreeMap · Esri · AWS Terrain':(completeMap||(view==='follow'&&follow?.hasMap))?'Mapa: Esri e colaboradores':'Percurso GPS registrado',34,1242);
  ctx.restore();
 }};
}

