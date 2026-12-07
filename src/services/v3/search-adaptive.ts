// A bounded, in-memory hint. It never changes matching, ordering or tokens.
// Dense pages temporarily use the original scan; periodically retry filtering.
export class SearchAdaptive{
 private remaining=0;
 get bypass(){return this.remaining>0}
 observe(indexed:boolean,examined:number,matched:number){
  if(!indexed){if(this.remaining>0)this.remaining--;return}
  if(examined>=16&&matched/examined>=0.8)this.remaining=8;
 }
}
