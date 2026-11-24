const fs=require('fs'),path=require('path'),assert=require('assert');
const root=path.resolve('Game_Bundles/93_BZCW'),src=path.join(root,'PetWorld_精简版/PetWorld'),backup=path.resolve('../BZCW_migration_backup_20261119');
const walk=p=>fs.readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(p,e.name)):[path.join(p,e.name)]);
const before=walk(path.join(backup,'PetWorld_精简版')).filter(f=>f.endsWith('.meta')).map(f=>JSON.parse(fs.readFileSync(f,'utf8'))).filter(m=>m.importer!=='directory').map(m=>m.uuid);
const names=['PetWorldArea','PetWorldEndless','PetWorldExplorer'];const scene=JSON.parse(fs.readFileSync(path.join(root,'BZCW_Game.scene'),'utf8'));
const move=(a,b)=>{assert(!fs.existsSync(b),b);fs.renameSync(a,b);if(fs.existsSync(a+'.meta'))fs.renameSync(a+'.meta',b+'.meta');};
const from=Buffer.from('../../Textures/'),to=Buffer.from('../../Sprites//');assert.equal(from.length,to.length);let count=0;
for(const f of walk(path.join(root,'Models')).filter(f=>f.endsWith('.fbx'))){const b=fs.readFileSync(f);let i=0;while((i=b.indexOf(from,i))>=0){to.copy(b,i);i+=to.length;count++;}if(!b.equals(fs.readFileSync(f)))fs.writeFileSync(f,b);}
for(const f of fs.readdirSync(src).filter(x=>x.endsWith('.txt')))move(path.join(src,f),path.join(root,f));
for(const f of walk(root).filter(f=>f.endsWith('.txt'))){let t=fs.readFileSync(f,'utf8').replaceAll('assets/PetWorld/Scenes/RestoredPetWorld.scene','assets/Game_Bundles/93_BZCW/BZCW_Game.scene').replaceAll('assets/PetWorld/Prefabs','assets/Game_Bundles/93_BZCW/Models/Prefabs');for(const n of names)t=t.replaceAll(n,'BZCW_'+n);fs.writeFileSync(f,t);}
function clean(p){for(const e of fs.readdirSync(p,{withFileTypes:true}))if(e.isDirectory())clean(path.join(p,e.name));if(fs.readdirSync(p).length===0){fs.rmdirSync(p);if(fs.existsSync(p+'.meta'))fs.unlinkSync(p+'.meta');}}
clean(path.join(root,'PetWorld_精简版'));
const all=walk(root),after=new Set(all.filter(f=>f.endsWith('.meta')).map(f=>JSON.parse(fs.readFileSync(f,'utf8')).uuid));for(const u of before)assert(after.has(u),'Lost UUID '+u);
for(const f of all.filter(f=>/\.(scene|prefab|mtl|json|meta)$/.test(f))){const a=JSON.parse(fs.readFileSync(f,'utf8'));if(Array.isArray(a)&&a[0]?.__type__){const check=v=>{if(!v||typeof v!=='object')return;if('__id__'in v)assert(Number.isInteger(v.__id__)&&v.__id__>=0&&v.__id__<a.length,'Invalid index '+f);for(const x of Object.values(v))check(x);};check(a);}}
console.log(JSON.stringify({backup,models:all.filter(f=>f.endsWith('.fbx')).length,prefabs:all.filter(f=>f.endsWith('.prefab')).length,images:all.filter(f=>/\.(jpg|png)$/.test(f)).length,fbxPathUpdates:count,sceneObjects:scene.length,verified:'Asset UUID preservation, JSON and scene/prefab indices'},null,2));

