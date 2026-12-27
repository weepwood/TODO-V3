// Place the real destination past the exclusive 100-row catalog cursor.
// Leave it outside the pending batches so it supports normal task writes.
export async function manyLists(page){
 return page.evaluate(async()=>{
  const {app}=window.fixture;
  for(let i=0;i<100;i+=50){
   const rows=Array.from({length:50},(_,j)=>({type:'list.create',
    id:'c0000000-0000-4000-8000-'+String(i+j).padStart(12,'0'),name:'项目 '+String(i+j+1)}));
   await app.executeTransaction(rows,await app.catalogVersion());
  }
  const id='f0000000-0000-4000-8000-000000000001',name='项目 ABC 的归档';
  await app.execute({type:'list.create',id,name});
  const lists=await app.listCatalog('list',500);
  if(lists.findIndex(l=>l.id===id)<100)throw Error('missing paged destination');
  return {id,name};
 });
}
