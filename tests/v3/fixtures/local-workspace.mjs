import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const shell='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/fixture.js"></script></html>';

// No cloud configuration, disk profile or network access. Each scenario starts
// with its own browser context, synthetic account and IndexedDB database.
export async function localWorkspace(run,{engines=[chromium,webkit],scenarios=[{}],...defaults}={}){
 const {outputFiles}=await build({
  absWorkingDir:root,entryPoints:{fixture:'tests/v3/fixtures/ui-demo.tsx'},bundle:true,
  write:false,outdir:'workspace-fixture',format:'iife',platform:'browser',target:'es2022',
  jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.svg':'dataurl'},logLevel:'error'
 });
 const files=new Map(outputFiles.map(f=>['/'+f.path.split('/').at(-1),f.contents]));
 const server=createServer((req,res)=>{
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'");
  res.setHeader('Content-Type',req.url==='/fixture.js'?'text/javascript':req.url==='/fixture.css'?'text/css':'text/html; charset=utf-8');
  res.end(files.get(req.url)??shell);
 });
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 try{
  for(const engine of engines){
   const browser=await engine.launch({headless:true});
   try{
    // Share only the bundle and browser process. In particular a prior
    // scenario's preferences and IndexedDB writes must not leak into a capture.
    for(const scenario of scenarios){
     const {viewport={width:1440,height:1000},timezoneId='Asia/Tokyo',reducedMotion='reduce',
      search='',userAgent,phone=false,fixedTime,locale,deviceScaleFactor=1}={...defaults,...scenario};
     const page=await browser.newPage({viewport,timezoneId,reducedMotion,userAgent,hasTouch:phone,isMobile:phone,locale,deviceScaleFactor});
     try{
      page.setDefaultTimeout(15000);
      const errors=[];
      page.on('pageerror',error=>errors.push(error));
      // ui-demo computes its synthetic civil dates at module initialization.
      if(fixedTime)await page.clock.setFixedTime(new Date(fixedTime));
      await page.goto('http://127.0.0.1:'+server.address().port+'/'+search);
      await page.waitForFunction(()=>window.fixture||window.fixtureError);
      const init=await page.evaluate(()=>window.fixtureError);
      if(init)throw Error(init);
      await page.locator(phone?'[data-mobile-ready]':'.task-body').first().waitFor();
      await run(page,engine.name(),scenario);
      if(errors.length)throw new AggregateError(errors,'Workspace page errors · '+engine.name()+' '+viewport.width+'×'+viewport.height);
      await page.evaluate(()=>window.fixture.close());
     }finally{await page.close()}
    }
   }finally{await browser.close()}
  }
 }finally{await new Promise(resolve=>server.close(resolve))}
}
