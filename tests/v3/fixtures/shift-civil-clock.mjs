// Shift only civil time. Keep performance timers and native idle budgets
// so the real index maintainer can run before assertions.
export async function shiftCivilClock(page,instant){
 await page.addInitScript(iso=>{
  const Real=Date,offset=Real.parse(iso)-Real.now(),now=()=>Real.now()+offset;
  window.Date=new Proxy(Real,{
   construct:(Ctor,args,newTarget)=>Reflect.construct(Ctor,args.length?args:[now()],newTarget),
   apply:()=>new Real(now()).toString(),
   get:(Ctor,key)=>key==='now'?now:Reflect.get(Ctor,key)
  });
 },instant);
}
