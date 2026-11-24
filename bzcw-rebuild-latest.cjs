const fs=require('fs'),p=require('path'),crypto=require('crypto'),assert=require('assert');
const root=p.resolve('Game_Bundles/93_BZCW'),file=p.join(root,'BZCW_Game.scene'),raw=fs.readFileSync(file),a=JSON.parse(raw);
const walk=x=>fs.readdirSync(x,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(p.join(x,e.name)):[p.join(x,e.name)]);
const prefabs=walk(p.join(root,'Prefabs')).filter(f=>f.endsWith('.prefab')).map(f=>({f,a:JSON.parse(fs.readFileSync(f)),uuid:JSON.parse(fs.readFileSync(f+'.meta')).uuid}));
const skip=new Set(['_id','_prefab','__prefab','_parent','node','__editorExtras__']);const ref=i=>({__id__:i});const append=v=>{a.push(v);return ref(a.length-1);};const uid=()=>crypto.randomBytes(16).toString('base64').replace(/=/g,'');
const results=[];
for(const group of ['Original_Layout_Modules','Lobby_Facilities'].map(n=>a.findIndex(x=>x.__type__==='cc.Node'&&x._name===n)))for(const r of a[group]._children){
 const idx=r.__id__,n=a[idx];const pre=prefabs.find(x=>x.a[x.a[0].data.__id__]._name===n._name);if(!pre)continue;
 const b=pre.a,br=b[0].data.__id__,overrides=[],mapped=[];
 function compareNode(si,pi){const sn=a[si],pn=b[pi];assert.equal(sn.__type__,pn.__type__);assert.equal(sn._children.length,pn._children.length);assert.equal(sn._components.length,pn._components.length);
 const pf=b[pn._prefab.__id__];assert(pf.fileId);mapped.push([si,pi]);
 for(const key of Object.keys(sn)){if(skip.has(key)||['_children','_components'].includes(key))continue;diff(sn[key],pn[key],pf.fileId,[key]);}
 for(let i=0;i<sn._components.length;i++){const sc=a[sn._components[i].__id__],pc=b[pn._components[i].__id__];assert.equal(sc.__type__,pc.__type__);const info=b[pc.__prefab.__id__];assert(info.fileId);for(const key of Object.keys(sc))if(!skip.has(key))diff(sc[key],pc[key],info.fileId,[key]);}
 for(let i=0;i<sn._children.length;i++)compareNode(sn._children[i].__id__,pn._children[i].__id__);
 }
 function diff(s,t,fid,keys){if(s&&t&&typeof s==='object'&&typeof t==='object'&&'__id__'in s&&'__id__'in t){const so=a[s.__id__],to=b[t.__id__];assert.equal(so.__type__,to.__type__);for(const k of Object.keys(so))if(!skip.has(k))diff(so[k],to[k],fid,[...keys,k]);return;}
 if(JSON.stringify(s)===JSON.stringify(t))return;
 assert(!JSON.stringify(s).includes('__id__'),'Unmapped reference');overrides.push({fid,path:keys,value:structuredClone(s)});
 }
 compareNode(idx,br);
 // Verify every visible field against the original using the generated override table.
 for(const [si,pi] of mapped){const sn=a[si],pn=b[pi];const fid=b[pn._prefab.__id__].fileId;for(const key of Object.keys(sn)){if(skip.has(key)||['_children','_components'].includes(key))continue;const o=overrides.find(o=>o.fid===fid&&o.path.length===1&&o.path[0]===key);assert.deepStrictEqual(o?o.value:pn[key],sn[key]);}}
 const rootFid=b[b[br]._prefab.__id__].fileId,targetMap=new Map();
 const piRef=append({__type__:'cc.PrefabInfo',root:ref(idx),asset:{__uuid__:pre.uuid,__expectedType__:'cc.Prefab'},fileId:rootFid,instance:null,targetOverrides:null,nestedPrefabInstanceRoots:null});
 const inst=append({__type__:'cc.PrefabInstance',fileId:uid(),prefabRootNode:null,mountedChildren:[],mountedComponents:[],propertyOverrides:[],removedComponents:[]});a[piRef.__id__].instance=inst;
 for(const o of overrides){let target=targetMap.get(o.fid);if(!target){target=append({__type__:'cc.TargetInfo',localID:[o.fid]});targetMap.set(o.fid,target);}a[inst.__id__].propertyOverrides.push(append({__type__:'CCPropertyOverrideInfo',targetInfo:target,propertyPath:o.path,value:o.value}));}
 a[idx]={__type__:'cc.Node',_objFlags:n._objFlags,_parent:n._parent,_prefab:piRef,__editorExtras__:n.__editorExtras__||{}};
 const parent=a[n._parent.__id__];if(!parent._prefab)parent._prefab=append({__type__:'cc.PrefabInfo',root:null,asset:null,fileId:parent._id,instance:null,targetOverrides:null,nestedPrefabInstanceRoots:[]});a[parent._prefab.__id__].nestedPrefabInstanceRoots.push(ref(idx));
 results.push({name:n._name,prefab:p.relative(root,pre.f),nodes:mapped.length,overrides:overrides.length});
}
// Remove unreferenced expanded node/component records and remap all serialization indices.
const live=new Set();function visit(i){if(live.has(i))return;assert(a[i]);live.add(i);scan(a[i],v=>visit(v.__id__));}function scan(v,cb){if(!v||typeof v!=='object')return;if('__id__'in v){cb(v);return;}for(const x of Object.values(v))scan(x,cb);}visit(0);const ids=[...live].sort((x,y)=>x-y),map=new Map(ids.map((id,i)=>[id,i]));const out=ids.map(i=>structuredClone(a[i]));for(const x of out)scan(x,r=>{assert(map.has(r.__id__));r.__id__=map.get(r.__id__);});
const text=JSON.stringify(out,null,2)+'\n';const backup=p.resolve('../BZCW_Game_latest_editor_before_rebuild_20261119.scene');assert(!fs.existsSync(backup));fs.writeFileSync(backup,raw);fs.writeFileSync(file,text);
const report={beforeBytes:raw.length,afterBytes:Buffer.byteLength(text),reduction:(100-Buffer.byteLength(text)/raw.length*100).toFixed(1)+'%',beforeObjects:JSON.parse(raw).length,afterObjects:out.length,instances:results.length,reusedPrefabs:new Set(results.map(x=>x.prefab)).size,results,backup};fs.writeFileSync(p.resolve('../BZCW_prefab_rebuild_report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,results:undefined},null,2));

