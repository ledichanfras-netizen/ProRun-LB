import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {X,Play,Video,Download,Share2,RefreshCw,Maximize2,Minimize2,Square,RotateCcw} from 'lucide-react';
import {createRouteVideoScene,type RouteVideoScene,type RouteVideoSceneInput} from '../utils/routeVideoCanvas';
import {localVideoMime,recordRouteVideo,type RecordedRouteVideo,type RecordingStage} from '../utils/recordRouteVideo';
import {ROUTE_VIDEO_DURATIONS,routeAnimationProgress,safeVideoFilename,videoFileExtension} from '../utils/routeVideo';
import type {RouteVideoView} from '../utils/routeVideoCamera';
import RouteVideoMapGesture from './RouteVideoMapGesture';
import {DEFAULT_VIDEO_FRAMING,normalizeVideoFraming,type RouteVideoFraming} from '../utils/routeVideoFraming';
import {DEFAULT_FOLLOW_SETTINGS,type FollowSettings} from '../utils/routeVideoFollow';
interface VideoFile extends RecordedRouteVideo {url:string;filename:string;}
export default function RouteVideoModal({input,onClose}:{input:RouteVideoSceneInput;onClose:()=>void}){
 const [stage,setStage]=useState<RecordingStage>('starting'),[prepareVersion,setPrepareVersion]=useState(0);
 const [view,setView]=useState<RouteVideoView>('follow'),[background,setBackground]=useState<typeof input.mapMode>('satellite');
 const [framing,setFraming]=useState<RouteVideoFraming>({...DEFAULT_VIDEO_FRAMING}),[editingMap,setEditingMap]=useState(true);
 const [followSettings,setFollowSettings]=useState<FollowSettings>({...DEFAULT_FOLLOW_SETTINGS});
 const [previewFullscreen,setPreviewFullscreen]=useState(false);
 const [previewScope,setPreviewScope]=useState<'map'|'card'>('map');
 const [previewProgress,setPreviewProgress]=useState(0);
 const followRef=useRef(followSettings);followRef.current=followSettings;
 const followMode=view==='follow';
 const editorCanvas=useRef<HTMLCanvasElement>(null),previewArea=useRef<HTMLDivElement>(null);
 const [areaSize,setAreaSize]=useState({width:0,height:0});
 const framingRef=useRef(framing);framingRef.current=framing;
 const viewRef=useRef(view);viewRef.current=view;
 const fullscreenRef=useRef(previewFullscreen);fullscreenRef.current=previewFullscreen;
 const closeButton=useRef<HTMLButtonElement>(null);
 const canvas=useRef<HTMLCanvasElement>(null),scene=useRef<RouteVideoScene|null>(null),generation=useRef<AbortController|null>(null),previewFrame=useRef(0),fileUrl=useRef<string|null>(null),alive=useRef(true);
 const [loading,setLoading]=useState(true),[recording,setRecording]=useState(false),[playing,setPlaying]=useState(false),[duration,setDuration]=useState(30),[progress,setProgress]=useState(0),[error,setError]=useState(''),[message,setMessage]=useState(''),[warnings,setWarnings]=useState<string[]>([]),[file,setFile]=useState<VideoFile|null>(null);
 const mime=localVideoMime();const format=file?file.extension.toUpperCase():mime?videoFileExtension(mime).toUpperCase():null;
 const clearFile=()=>{if(fileUrl.current)URL.revokeObjectURL(fileUrl.current);fileUrl.current=null;setFile(null);};
 const syncMapCanvas=()=>{
  const editor=editorCanvas.current,src=canvas.current;
  if(editor&&src){
   const context=editor.getContext('2d');
   context?.clearRect(0,0,656,650);
   context?.drawImage(src,32,300,656,650,0,0,656,650);
  }
 };
 const drawFrame=(p:number,prepared=scene.current)=>{
  if(!canvas.current||!prepared)return;
  const paint=()=>{
   if(!canvas.current)return;
   prepared.draw(canvas.current,p,viewRef.current,framingRef.current,followRef.current);
   syncMapCanvas();
  };
  paint();
  if(prepared.prepareFrame&&!playing){
   void prepared.prepareFrame(p,viewRef.current,framingRef.current,followRef.current).then(paint).catch(()=>{});
  }
 };
 const stopPreview=()=>{cancelAnimationFrame(previewFrame.current);setPlaying(false);};
 const exitFullscreenPreview=()=>{stopPreview();setPreviewFullscreen(false);};
 useEffect(()=>{
  alive.current=true;const controller=new AbortController();let currentScene:RouteVideoScene|null=null;
  setLoading(true);setError('');setWarnings([]);setMessage('');stopPreview();setPreviewFullscreen(false);clearFile();
  void createRouteVideoScene({...input,mapMode:background,follow:followMode},controller.signal).then(created=>{
   if(controller.signal.aborted){created.dispose();return;}
   currentScene=created;scene.current=created;setWarnings(created.warnings);drawFrame(0,created);setLoading(false);
  }).catch(e=>{if(!controller.signal.aborted){setError(e.message||'Não foi possível preparar o vídeo.');setLoading(false);}});
  return()=>{alive.current=false;controller.abort();generation.current?.abort();cancelAnimationFrame(previewFrame.current);currentScene?.dispose();scene.current=null;if(fileUrl.current)URL.revokeObjectURL(fileUrl.current);fileUrl.current=null;};
 },[prepareVersion,background,followMode,input.points,input.title,input.athleteName,input.date,input.distanceKm,input.durationSeconds,input.avgPace,input.mapMode,input.routeColor,input.logoUrl,input.showLogo,input.showKm,input.showKmPace,input.kmSplits]);
 useEffect(()=>{stopPreview();setPreviewFullscreen(false);clearFile();setMessage('');setError('');if(!loading)drawFrame(0);},[view,framing,followSettings]);
 useEffect(()=>{if(editingMap)drawFrame(0);},[editingMap]);
 useEffect(()=>{if(previewFullscreen&&previewScope==='map')syncMapCanvas();},[previewFullscreen,previewScope]);
 useEffect(()=>{const area=previewArea.current;if(!area)return;const observer=new ResizeObserver(entries=>{const {width,height}=entries[0].contentRect;setAreaSize({width,height});});observer.observe(area);return()=>observer.disconnect();},[]);
 const openEditor=()=>{stopPreview();setPreviewFullscreen(false);clearFile();setMessage('');setEditingMap(true);};
 const preview=(scope: 'map'|'card' = 'map')=>{
  if(!canvas.current||!scene.current)return;
  setEditingMap(false);
  stopPreview();
  setError('');
  setMessage('');
  clearFile();
  setPreviewScope(scope);
  setPreviewFullscreen(true);
  setPreviewProgress(0);
  setPlaying(true);
  const started=performance.now();
  const frame=()=>{
   if(!canvas.current||!scene.current)return;
   const elapsed=(performance.now()-started)/1000;
   const p=routeAnimationProgress(elapsed,duration);
   setPreviewProgress(p);
   scene.current.draw(canvas.current,p,viewRef.current,framingRef.current,followRef.current);
   syncMapCanvas();
   if(elapsed<duration)previewFrame.current=requestAnimationFrame(frame);
   else{setPreviewProgress(1);drawFrame(1);setPlaying(false);}
  };
  previewFrame.current=requestAnimationFrame(frame);
 };
 const generate=async()=>{
  if(generation.current)return;
  if(!canvas.current||!scene.current){setError('O percurso ainda não está pronto. Tente preparar novamente.');return;}
  setEditingMap(false);setPreviewFullscreen(false);stopPreview();clearFile();setRecording(true);setProgress(0);setError('');setMessage('');setStage('starting');
  const controller=new AbortController();generation.current=controller;let lastUpdate=0;
  try{
   const prepared=scene.current,selectedView=view,selectedFraming={...framing},selectedFollow={...followSettings};
   const recordingScene:RouteVideoScene={
    ...prepared,
    prepareFrame:prepared.prepareFrame?(p,_v,_f,_s,sig)=>prepared.prepareFrame!(p,selectedView,selectedFraming,selectedFollow,sig):undefined,
    draw:(target,p)=>prepared.draw(target,p,selectedView,selectedFraming,selectedFollow),
   };
   const recorded=await recordRouteVideo(canvas.current,recordingScene,duration,controller.signal,value=>{if(alive.current&&(value===1||performance.now()-lastUpdate>100)){lastUpdate=performance.now();setProgress(value);}},value=>{if(alive.current)setStage(value);});
   if(!alive.current||controller.signal.aborted)return;
   setStage('finalizing');
   const {prepareRouteVideoDownload}=await import('../utils/routeVideoExport');
   const result=await prepareRouteVideoDownload(recorded,duration,controller.signal);
   if(!alive.current||controller.signal.aborted)return;
   const url=URL.createObjectURL(result.blob);fileUrl.current=url;setFile({...result,url,filename:safeVideoFilename(input.title,input.distanceKm,result.mimeType)});setMessage(`Vídeo de ${duration} segundos pronto. Confira a prévia antes de compartilhar.`);
  }catch(e:any){if(alive.current){if(e.name==='AbortError')setMessage('Geração cancelada. Você pode tentar novamente.');else setError(e.message||'Não foi possível gerar o vídeo.');}}
  finally{if(alive.current)setRecording(false);generation.current=null;}
 };
 const download=()=>{if(!file)return;const link=document.createElement('a');link.href=file.url;link.download=file.filename;document.body.appendChild(link);link.click();link.remove();setMessage('Download solicitado. O vídeo pode ser salvo em Arquivos/Downloads, conforme o aparelho.');};
 const share=async()=>{
  if(!file)return;const attachment=new File([file.blob],file.filename,{type:file.mimeType});
  if(!navigator.share||!navigator.canShare?.({files:[attachment]})){setMessage('Este aparelho não compartilha esse arquivo diretamente. Baixe o vídeo e selecione-o no aplicativo de postagem.');return;}
  try{await navigator.share({files:[attachment],title:'Meu treino · ProRun LB'});setMessage('Vídeo encaminhado para o compartilhamento do aparelho.');}
  catch(e:any){if(e.name==='AbortError')setMessage('Compartilhamento cancelado. O vídeo continua disponível.');else setError('Não foi possível compartilhar diretamente. Use Baixar vídeo.');}
 };
 const close=()=>{generation.current?.abort();cancelAnimationFrame(previewFrame.current);onClose();};
 useEffect(()=>{
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null,overflow=document.body.style.overflow;document.body.style.overflow='hidden';closeButton.current?.focus();
  const escape=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){
    event.preventDefault();
    event.stopPropagation();
    if(fullscreenRef.current){exitFullscreenPreview();}
    else{close();}
   }
  };
  window.addEventListener('keydown',escape);return()=>{window.removeEventListener('keydown',escape);document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus();};
 },[]);
 const button='flex items-center justify-center gap-2 rounded-xl px-4 py-3 font-bold text-sm disabled:opacity-40';
 const mapEditing=editingMap&&!file&&!recording&&!previewFullscreen;
 const showMapFullscreen=previewFullscreen&&previewScope==='map'&&!file&&!recording;
 const showMapCanvas=mapEditing||showMapFullscreen;
 const ratio=showMapCanvas?656/650:720/1280;
 const fittedWidth=Math.max(1,Math.min(areaSize.width,areaSize.height*ratio));
 const ready=!loading&&!!scene.current;
 return createPortal(<div className="fixed inset-0 z-[100001] bg-slate-950 text-white flex flex-col" role="dialog" aria-modal="true" aria-labelledby="route-video-title" onClick={event=>event.stopPropagation()}>
  {!previewFullscreen&&<>
   <header className="shrink-0 px-4 py-3 border-b border-white/10 flex items-center justify-between gap-3" style={{paddingTop:'max(12px, env(safe-area-inset-top))'}}>
    <div><h2 id="route-video-title" className="font-black uppercase italic flex gap-2 items-center"><Video className="text-emerald-400" size={20}/>Vídeo do percurso</h2><p className="text-xs text-slate-400 mt-1 landscape:hidden">{mapEditing?'Pinça para aproximar · dois dedos para girar':'Prévia vertical · 720 × 1280'}</p></div>
    <button ref={closeButton} type="button" aria-label="Fechar vídeo do percurso" className="p-3 rounded-xl bg-white/10" onClick={close}><X size={20}/></button>
   </header>
   <div className="shrink-0 grid grid-cols-2 gap-3 px-4 py-2 border-b border-white/10">
    <label className="text-xs font-bold">Ângulo<select aria-label="Ângulo do vídeo" className="mt-1 w-full rounded-xl border border-white/20 bg-slate-900 px-2 py-2" value={view} disabled={recording} onChange={event=>{openEditor();setView(event.target.value as RouteVideoView);}}><option value="follow">Acompanhar 3D</option><option value="immersive">Perspectiva 3D fixa</option><option value="overhead">Vista superior</option></select></label>
    <label className="text-xs font-bold">Fundo do mapa<select aria-label="Fundo do vídeo" className="mt-1 w-full rounded-xl border border-white/20 bg-slate-900 px-2 py-2" value={background} disabled={recording} onChange={event=>{openEditor();setBackground(event.target.value as typeof background);}}><option value="standard">Ruas & Relevo 3D</option><option value="satellite">Satélite 3D</option><option value="transparent">Fundo limpo</option></select></label>
   </div>
   {followMode&&<details className="shrink-0 border-b border-white/10 px-4 py-2 text-xs relative">
    <summary className="text-emerald-300 font-bold cursor-pointer">Câmera de acompanhamento</summary>
    <div className="absolute top-full left-0 right-0 z-20 grid grid-cols-3 gap-2 p-3 bg-slate-950 border border-white/15 shadow-xl">
     {([{key:'height',label:'Altura',values:[15,30,45,60,90,120],unit:'m'},{key:'pitch',label:'Inclinação',values:[15,25,35,45,55,65],unit:'°'},{key:'distance',label:'Distância atrás',values:[15,30,55,80,110,150],unit:'m'}] as const).map(setting=><label key={setting.key}>{setting.label}<select aria-label={setting.label+' da câmera'} className="mt-1 w-full rounded-lg bg-slate-900 border border-white/20 px-1 py-2" value={followSettings[setting.key]} disabled={recording} onChange={event=>{openEditor();setFollowSettings(current=>({...current,[setting.key]:Number(event.target.value)}));}}>{setting.values.map(value=><option key={value} value={value}>{value}{setting.unit}</option>)}</select></label>)}
    </div>
   </details>}
  </>}
  <main ref={previewArea} className={`flex-1 min-h-0 flex items-center justify-center bg-[#03151a] overflow-hidden relative ${previewFullscreen?'p-0':'p-2'}`} aria-label={showMapFullscreen?'Prévia do mapa em tela cheia':mapEditing?'Editor de mapa em tela cheia':'Prévia do vídeo'}>
   <div className={`relative shrink-0 ${showMapCanvas?'hidden':''}`} style={{width:fittedWidth,aspectRatio:'9 / 16'}}>
    <canvas ref={canvas} width={720} height={1280} aria-label="Prévia do percurso animado" className={`w-full h-full rounded-lg ${file?'hidden':''}`}/>
    {file&&<video key={file.url} src={file.url} controls playsInline preload="metadata" aria-label="Vídeo gerado do treino" className="w-full h-full rounded-lg"/>}
   </div>
   {showMapCanvas&&<div className="relative shrink-0" style={{width:fittedWidth,aspectRatio:'656 / 650'}}>
    <canvas ref={editorCanvas} width={656} height={650} aria-label={showMapFullscreen?'Mapa animado em tela cheia':'Mapa ampliado para ajuste do vídeo'} className={`w-full h-full ${previewFullscreen?'':'rounded-lg'}`}/>
    {ready&&mapEditing&&<RouteVideoMapGesture fullPanel value={framing} onChange={value=>setFraming(normalizeVideoFraming(value))} onStart={stopPreview}/>}
   </div>}
   {previewFullscreen&&!loading&&(
    <>
     <div className="absolute top-0 inset-x-0 z-30 flex items-center justify-between gap-2 px-3 py-3 pointer-events-none" style={{paddingTop:'max(12px, env(safe-area-inset-top))'}}>
      <div className="pointer-events-auto flex items-center gap-2 bg-slate-950/80 backdrop-blur-md border border-white/15 rounded-full px-3 py-1.5 text-xs font-bold shadow-lg">
       <span className={`w-2 h-2 rounded-full ${playing?'bg-emerald-400 animate-pulse':'bg-slate-400'}`}/>
       <span>{previewScope==='map'?'Só Mapa':'Card 9:16'}</span>
       <span className="text-emerald-300 tabular-nums">{Math.round(previewProgress*100)}%</span>
      </div>
      <div className="pointer-events-auto flex items-center gap-2">
       <button type="button" onClick={()=>setPreviewScope(s=>s==='map'?'card':'map')} className="px-3 py-1.5 rounded-full bg-slate-950/80 backdrop-blur-md border border-white/15 text-xs font-bold text-white hover:bg-slate-900 shadow-lg flex items-center gap-1.5 cursor-pointer">
        <Maximize2 size={13}/>
        <span>{previewScope==='map'?'Ver Card 9:16':'Só Mapa'}</span>
       </button>
       <button type="button" aria-label="Sair da tela cheia" onClick={exitFullscreenPreview} className="p-2 rounded-full bg-slate-950/80 backdrop-blur-md border border-white/15 text-white hover:bg-slate-900 shadow-lg cursor-pointer">
        <Minimize2 size={16}/>
       </button>
      </div>
     </div>
     <div className="absolute bottom-0 inset-x-0 z-30 flex items-center justify-center gap-2 px-4 py-4 pointer-events-none" style={{paddingBottom:'max(16px, env(safe-area-inset-bottom))'}}>
      <div className="pointer-events-auto flex items-center gap-2 bg-slate-950/85 backdrop-blur-md border border-white/15 rounded-2xl p-1.5 shadow-2xl">
       {playing?(
        <button type="button" onClick={stopPreview} className="px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
         <Square size={14}/>
         <span>Parar</span>
        </button>
       ):(
        <button type="button" onClick={()=>preview(previewScope)} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer">
         <RotateCcw size={14}/>
         <span>Repetir prévia</span>
        </button>
       )}
       <button type="button" onClick={exitFullscreenPreview} className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 text-xs font-bold cursor-pointer">
        Voltar
       </button>
      </div>
     </div>
    </>
   )}
   {loading&&<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/90"><RefreshCw className="animate-spin text-emerald-400"/><p className="text-sm">Preparando percurso e relevo 3D…</p></div>}
  </main>
  {!previewFullscreen&&<footer className="shrink-0 border-t border-white/10 px-4 pt-3 space-y-2 bg-slate-950" style={{paddingBottom:'max(12px, env(safe-area-inset-bottom))'}}>
   {error&&<p role="alert" className="rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-200">{error}</p>}
   {message&&<p role="status" className="text-xs text-emerald-200">{message}</p>}
   {warnings.length>0&&<details className="max-h-20 overflow-y-auto text-xs text-amber-200"><summary className="cursor-pointer">Avisos do vídeo</summary>{warnings.map(warning=><p key={warning}>{warning}</p>)}</details>}
   {!mime&&<p className="text-xs text-amber-200">Este navegador permite a prévia, mas não grava vídeo.</p>}
   {format==='WEBM'&&<p className="text-xs text-amber-200">Formato WebM; alguns aplicativos de postagem exigem MP4.</p>}
   <div className="flex items-center justify-between gap-3">
    <label className="text-xs font-bold">Duração <select aria-label="Duração do vídeo" className="ml-1 rounded-lg border border-white/20 bg-slate-900 px-2 py-1" value={duration} disabled={recording} onChange={event=>{openEditor();setDuration(Number(event.target.value));}}>{ROUTE_VIDEO_DURATIONS.map(seconds=><option key={seconds} value={seconds}>{seconds}s</option>)}</select></label>
    {mapEditing?<button type="button" className="text-xs text-emerald-300 font-bold py-2 disabled:opacity-40" disabled={!ready} onClick={()=>{setFraming({...DEFAULT_VIDEO_FRAMING});if(followMode)setFollowSettings({...DEFAULT_FOLLOW_SETTINGS});}}>{followMode?'Restaurar câmera':'Mostrar percurso inteiro'}</button>:<button type="button" className="text-xs text-emerald-300 font-bold py-2 disabled:opacity-40" disabled={!ready||recording} onClick={openEditor}>Ajustar mapa</button>}
   </div>
   {!loading&&!scene.current&&<button type="button" className={`${button} w-full bg-emerald-600`} onClick={()=>setPrepareVersion(value=>value+1)}>Tentar preparar novamente</button>}
   {recording?<div className="space-y-2"><p role="status" className="text-sm text-emerald-300">{stage==='starting'?'Iniciando vídeo…':stage==='retrying'?'Tentando outro formato…':stage==='finalizing'?'Finalizando vídeo…':`Gerando vídeo… ${Math.round(progress*100)}%`}. Mantenha o app aberto.</p><progress aria-label="Progresso da geração" className="w-full accent-emerald-500" max={1} value={progress}/><button type="button" className={`${button} w-full bg-white/10`} onClick={()=>generation.current?.abort()}>Cancelar geração</button></div>:file?<div className="grid grid-cols-2 gap-2"><button type="button" className={`${button} bg-emerald-600`} onClick={download}><Download size={17}/>Baixar {file.extension.toUpperCase()}</button><button type="button" className={`${button} bg-white/10`} onClick={()=>void share()}><Share2 size={17}/>Compartilhar</button></div>:<div className="grid grid-cols-2 gap-2"><button type="button" className={`${button} bg-white/10`} disabled={!ready} onClick={()=>playing?stopPreview():preview('map')}><Play size={17}/>{playing?'Parar prévia':'Ver prévia'}</button><button type="button" className={`${button} bg-emerald-600`} disabled={!ready||!mime} onClick={()=>void generate()}><Video size={17}/>Gerar vídeo</button></div>}
   <p className="text-[11px] text-slate-400 landscape:hidden">{mapEditing?(view==='follow'?'Câmera 3D acompanha o GPS sobre relevo real do terreno.':view==='immersive'?'Perspectiva 3D inclinada sobre o relevo real. Seus ajustes serão mantidos.':'Ajuste com os dedos e confira a prévia antes de gerar.'):'Checks por km · pace quando registrado · gerado no aparelho'}</p>
  </footer>}
 </div>,document.body);
}
