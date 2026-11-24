const call=require('./bzcw-api.cjs');(async()=>{console.log(await call('scene_manage',{action:'save'}));console.log(await call('debug_preview',{action:'start'}));})();
