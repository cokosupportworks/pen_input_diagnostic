(function(){
'use strict';
const VERSION='1.1.0',LIMIT=12000,MOVE_INTERVAL=20,DURATION=30000;
const $=id=>document.getElementById(id),surface=$('surface'),canvas=$('ink'),ctx=canvas.getContext('2d');
const engine=new PenDiagnostic(),phases=['手を浮かせて、ペンで１画書く','右手の小指付近を置いて、ペンで書く','さらに左手を広げて置き、ペンで書く','両手を置いたまま、人差し指で書く','両手を浮かせ直して、ペンで書く'];
let session=null,recording=false,timer=null,started=0,phase=-1,strokes=[],current=null,transform={width:1,height:1,dpr:1},lastMove=new Map(),lastTouchMove=-Infinity,seq=0;
const explicitCaptures=new Set();let boundFamily=null;
function options(){const preset=$('preset').value;return {preset,input:$('input').value,penOnly:$('input').value==='pen',earlyEnd:false,blanketTouchCancel:false,backgroundTouchAction:'auto',eventFamily:preset==='touch-only'?'touch':'pointer',explicitCapture:preset==='pointer-capture'};}
function configure(){const o=options();engine.cancel('configuration-change',null,performance.now());engine.configure(o);document.body.classList.toggle('block-background',false);bindFamily(o.eventFamily);}
function releaseExplicit(id){if(!explicitCaptures.delete(id))return;try{canvas.releasePointerCapture(id);}catch{}}
function append(entry){if(!recording||!session)return;if(session.events.length>=LIMIT){session.dropped++;return;}session.events.push({seq:++seq,t:Math.round((performance.now()-started)*10)/10,phase,...entry});}
function action(entry){append({kind:'decision',...entry});}
function pos(event){const r=canvas.getBoundingClientRect();return {x:(event.clientX-r.left)/r.width,y:(event.clientY-r.top)/r.height};}
function plot(point,color,previous){ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=3;ctx.lineCap='round';ctx.lineJoin='round';const x=point.x*transform.width,y=point.y*transform.height;ctx.beginPath();if(previous){ctx.moveTo(previous.x*transform.width,previous.y*transform.height);ctx.lineTo(x,y);ctx.stroke();}else{ctx.arc(x,y,1.5,0,Math.PI*2);ctx.fill();}}
function addPoints(events){if(!current)return;for(const event of events){if(!Number.isFinite(event.clientX)||!Number.isFinite(event.clientY))continue;const point=pos(event),previous=current.points.at(-1);if(previous&&Math.hypot(point.x-previous.x,point.y-previous.y)<.0005)continue;if(strokes.reduce((n,s)=>n+s.points.length,0)>=10000){action({action:'limit',reason:'ink-point-limit'});return;}plot(point,current.color,previous);current.points.push(point);}}
engine.callbacks={log:action,begin(event){current={type:event.pointerType,color:event.pointerType==='pen'?'#176baa':event.pointerType==='mouse'?'#68777a':'#ce7018',points:[]};strokes.push(current);addPoints([event]);if(options().explicitCapture&&event.inputSource!=='touch'){try{canvas.setPointerCapture(event.pointerId);explicitCaptures.add(event.pointerId);action({action:'capture-request',reason:'explicit-setPointerCapture',pointerId:event.pointerId});}catch(error){action({action:'capture-error',reason:error.name});}}},points:addPoints,end(active){current=null;releaseExplicit(active.id)},cancel(active){current=null;releaseExplicit(active.id)}};
function resize(){engine.cancel('canvas-resize',null,performance.now());const r=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);transform={width:r.width,height:r.height,dpr};canvas.width=Math.max(1,Math.round(r.width*dpr));canvas.height=Math.max(1,Math.round(r.height*dpr));ctx.setTransform(dpr,0,0,dpr,0,0);for(const stroke of strokes){let previous=null;for(const point of stroke.points){plot(point,stroke.color,previous);previous=point;}}append({kind:'geometry',rect:{x:r.x,y:r.y,width:r.width,height:r.height},viewport:{width:innerWidth,height:innerHeight}});}
function targetRole(target){if(target===canvas||target?.closest?.('#square'))return 'square';if(target?.closest?.('button,select,input,a'))return 'control';if(target?.closest?.('.rest.left'))return 'left-rest';if(target?.closest?.('.rest.right'))return 'right-rest';if(target?.closest?.('#surface'))return 'background';return 'outside-surface';}
function rawPointer(event,role){if(!recording)return;const counts=session.received;counts.pointer[event.pointerType||'unknown']=(counts.pointer[event.pointerType||'unknown']||0)+1;if(event.type==='pointercancel')counts.cancel++;
const now=performance.now(),move=event.type==='pointermove',last=lastMove.get(event.pointerId)??-Infinity;
if(move&&now-last<MOVE_INTERVAL){session.sampledOut++;return;}if(move)lastMove.set(event.pointerId,now);else lastMove.delete(event.pointerId);
append({kind:'pointer',event:event.type,pointerType:event.pointerType,pointerId:event.pointerId,isPrimary:event.isPrimary,buttons:event.buttons,button:event.button,pressure:event.pressure,width:event.width,height:event.height,x:event.clientX,y:event.clientY,eventTime:event.timeStamp,cancelable:event.cancelable,defaultPrevented:event.defaultPrevented,isTrusted:event.isTrusted,target:role});}
const pointerTypes=['pointerdown','pointermove','pointerup','pointercancel','gotpointercapture','lostpointercapture'];
const touchTypes=['touchstart','touchmove','touchend','touchcancel'];
function pointerHandler(event){
 const role=targetRole(event.target);rawPointer(event,role);
 if(event.type==='gotpointercapture'||event.type==='lostpointercapture')return;
 const before=engine.active?.id,inSquare=role==='square';
 if(inSquare||event.pointerId===before){if(event.cancelable)event.preventDefault();}
 let samples=[];if(event.type==='pointermove'&&event.pointerId===before){try{samples=Array.from(event.getCoalescedEvents?.()||[]).filter(p=>p.timeStamp<=event.timeStamp).sort((a,b)=>a.timeStamp-b.timeStamp).slice(-64);}catch{}}
 engine.handle(event,inSquare,performance.now(),samples);
}
function touchHandler(event){
 const now=performance.now(),role=targetRole(event.target),touches=Array.from(event.changedTouches||[]);
 const before=event.defaultPrevented,inSquare=role==='square';
 const hasActive=touches.some(t=>t.identifier===engine.active?.id);
 // Cancel only writing gestures. The background remains passive in all modes.
 if((inSquare||hasActive)&&event.cancelable&&['touchstart','touchmove'].includes(event.type))event.preventDefault();
 if(recording){session.received.touchEvents++;session.received.stylusTouches+=touches.filter(t=>t.touchType==='stylus').length;if(event.type==='touchcancel')session.received.cancel++;
  if(event.type!=='touchmove'||now-lastTouchMove>=MOVE_INTERVAL){if(event.type==='touchmove')lastTouchMove=now;append({kind:'touch',event:event.type,target:role,totalTouches:event.touches.length,cancelable:event.cancelable,defaultPreventedBefore:before,defaultPreventedAfter:event.defaultPrevented,appCancellation:(inSquare||hasActive)&&['touchstart','touchmove'].includes(event.type)?'writing-gesture':null,changed:touches.map(t=>({id:t.identifier,type:t.touchType||'unavailable',force:t.force,x:t.clientX,y:t.clientY,radiusX:t.radiusX,radiusY:t.radiusY}))});}else session.sampledOut++;
 }
 const mapped={touchstart:'pointerdown',touchmove:'pointermove',touchend:'pointerup',touchcancel:'pointercancel'}[event.type];
 // Process every changed contact by identifier, never just changedTouches[0].
 // A stylus starts first if a finger and stylus arrive in the same batch.
 const ordered=event.type==='touchstart'?[...touches].sort((a,b)=>(b.touchType==='stylus')-(a.touchType==='stylus')):touches;
 for(const t of ordered){const end=event.type==='touchend'||event.type==='touchcancel';engine.handle({type:mapped,inputSource:'touch',pointerId:t.identifier,pointerType:t.touchType==='stylus'?'pen':'touch',button:0,buttons:end?0:1,pressure:end?0:(Number.isFinite(t.force)?t.force:0),clientX:t.clientX,clientY:t.clientY,timeStamp:event.timeStamp},inSquare,now);}
}
function bindFamily(family){
 if(boundFamily===family)return;
 if(boundFamily==='pointer')for(const type of pointerTypes)document.removeEventListener(type,pointerHandler,true);
 if(boundFamily==='touch')for(const type of touchTypes)document.removeEventListener(type,touchHandler,true);
 if(family==='pointer')for(const type of pointerTypes)document.addEventListener(type,pointerHandler,{capture:true,passive:false});
 if(family==='touch')for(const type of touchTypes)document.addEventListener(type,touchHandler,{capture:true,passive:false});
 boundFamily=family;
}
function update(){if(!session)return;const elapsed=performance.now()-started;if(recording){const next=Math.min(4,Math.floor(elapsed/6000));if(next!==phase){phase=next;append({kind:'phase',instruction:phases[phase]});$('instruction').textContent=(phase+1)+'/5　'+phases[phase]+(phase===3&&session.options.penOnly?'（専用設定では指は無効）':'');}$('elapsed').textContent=(Math.min(elapsed,DURATION)/1000).toFixed(1)+' / 30秒';}
$('penCount').textContent=session.options.eventFamily==='pointer'?(session.received.pointer.pen||0):'—';$('touchCount').textContent=session.options.eventFamily==='pointer'?(session.received.pointer.touch||0):'—';$('stylusCount').textContent=session.options.eventFamily==='touch'?session.received.stylusTouches:'—';$('cancelCount').textContent=session.received.cancel;
if(recording&&elapsed>=DURATION)stop('time-limit');}
function locked(value){$('start').disabled=value;$('stop').disabled=!value;$('preset').disabled=value;$('input').disabled=value;$('save').disabled=value||!session;}
function start(){if(recording)return;configure();engine.cancel('new-recording',null,performance.now());engine.lastPen=-Infinity;engine.decisions={};strokes=[];current=null;ctx.clearRect(0,0,transform.width,transform.height);phase=-1;seq=0;lastMove.clear();lastTouchMove=-Infinity;started=performance.now();
session={format:'monji-pen-diagnostic',version:VERSION,startedAt:new Date().toISOString(),options:options(),observedEventFamilies:[boundFamily],environment:{userAgent:navigator.userAgent,platform:navigator.platform,maxTouchPoints:navigator.maxTouchPoints,pointerEvents:'PointerEvent' in window,touchEvents:'TouchEvent' in window,coalescedEvents:typeof window.PointerEvent?.prototype?.getCoalescedEvents==='function',viewport:{width:innerWidth,height:innerHeight},screen:{width:screen.width,height:screen.height},dpr:devicePixelRatio,protocol:location.protocol,canvasRect:JSON.parse(JSON.stringify(canvas.getBoundingClientRect().toJSON?.()||{width:transform.width,height:transform.height}))},sampling:{moveIntervalMs:MOVE_INTERVAL,eventLimit:LIMIT},received:{pointer:{},touchEvents:0,stylusTouches:0,cancel:0},sampledOut:0,dropped:0,events:[]};
recording=true;locked(true);$('status').textContent='● 記録中';$('result').textContent='手順に沿って試してください。途中停止もできます。';append({kind:'start'});update();timer=setInterval(update,250);}
function stop(reason){if(!recording)return;engine.cancel('recording-stop',null,performance.now());append({kind:'stop',reason});session.durationMs=Math.round(performance.now()-started);session.endedAt=new Date().toISOString();session.stopReason=reason;session.decisions={...engine.decisions};recording=false;clearInterval(timer);timer=null;locked(false);update();$('status').textContent='記録が終わりました';$('instruction').textContent='「診断を保存」でファイルを保存してください。';$('result').textContent='この記録だけでは原因を自動確定しません。保存ファイルを送ってください。';}
$('start').onclick=start;$('stop').onclick=()=>stop('manual');$('preset').onchange=configure;$('input').onchange=configure;
$('clear').onclick=()=>{engine.cancel('clear-ink',null,performance.now());strokes=[];current=null;ctx.clearRect(0,0,transform.width,transform.height);append({kind:'clear-ink'});};
$('save').onclick=()=>{if(!session||recording)return;const url=URL.createObjectURL(new Blob([JSON.stringify(session,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='pen-diagnostic-'+session.options.preset+'-'+session.options.input+'-'+session.startedAt.replace(/[:.]/g,'-')+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);};
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop('page-hidden');});window.addEventListener('pagehide',()=>stop('pagehide'));
new ResizeObserver(resize).observe(canvas);configure();resize();
})();
