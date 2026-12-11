import {openV3IndexedDB} from '../../../src/services/v3/indexeddb.ts';
import {isolatedSeriesEpoch3} from '../../../src/services/v3/isolated-series-epoch3.ts';
import {createV3Repository} from '../../../src/services/v3/repository.ts';
import {id,scope,devices,seed,bind,req,rule,edit,d2} from './series-epoch3.ts';
if(location.hostname!=='127.0.0.1')throw Error('loopback only');
(async()=>{
 const owner=new URLSearchParams(location.search).has('restore')?id(50502):id(50501);
 const store=await openV3IndexedDB(owner);
 const host=isolatedSeriesEpoch3(store,scope,'synthetic-isolated');
 Object.assign(window,{fixture:{host,initialize:()=>host.initialize(seed(),devices),bind,req,rule,edit,id,d2,oldOpen:()=>createV3Repository(store,scope).openLocalFormat(),close:()=>store.close()}});
})().catch(e=>Object.assign(window,{fixtureError:String(e)}));
