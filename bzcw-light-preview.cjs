const {chromium}=require('C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
(async()=>{const b=await chromium.launch({executablePath:'C:/Users/Administrator/AppData/Local/Google/Chrome/Bin/chrome.exe',headless:true});const p=await b.newPage({viewport:{width:1280,height:720}});p.on('pageerror',e=>console.log('ERROR',e.message));await p.goto('http://localhost:7458/');await p.waitForTimeout(9000);console.log(p.frames().map(f=>f.url()));console.log(await p.evaluate(()=>({url:location.href,cc:!!window.cc,scene:window.cc?.director.getScene()?.name})));await p.screenshot({path:'D:/CocosCreator/Task_Horizontal/lighting-after.png'});await b.close();})();





