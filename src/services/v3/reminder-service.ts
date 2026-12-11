import type {V3Application} from './web-session.ts';
type Candidate=Awaited<ReturnType<V3Application['reminderPage']>>['rows'][number];
export function startV3Reminders(app:Pick<V3Application,'reminderPage'|'deliverReminder'>,send:(c:Candidate)=>Promise<void>,report:(e:string)=>void,interval=30000,now=Date.now){
 let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,work:Promise<void>|undefined,after:string|undefined;
 const tick=()=>{
  if(stopped)return;
  work=(async()=>{
   try{
    const page=await app.reminderPage(now(),after);
    for(const c of page.rows){if(stopped)break;try{await app.deliverReminder(c.reminder.id,c.identity,send)}catch(e){if(!stopped)report(String(e))}}
    after=page.next??undefined;
   }catch(e){if(!stopped)report(String(e));after=undefined}
  })().finally(()=>{if(!stopped)timer=setTimeout(tick,after?100:interval)});
 };
 tick();
 return {async close(){stopped=true;clearTimeout(timer);await work}};
}

type HabitCandidate=Awaited<ReturnType<V3Application['habitReminderPage']>>['rows'][number];
export function startV3HabitReminders(app:Pick<V3Application,'habitReminderPage'|'deliverHabitReminder'>,send:(c:HabitCandidate)=>Promise<void>,report:(e:string)=>void,interval=30000,now=Date.now){
 let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,work:Promise<void>|undefined,after:string|undefined;
 const tick=()=>{
  if(stopped)return;
  work=(async()=>{
   try{
    const page=await app.habitReminderPage(now(),after);
    for(const c of page.rows){if(stopped)break;try{await app.deliverHabitReminder(c.habit.id,c.identity,send)}catch(e){if(!stopped)report(String(e))}}
    after=page.next??undefined;
   }catch(e){if(!stopped)report(String(e));after=undefined}
  })().finally(()=>{if(!stopped)timer=setTimeout(tick,after?100:interval)});
 };
 tick();return {async close(){stopped=true;clearTimeout(timer);await work}};
}

type FollowupCandidate=Awaited<ReturnType<V3Application['followupPage']>>['rows'][number];
export function startV3Followups(app:Pick<V3Application,'followupPage'|'deliverFollowup'>,send:(c:FollowupCandidate)=>Promise<void>,report:(e:string)=>void,interval=30000,now=Date.now){
 let stopped=false,timer:ReturnType<typeof setTimeout>|undefined,work:Promise<void>|undefined,after:string|undefined;
 const tick=()=>{
  if(stopped)return;
  work=(async()=>{
   try{
    const page=await app.followupPage(now(),after);
    for(const c of page.rows){if(stopped)break;try{await app.deliverFollowup(c.task.id,c.identity,send)}catch(e){if(!stopped)report(String(e))}}
    after=page.next??undefined;
   }catch(e){if(!stopped)report(String(e));after=undefined}
  })().finally(()=>{if(!stopped)timer=setTimeout(tick,after?100:interval)});
 };
 tick();return {async close(){stopped=true;clearTimeout(timer);await work}};
}
