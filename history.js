/* Observed contact history: cancellation never means a physical hand was lifted. */
(function(root){
'use strict';
class ContactHistory {
 constructor(){this.contacts=new Map();this.total=0;}
 observe(source,event,contacts,t,zone){
  const start=/down$|start$/.test(event),end=/up$|end$/.test(event),cancel=/cancel$/.test(event);
  for(const p of contacts){const key=source+':'+p.id;let c=this.contacts.get(key);
   if(start||!c){c={key,observation:++this.total,id:p.id,source,type:p.type||'unknown',startT:start?t:null,firstObservedT:t,startObserved:start,startZone:p.zone||zone,status:'observed',physicalContact:'unknown',maxReportedArea:0};this.contacts.set(key,c);}
   for(const name of ['x','y','force','radiusX','radiusY','width','height'])if(Number.isFinite(p[name]))c[name]=p[name];
   c.lastT=t;if(event!=='touchsnapshot')c.lastChangedT=t;c.zone=p.zone||zone;
   // This is a browser-reported geometric proxy, not measured palm area.
   const area=Number.isFinite(c.radiusX)&&Number.isFinite(c.radiusY)?Math.PI*c.radiusX*c.radiusY:Number.isFinite(c.width)&&Number.isFinite(c.height)?Math.PI*c.width*c.height/4:null;
   if(area!==null)c.maxReportedArea=Math.max(c.maxReportedArea,area);
   if(end){c.status='ended';c.endT=t;}else if(cancel){c.status='cancelled';c.endT=t;}else c.status='observed';
   if(this.contacts.size>192){const removable=[...this.contacts].find(([,v])=>v.status!=='observed');this.contacts.delete(removable?removable[0]:this.contacts.keys().next().value);}
  }
 }
 snapshot(t){
  const all=[...this.contacts.values()].filter(c=>c.type!=='pen'&&c.type!=='stylus'&&(c.status==='observed'||t-c.lastT<=10000)).sort((a,b)=>(a.startT??a.firstObservedT)-(b.startT??b.firstObservedT));
  return {windowStartT:Math.max(0,t-10000),physicalContactIsUnknown:true,totalRelevantContacts:all.length,truncated:all.length>32,contacts:all.slice(-32).map(c=>({...c,ageMs:c.startT===null?null:t-c.startT,msSinceLastNotification:t-c.lastT}))};
 }
}
root.ContactHistory=ContactHistory;if(typeof module!=='undefined')module.exports=ContactHistory;
})(globalThis);
