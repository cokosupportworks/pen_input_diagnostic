(function(root){
'use strict';
class PenDiagnostic {
 constructor(options={}){this.options={penOnly:false,earlyEnd:false,...options};this.active=null;this.lastPen=-Infinity;this.decisions={};this.callbacks={};}
 configure(options){this.options={...this.options,...options};}
 decision(action,reason,event,extra={}){this.decisions[action]=(this.decisions[action]||0)+1;this.callbacks.log?.({action,reason,pointerId:event?.pointerId,pointerType:event?.pointerType,inputSource:event?.inputSource||'pointer',...extra});}
 cancel(reason,event,now){if(!this.active)return;const old=this.active;this.active=null;if(old.type==='pen')this.lastPen=now;this.callbacks.cancel?.(old,reason);this.decision('cancel',reason,event,{activeId:old.id,activeType:old.type});}
 handle(event,inSquare,now,samples=[]){
  const type=event.pointerType||'touch';
  if(event.type==='pointerdown'){
   if(!inSquare)return this.decision('ignore','outside-square',event);
   if(this.options.penOnly&&type==='touch')return this.decision('reject','pen-only',event);
   if(type==='mouse'&&event.button!==0)return this.decision('reject','mouse-button',event);
   if(this.active){if(type==='pen'&&this.active.type==='touch')this.cancel('pen-takes-priority',event,now);else return this.decision('reject','another-pointer-active',event,{activeId:this.active.id,activeType:this.active.type});}
   if(type==='touch'&&now-this.lastPen<350)return this.decision('reject','recent-pen-350ms',event);
   this.active={id:event.pointerId,type,hadContact:type==='pen'&&(event.buttons===1||event.pressure>0)};
   this.decision('accept','stroke-start',event);this.callbacks.begin?.(event);return;
  }
  if(!this.active||event.pointerId!==this.active.id)return;
  if(event.type==='pointercancel'){this.cancel(event.inputSource==='touch'?'browser-touchcancel':'browser-pointercancel',event,now);return;}
  if(event.type==='pointermove'){
   const hover=this.active.type==='pen'&&event.buttons===0&&event.pressure===0;
   const batchContact=samples.some(p=>p.buttons===1||p.pressure>0);
   if(this.options.earlyEnd&&hover&&!batchContact&&this.active.hadContact){this.finish(event,now,false,'zero-contact-early-end');return;}
   if(this.active.type==='pen'&&(event.buttons===1||event.pressure>0||batchContact))this.active.hadContact=true;
   if(!hover){this.callbacks.points?.([...samples,event]);this.decision('draw','stroke-move',event);}
   else this.decision('hold','zero-contact-move',event);
  }
  if(event.type==='pointerup')this.finish(event,now,true,'pointerup');
 }
 finish(event,now,includeEnd,reason){const active=this.active;if(!active)return;if(includeEnd)this.callbacks.points?.([event]);this.active=null;if(active.type==='pen')this.lastPen=now;this.callbacks.end?.(active);this.decision('finish',reason,event);}
}
root.PenDiagnostic=PenDiagnostic;if(typeof module!=='undefined')module.exports=PenDiagnostic;
})(globalThis);
