// Separate durable local intake; never writes domain rows from the CLI.
use rusqlite::{Connection,OptionalExtension,params,TransactionBehavior};
use serde_json::{Value,json};
use uuid::Uuid;
type Res<T>=Result<T,String>;
fn err(e:impl std::fmt::Display)->String{e.to_string()}
fn id(v:&str)->bool{Uuid::parse_str(v).is_ok_and(|u|u.to_string()==v)}
pub fn schema(c:&Connection)->Res<()>{
 c.execute_batch("CREATE TABLE IF NOT EXISTS v3_cli_binding(slot INTEGER PRIMARY KEY CHECK(slot=1),owner TEXT NOT NULL,scope TEXT NOT NULL,list_id TEXT NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS v3_cli_intake(owner TEXT NOT NULL,scope TEXT NOT NULL,id TEXT NOT NULL,list_id TEXT NOT NULL,title TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN('received','saved')),PRIMARY KEY(owner,scope,id)) STRICT;").map_err(err)
}
fn bound(c:&Connection)->Res<Option<(String,String,String)>>{c.query_row("SELECT owner,scope,list_id FROM v3_cli_binding WHERE slot=1",[],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional().map_err(err)}
fn read_record(c:&Connection,owner:&str,scope:&str,key:&str)->Res<Option<Value>>{
 let image=crate::v3_storage::active_image(c,owner,scope)?;
 let key=crate::v3_storage::image_key(key,image.as_deref());
 let raw:Option<String>=c.query_row("SELECT body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key=?3",params![owner,scope,key],|r|r.get(0)).optional().map_err(err)?;
 raw.map(|s|serde_json::from_str(&s).map_err(err)).transpose()
}
pub fn binding(c:&mut Connection,owner:&str,scope:&str,list:Option<&str>,change:bool)->Res<Value>{
 let tx=c.transaction_with_behavior(TransactionBehavior::Immediate).map_err(err)?;
 if change{
  if let Some(l)=list{
   if !id(l)||read_record(&tx,owner,scope,&format!("view:{l}"))?.is_none_or(|r|r["kind"]!="list"||r["id"]!=l){return Err("invalid V3 list".into())}
   tx.execute("INSERT INTO v3_cli_binding VALUES(1,?1,?2,?3) ON CONFLICT(slot) DO UPDATE SET owner=excluded.owner,scope=excluded.scope,list_id=excluded.list_id",params![owner,scope,l]).map_err(err)?;
  }else{tx.execute("DELETE FROM v3_cli_binding WHERE owner=?1 AND scope=?2",params![owner,scope]).map_err(err)?;}
 }
 let current=bound(&tx)?.filter(|(o,s,_)|o==owner&&s==scope);
 tx.commit().map_err(err)?;Ok(json!({"listId":current.map(|(_,_,l)|l)}))
}
pub fn pending(c:&Connection,owner:&str,scope:&str)->Res<Option<Value>>{
 if bound(c)?.is_none_or(|(o,s,_)|o!=owner||s!=scope){return Ok(None)}
 c.query_row("SELECT id,list_id,title FROM v3_cli_intake WHERE owner=?1 AND scope=?2 AND status='received' ORDER BY rowid LIMIT 1",params![owner,scope],|r|Ok(json!({"requestId":r.get::<_,String>(0)?,"listId":r.get::<_,String>(1)?,"title":r.get::<_,String>(2)?}))).optional().map_err(err)
}
pub fn acknowledge(c:&mut Connection,owner:&str,scope:&str,request:&str)->Res<()>{
 if !id(request){return Err("invalid request ID".into())}
 let tx=c.transaction_with_behavior(TransactionBehavior::Immediate).map_err(err)?;
 if bound(&tx)?.is_none_or(|(o,s,_)|o!=owner||s!=scope){return Err("V3 CLI not bound to this session".into())}
 let row:Option<(String,String)>=tx.query_row("SELECT list_id,title FROM v3_cli_intake WHERE owner=?1 AND scope=?2 AND id=?3",params![owner,scope,request],|r|Ok((r.get(0)?,r.get(1)?))).optional().map_err(err)?;
 let (list,title)=row.ok_or("unknown intake")?;
 let evidence=read_record(&tx,owner,scope,&format!("identity:{request}"))?.ok_or("no durable capture identity")?;
 let operation=&evidence["operation"];let scope_value:Vec<String>=serde_json::from_str(scope).map_err(err)?;
 if scope_value.len()!=3||evidence["source"]!="capture"||operation["operationId"]!=request||operation["workspaceId"]!=scope_value[0]||operation["deviceId"]!=scope_value[1]||operation["generation"]!=scope_value[2]||operation["command"]!=json!({"type":"task.create","id":request,"listId":list,"title":title,"notes":"","priority":0}){return Err("capture evidence mismatch".into())}
 tx.execute("UPDATE v3_cli_intake SET status='saved' WHERE owner=?1 AND scope=?2 AND id=?3",params![owner,scope,request]).map_err(err)?;
 tx.commit().map_err(err)
}
fn status(c:&Connection,owner:&str,scope:&str,request:&str)->Res<Value>{
 let (state,list): (String,String)=c.query_row("SELECT status,list_id FROM v3_cli_intake WHERE owner=?1 AND scope=?2 AND id=?3",params![owner,scope,request],|r|Ok((r.get(0)?,r.get(1)?))).map_err(|_|"request not found in bound V3 workspace")?;
 let evidence=read_record(c,owner,scope,&format!("finished:{request}"))?;
 let pending=read_record(c,owner,scope,&format!("identity:{request}"))?.and_then(|r|r["sequence"].as_str().map(str::to_owned));
 let outbox=match pending{Some(s)=>read_record(c,owner,scope,&format!("outbox:{s:0>19}"))?,None=>None};
 let sync=if evidence.as_ref().is_some_and(|r|r["status"]=="accepted"){"confirmed"}else if evidence.is_some()||outbox.as_ref().is_some_and(|r|!r["blocked"].is_null()||!r["receipt"].is_null()&&r["receipt"]["status"]!="accepted")||read_record(c,owner,scope,&format!("conflict:{request}"))?.is_some(){"conflict"}else{"not_confirmed"};
 Ok(json!({"request_id":request,"status":state,"list_id":list,"sync_status":sync}))
}
pub fn enqueue(c:&mut Connection,request:&str,title:&str)->Res<Value>{
 let title=title.trim();
 if !id(request)||title.is_empty()||title.chars().count()>1000||title.contains('\0'){return Err("invalid V3 capture request".into())}
 let tx=c.transaction_with_behavior(TransactionBehavior::Immediate).map_err(err)?;
 let (owner,scope,list)=bound(&tx)?.ok_or("enable V3 CLI intake in TODO first")?;
 let existing:Option<(String,String)>=tx.query_row("SELECT list_id,title FROM v3_cli_intake WHERE owner=?1 AND scope=?2 AND id=?3",params![owner,scope,request],|r|Ok((r.get(0)?,r.get(1)?))).optional().map_err(err)?;
 if let Some((l,t))=existing{if l!=list||t!=title{return Err("request UUID already used with different content".into())}}
 else{
  if read_record(&tx,&owner,&scope,&format!("identity:{request}"))?.is_some()||read_record(&tx,&owner,&scope,&format!("view:{request}"))?.is_some(){return Err("request identity already reserved".into())}
  if tx.query_row("SELECT EXISTS(SELECT 1 FROM v3_cli_intake WHERE owner=?1 AND scope=?2 AND status='received')",params![owner,scope],|r|r.get::<_,bool>(0)).map_err(err)?{return Err("another V3 intake is pending".into())}
  tx.execute("INSERT INTO v3_cli_intake VALUES(?1,?2,?3,?4,?5,'received')",params![owner,scope,request,list,title]).map_err(err)?;
 }
 let result=status(&tx,&owner,&scope,request)?;tx.commit().map_err(err)?;Ok(result)
}
pub fn command(c:&mut Connection,args:&[String])->Res<Value>{
 let ready:bool=c.query_row("SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='v3_cli_binding')",[],|r|r.get(0)).map_err(err)?;
 if !ready{return Err("open an updated V3 app first".into())}
 match args.first().map(String::as_str){
  Some("doctor") if args.len()==1=>Ok(json!({"bound":bound(c)?.is_some(),"data_layer":"v3"})),
  Some("unbind") if args.len()==1=>{c.execute("DELETE FROM v3_cli_binding",[]).map_err(err)?;Ok(json!({"bound":false}))},
  Some("status") if args.len()==2=>{let (o,s,_)=bound(c)?.ok_or("no V3 CLI binding")?;if !id(&args[1]){return Err("invalid request ID".into())}status(c,&o,&s,&args[1])},
  Some("add") if args.len()==4&&args[2]=="--request-id"=>enqueue(c,&args[3],&args[1]),
  Some("add") if args.len()==2=>enqueue(c,&Uuid::new_v4().to_string(),&args[1]),
  _=>Err("V3 CLI: v3 doctor | v3 add TITLE [--request-id UUID] | v3 status UUID | v3 unbind".into())
 }
}
#[cfg(test)]mod tests{
 use super::*;
 #[test]fn v3_cli_binds_only_the_active_projection_and_keeps_identity_shared(){
  let mut c=Connection::open_in_memory().unwrap();crate::v3_storage::schema(&c).unwrap();
  let o="10000000-0000-4000-8000-000000000001";let w="10000000-0000-4000-8000-000000000002";let d="10000000-0000-4000-8000-000000000003";
  let old="10000000-0000-4000-8000-000000000004";let new="10000000-0000-4000-8000-000000000005";let image="10000000-0000-4000-8000-000000000006";let r="10000000-0000-4000-8000-000000000007";let s=json!([w,d,"1"]).to_string();
  c.execute("INSERT INTO v3_local_heads VALUES(?1,?2,1)",params![o,s]).unwrap();
  for (key,body) in [(format!("view:{old}"),json!({"kind":"list","id":old})),(format!("image:{image}:view:{new}"),json!({"kind":"list","id":new})),(format!("identity:{r}"),json!(true))]{
   c.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4)",params![o,s,key,body.to_string()]).unwrap();
  }
  assert!(binding(&mut c,o,&s,Some(new),true).is_err());
  c.execute("INSERT INTO v3_local_records VALUES(?1,?2,'image-active',?3)",params![o,s,json!(image).to_string()]).unwrap();
  assert!(binding(&mut c,o,&s,Some(old),true).is_err());
  binding(&mut c,o,&s,Some(new),true).unwrap();
  assert!(enqueue(&mut c,r,"Reserved").is_err());
 }
 #[test]fn v3_cli_is_scoped_and_ack_requires_exact_capture(){
  let mut c=Connection::open_in_memory().unwrap();crate::v3_storage::schema(&c).unwrap();schema(&c).unwrap();
  let o="10000000-0000-4000-8000-000000000001";let w="10000000-0000-4000-8000-000000000002";let d="10000000-0000-4000-8000-000000000003";let l="10000000-0000-4000-8000-000000000004";let r="10000000-0000-4000-8000-000000000005";let s=json!([w,d,"1"]).to_string();
  assert!(enqueue(&mut c,r,"Task").is_err());
  c.execute("INSERT INTO v3_local_heads VALUES(?1,?2,1)",params![o,s]).unwrap();
  c.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4)",params![o,s,format!("view:{l}"),json!({"kind":"list","id":l}).to_string()]).unwrap();
  binding(&mut c,o,&s,Some(l),true).unwrap();assert_eq!(enqueue(&mut c,r,"Task").unwrap()["status"],"received");
  assert!(enqueue(&mut c,r,"Changed").is_err());assert!(acknowledge(&mut c,o,&s,r).is_err());assert!(pending(&c,d,&s).unwrap().is_none());
  let evidence=json!({"source":"capture","operation":{"operationId":r,"workspaceId":w,"deviceId":d,"generation":"1","command":{"type":"task.create","id":r,"listId":l,"title":"Task","notes":"","priority":0}}});
  c.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4)",params![o,s,format!("identity:{r}"),evidence.to_string()]).unwrap();
  acknowledge(&mut c,o,&s,r).unwrap();assert_eq!(enqueue(&mut c,r,"Task").unwrap()["status"],"saved");
  assert!(pending(&c,o,&s).unwrap().is_none());binding(&mut c,o,&s,None,true).unwrap();assert!(enqueue(&mut c,r,"Task").is_err());
 }
}
