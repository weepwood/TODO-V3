// V3 local record transaction substrate. No access to V2 tables.
use rusqlite::{Connection,OptionalExtension,params,TransactionBehavior};
use serde::{Deserialize,Serialize};
use std::collections::HashSet;
type Result<T>=std::result::Result<T,String>;
fn err(e:impl std::fmt::Display)->String{e.to_string()}
#[derive(Serialize,Deserialize,Debug)]
pub struct Snapshot{pub version:String,pub rows:Vec<(String,String)>}
#[derive(Deserialize,Serialize,Debug)]
pub struct Write{pub key:String,pub body:Option<String>}
#[derive(Deserialize,Debug)]
#[serde(tag="action",rename_all="lowercase",deny_unknown_fields)]
pub enum Bulk{Append{id:String,offset:u32,total:u32},Finish{id:String},Abort{id:String}}
const BULK_COUNT:u32=1_000_000;
const CHUNK_COUNT:usize=2000;
const CHUNK_BYTES:usize=8_000_000;
const BULK_BYTES:i64=512_000_000;

pub(super) fn validate_scope(scope:&str)->Result<()>{
 let v:Vec<String>=serde_json::from_str(scope).map_err(err)?;
 if v.len()!=3||v[..2].iter().any(|x|uuid::Uuid::parse_str(x).map(|u|u.to_string()!=*x).unwrap_or(true))||v[2].parse::<i64>().ok().filter(|x|*x>0).map(|x|x.to_string())!=Some(v[2].clone()){return Err("invalid V3 scope".into())} Ok(())
}
fn key(k:&str)->bool{!k.is_empty()&&k.len()<=200&&k.bytes().all(|b|b.is_ascii_alphanumeric()||b==b':'||b==b'-')}
pub fn schema(c:&Connection)->Result<()>{
 c.execute_batch("CREATE TABLE IF NOT EXISTS v3_local_heads(owner TEXT NOT NULL,scope TEXT NOT NULL,version INTEGER NOT NULL CHECK(version>=0),PRIMARY KEY(owner,scope)) STRICT;
 CREATE TABLE IF NOT EXISTS v3_local_records(owner TEXT NOT NULL,scope TEXT NOT NULL,key TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(owner,scope,key),FOREIGN KEY(owner,scope) REFERENCES v3_local_heads(owner,scope)) STRICT;
 CREATE TABLE IF NOT EXISTS v3_account_bindings(owner TEXT NOT NULL,endpoint TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(owner,endpoint)) STRICT;
 CREATE TABLE IF NOT EXISTS v3_binding_archive(owner TEXT NOT NULL,endpoint TEXT NOT NULL,device_id TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),PRIMARY KEY(owner,endpoint,device_id)) STRICT;
 CREATE TEMP TABLE IF NOT EXISTS v3_bulk_heads(owner TEXT NOT NULL,scope TEXT NOT NULL,id TEXT NOT NULL,expected TEXT NOT NULL,total INTEGER NOT NULL,staged INTEGER NOT NULL,bytes INTEGER NOT NULL,PRIMARY KEY(owner,scope)) STRICT;
 CREATE TEMP TABLE IF NOT EXISTS v3_bulk_records(owner TEXT NOT NULL,scope TEXT NOT NULL,key TEXT NOT NULL,body TEXT,PRIMARY KEY(owner,scope,key)) STRICT;").map_err(err)?;crate::v3_cli::schema(c)
}
// Bindings are durable outside the WebView storage; never replace an
// installation identity merely because the WebView cache was cleared.
#[derive(Deserialize,PartialEq,Debug)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct AccountBinding{owner:String,endpoint:String,device_id:String,scope:Option<BindingScope>}
#[derive(Deserialize,PartialEq,Debug)]
#[serde(rename_all="camelCase",deny_unknown_fields)]
struct BindingScope{workspace_id:String,device_id:String,generation:String}
fn canonical_uuid(v:&str)->bool{uuid::Uuid::parse_str(v).map(|u|u.to_string()==v).unwrap_or(false)}
fn parse_binding(body:&str,owner:&str,endpoint:&str)->Result<AccountBinding>{
 if body.len()>4096{return Err("V3 binding too large".into())}
 let json:serde_json::Value=serde_json::from_str(body).map_err(err)?;
 if !json.as_object().is_some_and(|o|o.len()==4&&o.contains_key("scope")){return Err("invalid V3 binding fields".into())}
 let v:AccountBinding=serde_json::from_value(json).map_err(err)?;
 if v.owner!=owner||v.endpoint!=endpoint||!canonical_uuid(&v.device_id){return Err("invalid V3 binding".into())}
 if let Some(s)=&v.scope{
  if s.device_id!=v.device_id||!canonical_uuid(&s.workspace_id)||s.generation.parse::<i64>().ok().filter(|g|*g>0).map(|g|g.to_string())!=Some(s.generation.clone()){return Err("invalid V3 binding scope".into())}
 }
 Ok(v)
}
pub fn account_binding(c:&mut Connection,owner:&str,endpoint:&str,body:Option<&str>)->Result<Option<String>>{
 if !canonical_uuid(owner)||endpoint.len()>2048||!endpoint.starts_with("https://")||endpoint.chars().any(|c|c=='\r'||c=='\n'||c=='\0'){return Err("invalid V3 binding address".into())}
 let tx=c.transaction_with_behavior(TransactionBehavior::Immediate).map_err(err)?;
 let old:Option<String>=tx.query_row("SELECT body FROM v3_account_bindings WHERE owner=?1 AND endpoint=?2",params![owner,endpoint],|r|r.get(0)).optional().map_err(err)?;
 let prior=old.as_ref().map(|b|parse_binding(b,owner,endpoint)).transpose()?;
 if let Some(body)=body{
  let next=parse_binding(body,owner,endpoint)?;
  if let Some(p)=prior{
   if p.device_id!=next.device_id||p.scope.is_some()&&p.scope!=next.scope{return Err("V3 account binding already established".into())}
  }else if next.scope.is_some(){return Err("V3 device identity must be reserved first".into())}
  tx.execute("INSERT INTO v3_account_bindings VALUES(?1,?2,?3) ON CONFLICT(owner,endpoint) DO UPDATE SET body=excluded.body",params![owner,endpoint,body]).map_err(err)?;
  tx.commit().map_err(err)?;return Ok(Some(body.into()))
 }
 tx.commit().map_err(err)?;Ok(old)
}
pub fn rotate_binding(c:&mut Connection,owner:&str,endpoint:&str,expected:&str,next:&str)->Result<()>{
 let a=parse_binding(expected,owner,endpoint)?;let b=parse_binding(next,owner,endpoint)?;
 if a.scope.is_none()||b.scope.is_some()||a.device_id==b.device_id{return Err("invalid binding rotation".into())}
 let tx=c.transaction_with_behavior(TransactionBehavior::Immediate).map_err(err)?;
 let raw:Option<String>=tx.query_row("SELECT body FROM v3_account_bindings WHERE owner=?1 AND endpoint=?2",params![owner,endpoint],|r|r.get(0)).optional().map_err(err)?;
 if raw.as_deref()!=Some(expected){return Err("account binding changed".into())}
 let old=a.scope.as_ref().unwrap();let scope=serde_json::json!([old.workspace_id,old.device_id,old.generation]).to_string();
 let meta:Option<String>=tx.query_row("SELECT body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key='meta'",params![owner,scope],|r|r.get(0)).optional().map_err(err)?;
 let m:serde_json::Value=serde_json::from_str(&meta.ok_or("old workspace not initialized")?).map_err(err)?;
 if tx.query_row("SELECT EXISTS(SELECT 1 FROM v3_cli_intake WHERE owner=?1 AND scope=?2 AND status='received')",params![owner,scope],|r|r.get::<_,bool>(0)).map_err(err)?||m["pendingCount"].as_u64()!=Some(0)||tx.query_row("SELECT EXISTS(SELECT 1 FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key LIKE 'conflict:%')",params![owner,scope],|r|r.get::<_,bool>(0)).map_err(err)?{return Err("old workspace has unresolved operations".into())}
 tx.execute("DELETE FROM v3_cli_binding WHERE owner=?1 AND scope=?2",params![owner,scope]).map_err(err)?;
 tx.execute("INSERT INTO v3_binding_archive VALUES(?1,?2,?3,?4)",params![owner,endpoint,a.device_id,expected]).map_err(err)?;
 tx.execute("UPDATE v3_account_bindings SET body=?3 WHERE owner=?1 AND endpoint=?2",params![owner,endpoint,next]).map_err(err)?;
 tx.commit().map_err(err)
}
// The logical image pointer and shared metadata are committed together.
// Direct native readers must never read the retired flat or staged view.
pub(crate) fn active_image(c:&Connection,owner:&str,scope:&str)->Result<Option<String>>{
 let raw:Option<String>=c.query_row("SELECT body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key='image-active'",params![owner,scope],|r|r.get(0)).optional().map_err(err)?;
 raw.map(|body|{
  let id:String=serde_json::from_str(&body).map_err(err)?;
  if !canonical_uuid(&id){return Err("invalid active V3 image".into())}
  Ok(id)
 }).transpose()
}
pub(crate) fn image_key(key:&str,image:Option<&str>)->String{
 if let Some(id)=image{
  if ["confirmed:","confirmed-business:","view:","view-","wallet:"].iter().any(|p|key.starts_with(p)){return format!("image:{id}:{key}")}
 }
 key.to_owned()
}
pub fn due_notification(c:&Connection,owner:&str,scope:&str,id:&str,identity:&str,now:chrono::DateTime<chrono::Local>)->Result<Option<(String,String)>>{
 use chrono::{TimeZone,Local,LocalResult,Datelike};
 if !canonical_uuid(id)||identity.len()>1024{return Err("invalid reminder identity".into())}
 let image=active_image(c,owner,scope)?;
 let read=|id:&str|->Result<Option<serde_json::Value>>{
  let raw:Option<String>=c.query_row("SELECT body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key=?3",params![owner,scope,image_key(&format!("view:{id}"),image.as_deref())],|r|r.get(0)).optional().map_err(err)?;
  raw.map(|s|serde_json::from_str(&s).map_err(err)).transpose()
 };
 let Some(r)=read(id)? else{return Ok(None)};
 // Follow-up notifications are derived from the current pending task,
 // never from the caller's supplied title or outdated hold.
 if r["kind"]=="task"{
  let day=now.format("%Y-%m-%d").to_string();
  let expected:serde_json::Value=serde_json::from_str(identity).map_err(err)?;
  if r["id"]!=id||r["status"]!="pending"||r["executionHold"]["kind"]!="waiting"||r["executionHold"]["date"]!=day||expected!=serde_json::json!([id,"followup",day]){return Ok(None)}
  let Some(at)=chrono::NaiveDateTime::parse_from_str(&format!("{day}T09:00"),"%Y-%m-%dT%H:%M").ok().and_then(|d|match Local.from_local_datetime(&d){LocalResult::Single(d)=>Some(d.timestamp_millis()),_=>None}) else{return Ok(None)};
  if at>now.timestamp_millis(){return Ok(None)}
  let delivered:Option<String>=c.query_row("SELECT body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key=?3",params![owner,scope,format!("delivered-followup:{id}")],|row|row.get(0)).optional().map_err(err)?;
  if let Some(raw)=delivered{let prior:String=serde_json::from_str(&raw).map_err(err)?;if prior>=day{return Ok(None)}}
  let Some(title)=r["title"].as_str() else{return Ok(None)};
  return Ok(Some((expected.to_string(),format!("待跟进：{title}"))))
 }
 // Habit notifications use a daily identity rather than a mutable time.
 // The native boundary re-reads actual saved state in the active scope.
 if r["kind"]=="habit"{
  let day=now.format("%Y-%m-%d").to_string();
  let expected:serde_json::Value=serde_json::from_str(identity).map_err(err)?;
  if r["id"]!=id||expected!=serde_json::json!([id,"habit",day]){return Ok(None)}
  let Some(time)=r["reminderTime"].as_str() else{return Ok(None)};
  if time.len()!=5||time.as_bytes()[2]!=b':'{return Ok(None)}
  let state=|date:Option<&str>|->Option<&str>{
   if r["lifecycle"].is_null(){return r["archived"].as_bool().map(|b|if b{"archived"}else{"active"})}
   let changes=r["lifecycle"]["changes"].as_array()?;
   changes.iter().rev().find(|v|date.is_none_or(|d|v["from"].as_str().is_some_and(|f|f<=d))).map(|v|v["status"].as_str()).unwrap_or_else(||r["lifecycle"]["initial"].as_str())
  };
  if state(None)!=Some("active")||state(Some(&day))!=Some("active"){return Ok(None)}
  if !r["rhythm"].is_null(){
   let Some(versions)=r["rhythm"].as_array() else{return Ok(None)};
   if let Some(v)=versions.iter().rev().find(|v|v["from"].as_str().is_some_and(|f|f<=day.as_str())){
    if !v["days"].as_array().is_some_and(|days|days.iter().any(|d|d.as_u64()==Some(now.weekday().num_days_from_sunday() as u64))){return Ok(None)}
   }
  }
  let Some(at)=chrono::NaiveDateTime::parse_from_str(&format!("{day}T{time}"),"%Y-%m-%dT%H:%M").ok().and_then(|d|match Local.from_local_datetime(&d){LocalResult::Single(d)=>Some(d.timestamp_millis()),_=>None}) else{return Ok(None)};
  if at>now.timestamp_millis(){return Ok(None)}
  let raw:Option<String>=c.query_row("SELECT body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key=?3",params![owner,scope,image_key(&format!("view-business:checkin:{id}:{day}"),image.as_deref())],|row|row.get(0)).optional().map_err(err)?;
  let Some(target)=r["target"].as_u64().filter(|n|*n>0) else{return Ok(None)};
  if let Some(raw)=raw{
   let checkin_id:String=serde_json::from_str(&raw).map_err(err)?;if !canonical_uuid(&checkin_id){return Ok(None)}
   let Some(checkin)=read(&checkin_id)? else{return Ok(None)};
   if checkin["kind"]!="checkin"||checkin["id"]!=checkin_id||checkin["habitId"]!=id||checkin["day"]!=day{return Ok(None)}
   let Some(amount)=checkin["amount"].as_u64() else{return Ok(None)};
   if amount>=checkin["targetAtRecord"].as_u64().unwrap_or(target){return Ok(None)}
  }
  // Also honor the WebView high-water delivery day, including local clock rollback.
  let delivered:Option<String>=c.query_row("SELECT body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key=?3",params![owner,scope,format!("delivered-habit:{id}")],|row|row.get(0)).optional().map_err(err)?;
  if let Some(raw)=delivered{let prior:String=serde_json::from_str(&raw).map_err(err)?;if prior>=day{return Ok(None)}}
  let Some(name)=r["name"].as_str() else{return Ok(None)};
  return Ok(Some((expected.to_string(),format!("习惯提醒：{name}"))))
 }
 let when=&r["when"];
 let expected:serde_json::Value=serde_json::from_str(identity).map_err(err)?;
 if r["kind"]!="reminder"||r["id"]!=id||r["enabled"]!=true{return Ok(None)}
 let Some(task_id)=r["taskId"].as_str().filter(|s|canonical_uuid(s)) else{return Ok(None)};
 let Some(task)=read(task_id)? else{return Ok(None)};
 if task["kind"]!="task"||task["id"]!=task_id||task["status"]!="pending"{return Ok(None)}
 let resolve=|value:&serde_json::Value,unique:bool|->Option<i64>{match value["kind"].as_str(){
  Some("instant"|"zoned")=>value["timestamp"].as_str().and_then(|s|chrono::DateTime::parse_from_rfc3339(s).ok()).map(|d|d.timestamp_millis()),
  Some("floating")=>value["dateTime"].as_str().and_then(|s|chrono::NaiveDateTime::parse_from_str(s,"%Y-%m-%dT%H:%M").ok()).and_then(|d|match Local.from_local_datetime(&d){LocalResult::Single(d)=>Some(d.timestamp_millis()),LocalResult::Ambiguous(a,b) if !unique=>Some(a.min(b).timestamp_millis()),_=>None}),
  _=>None
 }};
 let at=if when["kind"]=="relative"{
  if !when.as_object().is_some_and(|v|v.len()==3){return Ok(None)}
  let Some(anchor)=when["anchor"].as_str().filter(|s|*s=="start"||*s=="deadline") else{return Ok(None)};
  let Some(minutes)=when["beforeMinutes"].as_u64().filter(|n|*n<=10080) else{return Ok(None)};
  let Some(at)=resolve(&task[anchor],true).and_then(|v|v.checked_sub(minutes as i64*60000)) else{return Ok(None)};
  if expected!=serde_json::json!([id,when,at]){return Ok(None)}
  Some(at)
 }else{
  if expected!=serde_json::json!([id,when]){return Ok(None)}
  resolve(when,false)
 };
 let Some(at)=at else{return Ok(None)};let clock=now.timestamp_millis();if at>clock||clock-at>86400000{return Ok(None)}
 let Some(title)=task["title"].as_str() else{return Ok(None)};
 Ok(Some((expected.to_string(),title.to_string())))
}
fn version(c:&Connection,owner:&str,scope:&str)->Result<i64>{
 c.query_row("SELECT version FROM v3_local_heads WHERE owner=?1 AND scope=?2",params![owner,scope],|r|r.get(0)).optional().map(|v|v.unwrap_or(0)).map_err(err)
}
pub fn read(c:&mut Connection,owner:&str,scope:&str,expected:Option<&str>,exact:Option<&str>,prefix:Option<&str>,after:Option<&str>,limit:Option<u32>)->Result<Snapshot>{
 validate_scope(scope)?;
 if exact.is_some()&&prefix.is_some()||exact.is_some_and(|k|!key(k))||prefix.is_some_and(|k|!key(k))||after.is_some_and(|a|!key(a)||!prefix.is_some_and(|p|a.starts_with(p)))||limit.is_some_and(|l|l==0||l>400_000){return Err("invalid V3 query".into())}
 let tx=c.transaction().map_err(err)?;let v=version(&tx,owner,scope)?.to_string();
 if expected.is_some_and(|e|e!=v){return Err("concurrent V3 modification".into())}
 let rows=if let Some(k)=exact{
  tx.query_row("SELECT key,body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key=?3",params![owner,scope,k],|r|Ok((r.get(0)?,r.get(1)?))).optional().map_err(err)?.into_iter().collect()
 }else if let Some(p)=prefix{
  let upper=format!("{p}~"); // protocol keys use only ASCII alphanumerics, colon, hyphen
  let query=if after.is_some(){"SELECT key,body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key>?3 AND key<?4 ORDER BY key LIMIT ?5"}else{"SELECT key,body FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key>=?3 AND key<?4 ORDER BY key LIMIT ?5"};
  let mut st=tx.prepare(query).map_err(err)?;
  let mapped=st.query_map(params![owner,scope,after.unwrap_or(p),upper,limit.map(i64::from).unwrap_or(-1)],|r|Ok((r.get(0)?,r.get(1)?))).map_err(err)?;
  mapped.collect::<rusqlite::Result<Vec<_>>>().map_err(err)?
 }else{Vec::new()};
 tx.commit().map_err(err)?;Ok(Snapshot{version:v,rows})
}
pub fn commit(c:&mut Connection,owner:&str,scope:&str,expected:&str,writes:&[Write])->Result<String>{
 validate_scope(scope)?;
 let mut seen=HashSet::new();let mut bytes=0usize;
 for w in writes{
  if !key(&w.key)||!seen.insert(&w.key){return Err("invalid V3 write key".into())}
  if let Some(body)=&w.body{
   bytes=bytes.checked_add(body.len()).ok_or("V3 write size overflow")?;
   if body.len()>2_000_000||bytes>128_000_000||serde_json::from_str::<serde_json::Value>(body).is_err(){return Err("invalid V3 record".into())}
  }
 }
 if writes.len()>400_000{return Err("V3 transaction too large".into())}
 let tx=c.transaction_with_behavior(TransactionBehavior::Immediate).map_err(err)?;
 let v=version(&tx,owner,scope)?;
 if expected!=v.to_string(){return Err("concurrent V3 modification".into())}
 if writes.is_empty(){tx.commit().map_err(err)?;return Ok(v.to_string())}
 let next=v.checked_add(1).ok_or("V3 version exhausted")?;
 tx.execute("INSERT INTO v3_local_heads VALUES(?1,?2,?3) ON CONFLICT(owner,scope) DO UPDATE SET version=excluded.version",params![owner,scope,next]).map_err(err)?;
 for w in writes{
  match &w.body{
   Some(body)=>{tx.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4) ON CONFLICT(owner,scope,key) DO UPDATE SET body=excluded.body",params![owner,scope,w.key,body]).map_err(err)?;},
   None=>{tx.execute("DELETE FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key=?3",params![owner,scope,w.key]).map_err(err)?;}
  }
 }
 tx.commit().map_err(err)?;Ok(next.to_string())
}
// Staged records are private to the native database connection, not visible
// through read(). Dropping the connection discards uncommitted staging.
// Each append is bounded; only finalization updates the durable live head.
fn clear_bulk(c:&Connection,owner:&str,scope:&str)->Result<()>{
 c.execute("DELETE FROM temp.v3_bulk_records WHERE owner=?1 AND scope=?2",params![owner,scope]).map_err(err)?;
 c.execute("DELETE FROM temp.v3_bulk_heads WHERE owner=?1 AND scope=?2",params![owner,scope]).map_err(err)?;Ok(())
}
pub fn bulk(c:&mut Connection,owner:&str,scope:&str,expected:&str,writes:&[Write],action:Bulk)->Result<String>{
 validate_scope(scope)?;
 let token=match &action{Bulk::Append{id,..}|Bulk::Finish{id}|Bulk::Abort{id}=>id};
 if uuid::Uuid::parse_str(token).map(|u|u.to_string()!=*token).unwrap_or(true){return Err("invalid V3 bulk identity".into())}
 if !matches!(&action,Bulk::Append{..})&&!writes.is_empty(){return Err("unexpected bulk writes".into())}
 let tx=c.transaction_with_behavior(TransactionBehavior::Immediate).map_err(err)?;
 if matches!(&action,Bulk::Abort{..}){
  let matches:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM temp.v3_bulk_heads WHERE owner=?1 AND scope=?2 AND id=?3)",params![owner,scope,token],|r|r.get(0)).map_err(err)?;
  if matches{clear_bulk(&tx,owner,scope)?}
  tx.commit().map_err(err)?;return Ok("aborted".into())
 }
 let v=version(&tx,owner,scope)?;
 if expected!=v.to_string(){return Err("concurrent V3 modification".into())}
 if let Bulk::Append{offset,total,..}=&action{
  if *total==0||*total>BULK_COUNT||writes.is_empty()||writes.len()>CHUNK_COUNT||(*offset as usize)+writes.len()>*total as usize{return Err("invalid V3 bulk chunk".into())}
  let mut bytes=0usize;
  for w in writes{
   if !key(&w.key){return Err("invalid V3 write key".into())}
   bytes=bytes.checked_add(w.key.len()).ok_or("V3 bulk size overflow")?;
   if let Some(body)=&w.body{
    bytes=bytes.checked_add(body.len()).ok_or("V3 bulk size overflow")?;
    if body.len()>2_000_000||serde_json::from_str::<serde_json::Value>(body).is_err(){return Err("invalid V3 record".into())}
   }
  }
  if bytes>CHUNK_BYTES{return Err("V3 bulk chunk too large".into())}
  if *offset==0{
   // A newly started transaction can supersede abandoned staging. The
   // previous token cannot finish or delete the replacement.
   clear_bulk(&tx,owner,scope)?;
   tx.execute("INSERT INTO temp.v3_bulk_heads VALUES(?1,?2,?3,?4,?5,0,0)",params![owner,scope,token,expected,total]).map_err(err)?;
  }
  let state:Option<(u32,u32,i64)>=tx.query_row("SELECT total,staged,bytes FROM temp.v3_bulk_heads WHERE owner=?1 AND scope=?2 AND id=?3 AND expected=?4",params![owner,scope,token,expected],|r|Ok((r.get(0)?,r.get(1)?,r.get(2)?))).optional().map_err(err)?;
  let Some((stored_total,staged,prior_bytes))=state else{return Err("V3 bulk stage lost".into())};
  if stored_total!=*total||staged!=*offset||prior_bytes+bytes as i64>BULK_BYTES{return Err("V3 bulk stage mismatch or size exceeded".into())}
  {
   let mut st=tx.prepare("INSERT INTO temp.v3_bulk_records VALUES(?1,?2,?3,?4)").map_err(err)?;
   for w in writes{st.execute(params![owner,scope,w.key,w.body]).map_err(err)?;}
  }
  tx.execute("UPDATE temp.v3_bulk_heads SET staged=staged+?3,bytes=bytes+?4 WHERE owner=?1 AND scope=?2",params![owner,scope,writes.len() as i64,bytes as i64]).map_err(err)?;
  tx.commit().map_err(err)?;return Ok("staged".into())
 }
 let ready:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM temp.v3_bulk_heads WHERE owner=?1 AND scope=?2 AND id=?3 AND expected=?4 AND total=staged AND total=(SELECT count(*) FROM temp.v3_bulk_records WHERE owner=?1 AND scope=?2))",params![owner,scope,token,expected],|r|r.get(0)).map_err(err)?;
 if !ready{return Err("incomplete V3 bulk stage".into())}
 let next=v.checked_add(1).ok_or("V3 version exhausted")?;
 tx.execute("INSERT INTO v3_local_heads VALUES(?1,?2,?3) ON CONFLICT(owner,scope) DO UPDATE SET version=excluded.version",params![owner,scope,next]).map_err(err)?;
 tx.execute("DELETE FROM v3_local_records WHERE owner=?1 AND scope=?2 AND key IN(SELECT key FROM temp.v3_bulk_records WHERE owner=?1 AND scope=?2 AND body IS NULL)",params![owner,scope]).map_err(err)?;
 tx.execute("INSERT INTO v3_local_records(owner,scope,key,body) SELECT owner,scope,key,body FROM temp.v3_bulk_records WHERE owner=?1 AND scope=?2 AND body IS NOT NULL ON CONFLICT(owner,scope,key) DO UPDATE SET body=excluded.body",params![owner,scope]).map_err(err)?;
 clear_bulk(&tx,owner,scope)?;
 tx.commit().map_err(err)?;Ok(next.to_string())
}
#[cfg(test)]
mod tests{
 use super::*;
 #[test] fn account_binding_is_immutable_and_owner_scoped(){
  let mut c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  let owner="10000000-0000-4000-8000-000000000001";let other="10000000-0000-4000-8000-000000000002";
  let endpoint="https://example.invalid/v3";let device="20000000-0000-4000-8000-000000000001";
  let initial=serde_json::json!({"owner":owner,"endpoint":endpoint,"deviceId":device,"scope":null}).to_string();
  let bound=serde_json::json!({"owner":owner,"endpoint":endpoint,"deviceId":device,"scope":{"workspaceId":other,"deviceId":device,"generation":"1"}}).to_string();
  assert!(account_binding(&mut c,owner,endpoint,Some(&bound)).is_err());
  account_binding(&mut c,owner,endpoint,Some(&initial)).unwrap();account_binding(&mut c,owner,endpoint,Some(&bound)).unwrap();
  assert_eq!(account_binding(&mut c,owner,endpoint,None).unwrap(),Some(bound.clone()));
  assert!(account_binding(&mut c,owner,endpoint,Some(&initial)).is_err());assert!(account_binding(&mut c,other,endpoint,None).unwrap().is_none());
  assert!(account_binding(&mut c,other,endpoint,Some(&bound)).is_err());
 }
 #[test]fn rotate_binding_preserves_old_records_and_blocks_unresolved_operations(){
  let mut c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  let owner="10000000-0000-4000-8000-000000000001";let endpoint="https://example.invalid/v3";
  let old="20000000-0000-4000-8000-000000000001";let new="20000000-0000-4000-8000-000000000002";let workspace="30000000-0000-4000-8000-000000000001";
  let initial=serde_json::json!({"owner":owner,"endpoint":endpoint,"deviceId":old,"scope":null}).to_string();
  let bound=serde_json::json!({"owner":owner,"endpoint":endpoint,"deviceId":old,"scope":{"workspaceId":workspace,"deviceId":old,"generation":"1"}}).to_string();
  let replacement=serde_json::json!({"owner":owner,"endpoint":endpoint,"deviceId":new,"scope":null}).to_string();
  let scope=serde_json::json!([workspace,old,"1"]).to_string();
  account_binding(&mut c,owner,endpoint,Some(&initial)).unwrap();account_binding(&mut c,owner,endpoint,Some(&bound)).unwrap();
  c.execute("INSERT INTO v3_local_heads VALUES(?1,?2,1)",params![owner,scope]).unwrap();
  c.execute(r#"INSERT INTO v3_local_records VALUES(?1,?2,'meta','{"pendingCount":1}')"#,params![owner,scope]).unwrap();
  assert!(rotate_binding(&mut c,owner,endpoint,&bound,&replacement).is_err());
  c.execute(r#"UPDATE v3_local_records SET body='{"pendingCount":0}' WHERE key='meta'"#,[]).unwrap();
  c.execute("INSERT INTO v3_local_records VALUES(?1,?2,'conflict:example','{}')",params![owner,scope]).unwrap();
  assert!(rotate_binding(&mut c,owner,endpoint,&bound,&replacement).is_err());
  c.execute("DELETE FROM v3_local_records WHERE key='conflict:example'",[]).unwrap();
  rotate_binding(&mut c,owner,endpoint,&bound,&replacement).unwrap();
  assert_eq!(account_binding(&mut c,owner,endpoint,None).unwrap(),Some(replacement));
  assert_eq!(c.query_row("SELECT body FROM v3_binding_archive",[],|r|r.get::<_,String>(0)).unwrap(),bound);
  assert_eq!(c.query_row("SELECT count(*) FROM v3_local_records",[],|r|r.get::<_,i64>(0)).unwrap(),1);
 }
 #[test]fn native_notification_checks_saved_time_status_and_scope(){
  use chrono::{Local,Duration};
  let c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  let owner="10000000-0000-4000-8000-000000000001";let other="10000000-0000-4000-8000-000000000002";
  let task="20000000-0000-4000-8000-000000000001";let reminder="20000000-0000-4000-8000-000000000002";
  let now=Local::now();let when=serde_json::json!({"kind":"instant","timestamp":(now.clone()-Duration::seconds(30)).to_rfc3339()});
  let identity=serde_json::json!([reminder,when]).to_string();
  c.execute("INSERT INTO v3_local_heads VALUES(?1,?2,1)",params![owner,S]).unwrap();
  for (id,body) in [(task,serde_json::json!({"kind":"task","id":task,"title":"Fixture title","status":"pending"})),(reminder,serde_json::json!({"kind":"reminder","id":reminder,"taskId":task,"enabled":true,"when":when}))]{c.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4)",params![owner,S,format!("view:{id}"),body.to_string()]).unwrap();}
  assert_eq!(due_notification(&c,owner,S,reminder,&identity,now.clone()).unwrap().unwrap().1,"Fixture title");
  assert!(due_notification(&c,other,S,reminder,&identity,now.clone()).unwrap().is_none());
  assert!(due_notification(&c,owner,S,reminder,&identity,now.clone()+Duration::hours(25)).unwrap().is_none());
  assert!(due_notification(&c,owner,S,reminder,&identity,now.clone()-Duration::hours(1)).unwrap().is_none());
  c.execute("UPDATE v3_local_records SET body=json_set(body,'$.status','completed') WHERE key=?1",[format!("view:{task}")]).unwrap();
  assert!(due_notification(&c,owner,S,reminder,&identity,now).unwrap().is_none());
 }
 #[test]fn native_followup_notification_checks_current_day_hold_and_dedup(){
  use chrono::{Local,TimeZone,Duration};
  let c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  let owner="10000000-0000-4000-8000-000000000001";let task="20000000-0000-4000-8000-000000000001";
  let now=Local.with_ymd_and_hms(2026,12,9,10,0,0).single().unwrap();let day="2026-12-09";
  let identity=serde_json::json!([task,"followup",day]).to_string();
  let body=serde_json::json!({"kind":"task","id":task,"title":"Reply","status":"pending","executionHold":{"kind":"waiting","date":day,"reason":"External"}});
  c.execute("INSERT INTO v3_local_heads VALUES(?1,?2,1)",params![owner,S]).unwrap();
  c.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4)",params![owner,S,format!("view:{task}"),body.to_string()]).unwrap();
  assert!(due_notification(&c,owner,S,task,&identity,now.clone()-Duration::hours(2)).unwrap().is_none());
  assert!(due_notification(&c,owner,S,task,&identity,now.clone()+Duration::days(1)).unwrap().is_none());
  assert_eq!(due_notification(&c,owner,S,task,&identity,now.clone()).unwrap().unwrap().1,"待跟进：Reply");
  c.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4)",params![owner,S,format!("delivered-followup:{task}"),serde_json::json!(day).to_string()]).unwrap();
  assert!(due_notification(&c,owner,S,task,&identity,now).unwrap().is_none());
 }
 #[test]fn native_relative_notification_revalidates_current_anchor(){
  use chrono::{Local,Duration};
  let c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  let owner="10000000-0000-4000-8000-000000000001";let task="20000000-0000-4000-8000-000000000001";let reminder="20000000-0000-4000-8000-000000000002";
  let now=Local::now();let start=now.clone()+Duration::minutes(10);
  let when=serde_json::json!({"kind":"relative","anchor":"start","beforeMinutes":15});
  let identity=serde_json::json!([reminder,when,start.timestamp_millis()-900000]).to_string();
  c.execute("INSERT INTO v3_local_heads VALUES(?1,?2,1)",params![owner,S]).unwrap();
  for (id,body) in [(task,serde_json::json!({"kind":"task","id":task,"title":"Relative","status":"pending","start":{"kind":"instant","timestamp":start.to_rfc3339()}})),(reminder,serde_json::json!({"kind":"reminder","id":reminder,"taskId":task,"enabled":true,"when":when}))]{c.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4)",params![owner,S,format!("view:{id}"),body.to_string()]).unwrap();}
  assert_eq!(due_notification(&c,owner,S,reminder,&identity,now.clone()).unwrap().unwrap().1,"Relative");
  let later=now.clone()+Duration::minutes(30);
  c.execute("UPDATE v3_local_records SET body=json_set(body,'$.start.timestamp',?1) WHERE key=?2",params![later.to_rfc3339(),format!("view:{task}")]).unwrap();
  assert!(due_notification(&c,owner,S,reminder,&identity,now.clone()).unwrap().is_none());
  let new_identity=serde_json::json!([reminder,when,later.timestamp_millis()-900000]).to_string();
  assert!(due_notification(&c,owner,S,reminder,&new_identity,now.clone()).unwrap().is_none());
  assert!(due_notification(&c,owner,S,reminder,&new_identity,now+Duration::minutes(16)).unwrap().is_some());
 }
 #[test]fn native_notification_reads_active_image_not_staged_or_retired(){
  use chrono::{Local,Duration};
  let c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  let owner="10000000-0000-4000-8000-000000000001";
  let task="20000000-0000-4000-8000-000000000001";let reminder="20000000-0000-4000-8000-000000000002";
  let image="30000000-0000-4000-8000-000000000001";
  let now=Local::now();let when=serde_json::json!({"kind":"instant","timestamp":(now.clone()-Duration::seconds(30)).to_rfc3339()});
  let identity=serde_json::json!([reminder,when]).to_string();
  c.execute("INSERT INTO v3_local_heads VALUES(?1,?2,1)",params![owner,S]).unwrap();
  for (generation,title,status) in [(None,"Old","completed"),(Some(image),"Active","pending")]{
   for (id,body) in [(task,serde_json::json!({"kind":"task","id":task,"title":title,"status":status})),(reminder,serde_json::json!({"kind":"reminder","id":reminder,"taskId":task,"enabled":true,"when":when}))]{
    c.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4)",params![owner,S,image_key(&format!("view:{id}"),generation),body.to_string()]).unwrap();
   }
  }
  assert!(due_notification(&c,owner,S,reminder,&identity,now.clone()).unwrap().is_none());
  c.execute("INSERT INTO v3_local_records VALUES(?1,?2,'image-active',?3)",params![owner,S,serde_json::json!(image).to_string()]).unwrap();
  assert_eq!(due_notification(&c,owner,S,reminder,&identity,now.clone()).unwrap().unwrap().1,"Active");
  c.execute("UPDATE v3_local_records SET body='123' WHERE key='image-active'",[]).unwrap();
  assert!(due_notification(&c,owner,S,reminder,&identity,now).is_err());
 }
 #[test]fn native_habit_notification_checks_local_day_schedule_target_and_scope(){
  use chrono::{Local,Datelike,TimeZone};
  let c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  let owner="10000000-0000-4000-8000-000000000001";let other="10000000-0000-4000-8000-000000000002";
  let habit="20000000-0000-4000-8000-000000000011";let checkin="20000000-0000-4000-8000-000000000012";
  let now=Local.with_ymd_and_hms(2026,12,7,12,0,0).single().unwrap();let day=now.format("%Y-%m-%d").to_string();
  let identity=serde_json::json!([habit,"habit",day]).to_string();
  let body=serde_json::json!({"kind":"habit","id":habit,"name":"Read","target":20,"archived":false,"reminderTime":"09:00"});
  c.execute("INSERT INTO v3_local_heads VALUES(?1,?2,1)",params![owner,S]).unwrap();
  let save=|body:&serde_json::Value|{c.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4) ON CONFLICT(owner,scope,key) DO UPDATE SET body=excluded.body",params![owner,S,format!("view:{habit}"),body.to_string()]).unwrap();};
  let due=||due_notification(&c,owner,S,habit,&identity,now.clone()).unwrap();
  save(&body);assert_eq!(due().unwrap().1,"习惯提醒：Read");
  assert!(due_notification(&c,other,S,habit,&identity,now.clone()).unwrap().is_none());
  assert!(due_notification(&c,owner,S,habit,&serde_json::json!([habit,"habit","2026-12-06"]).to_string(),now.clone()).unwrap().is_none());
  let mut altered=body.clone();altered["rhythm"]=serde_json::json!([{"from":day,"days":[(now.weekday().num_days_from_sunday()+1)%7],"goal":1}]);save(&altered);assert!(due().is_none());
  altered=body.clone();altered["lifecycle"]=serde_json::json!({"initial":"active","changes":[{"from":day,"status":"paused"}]});save(&altered);assert!(due().is_none());
  altered=body.clone();altered["reminderTime"]=serde_json::json!("13:00");save(&altered);assert!(due().is_none());
  save(&body);
  c.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4)",params![owner,S,format!("view-business:checkin:{habit}:{day}"),serde_json::json!(checkin).to_string()]).unwrap();
  c.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4)",params![owner,S,format!("view:{checkin}"),serde_json::json!({"kind":"checkin","id":checkin,"habitId":habit,"day":day,"amount":10,"targetAtRecord":10}).to_string()]).unwrap();
  assert!(due().is_none());
  c.execute("UPDATE v3_local_records SET body=json_set(body,'$.amount',5) WHERE key=?1",[format!("view:{checkin}")]).unwrap();assert!(due().is_some());
  c.execute("INSERT INTO v3_local_records VALUES(?1,?2,?3,?4)",params![owner,S,format!("delivered-habit:{habit}"),serde_json::json!(day).to_string()]).unwrap();assert!(due().is_none());
 }
 const S:&str=r#"["10000000-0000-4000-8000-000000000001","20000000-0000-4000-8000-000000000001","1"]"#;
 fn put(key:&str,body:&str)->Write{Write{key:key.into(),body:Some(body.into())}}
 #[test] fn atomic_cas_and_scope(){
  let mut c=Connection::open_in_memory().unwrap();c.execute_batch("PRAGMA foreign_keys=ON;").unwrap();schema(&c).unwrap();
  assert_eq!(commit(&mut c,"guest",S,"0",&[put("confirmed:a","{}"),put("outbox:1","{}")]).unwrap(),"1");
  assert!(commit(&mut c,"guest",S,"0",&[put("confirmed:a","null")]).is_err());
  assert_eq!(read(&mut c,"guest",S,Some("1"),None,Some("confirmed:"),None,None).unwrap().rows,vec![("confirmed:a".into(),"{}".into())]);
  assert!(read(&mut c,"other",S,None,None,Some("confirmed:"),None,None).unwrap().rows.is_empty());
  c.execute_batch("CREATE TRIGGER fail_v3 BEFORE INSERT ON v3_local_records WHEN NEW.key='outbox:2' BEGIN SELECT RAISE(ABORT,'injected'); END;").unwrap();
  assert!(commit(&mut c,"guest",S,"1",&[put("confirmed:a","null"),put("outbox:2","{}")]).is_err());
  assert_eq!(read(&mut c,"guest",S,Some("1"),Some("confirmed:a"),None,None,None).unwrap().rows[0].1,"{}");
 }
 #[test] fn durable_reopen_and_bounded_paging(){
  let path=std::env::temp_dir().join(format!("todo-v3-{}.sqlite",uuid::Uuid::new_v4()));
  struct Cleanup(std::path::PathBuf);impl Drop for Cleanup{fn drop(&mut self){let _=std::fs::remove_file(&self.0);}}
  let _cleanup=Cleanup(path.clone());
  {
   let mut c=Connection::open(&path).unwrap();c.execute_batch("PRAGMA foreign_keys=ON;").unwrap();schema(&c).unwrap();
   commit(&mut c,"guest",S,"0",&[put("view:a","1"),put("view:b","2"),put("view:c","3"),put("outbox:1","{}")]).unwrap();
  }
  let mut c=Connection::open(&path).unwrap();c.execute_batch("PRAGMA foreign_keys=ON;").unwrap();
  let page=read(&mut c,"guest",S,Some("1"),None,Some("view:"),Some("view:a"),Some(1)).unwrap();
  assert_eq!(page.rows,vec![("view:b".into(),"2".into())]);
  assert_eq!(read(&mut c,"guest",S,Some("1"),Some("outbox:1"),None,None,None).unwrap().rows.len(),1);
 }

 #[test] fn bulk_staging_is_invisible_and_atomic_under_failure_and_cas(){
  let mut c=Connection::open_in_memory().unwrap();c.execute_batch("PRAGMA foreign_keys=ON;").unwrap();schema(&c).unwrap();
  let id=uuid::Uuid::new_v4().to_string();
  commit(&mut c,"guest",S,"0",&[put("view:a","1"),put("view:b","2")]).unwrap();
  let append=|offset|Bulk::Append{id:id.clone(),offset,total:3};
  assert_eq!(bulk(&mut c,"guest",S,"1",&[put("view:a","3"),Write{key:"view:b".into(),body:None}],append(0)).unwrap(),"staged");
  assert_eq!(read(&mut c,"guest",S,Some("1"),None,Some("view:"),None,None).unwrap().rows.len(),2);
  assert!(bulk(&mut c,"guest",S,"1",&[],Bulk::Finish{id:id.clone()}).is_err());
  assert!(bulk(&mut c,"guest",S,"1",&[put("view:a","4")],append(2)).is_err());
  bulk(&mut c,"guest",S,"1",&[put("view:c","4")],append(2)).unwrap();
  c.execute_batch("CREATE TRIGGER fail_v3_bulk BEFORE INSERT ON v3_local_records WHEN NEW.key='view:c' BEGIN SELECT RAISE(ABORT,'injected'); END;").unwrap();
  assert!(bulk(&mut c,"guest",S,"1",&[],Bulk::Finish{id:id.clone()}).is_err());
  assert_eq!(read(&mut c,"guest",S,Some("1"),None,Some("view:"),None,None).unwrap().rows,vec![("view:a".into(),"1".into()),("view:b".into(),"2".into())]);
  c.execute_batch("DROP TRIGGER fail_v3_bulk;").unwrap();
  assert_eq!(bulk(&mut c,"guest",S,"1",&[],Bulk::Finish{id:id.clone()}).unwrap(),"2");
  assert_eq!(read(&mut c,"guest",S,Some("2"),None,Some("view:"),None,None).unwrap().rows,vec![("view:a".into(),"3".into()),("view:c".into(),"4".into())]);
  bulk(&mut c,"guest",S,"2",&[put("view:a","5")],Bulk::Append{id:id.clone(),offset:0,total:1}).unwrap();
  commit(&mut c,"guest",S,"2",&[put("view:c","6")]).unwrap();
  assert!(bulk(&mut c,"guest",S,"2",&[],Bulk::Finish{id:id.clone()}).is_err());
  assert_eq!(bulk(&mut c,"guest",S,"2",&[],Bulk::Abort{id}).unwrap(),"aborted");
 }
 #[test] fn bulk_accepts_more_records_than_single_ipc_limit(){
  let mut c=Connection::open_in_memory().unwrap();schema(&c).unwrap();
  let id=uuid::Uuid::new_v4().to_string();let total=400_001u32;
  for offset in (0..total).step_by(2000){
   let writes:Vec<_>=(offset..total.min(offset+2000)).map(|n|put(&format!("view:{n:06}"),"1")).collect();
   bulk(&mut c,"guest",S,"0",&writes,Bulk::Append{id:id.clone(),offset,total}).unwrap();
  }
  assert_eq!(read(&mut c,"guest",S,Some("0"),None,Some("view:"),None,Some(1)).unwrap().rows.len(),0);
  assert_eq!(bulk(&mut c,"guest",S,"0",&[],Bulk::Finish{id}).unwrap(),"1");
  let count:i64=c.query_row("SELECT count(*) FROM v3_local_records",[],|r|r.get(0)).unwrap();assert_eq!(count,total as i64);
 }

}
