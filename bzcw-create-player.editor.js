const scene=cc.director.getScene();
if(scene.name!=='BZCW_Game')throw Error('Wrong scene');
const partial=scene.getChildByName('BZCW_Player');if(partial){if(partial.getComponent(cc.RigidBody))throw Error('Player already exists');partial.removeFromParent();partial.destroy();}
const load=uuid=>new Promise((resolve,reject)=>cc.assetManager.loadAny(uuid,(e,a)=>e?reject(e):resolve(a)));
const prefab=await load('302ba7a5-8291-4d87-b8f3-4e934cc892c2@4e1fe');
const player=new cc.Node('BZCW_Player');scene.addChild(player);player.setPosition(0,0.08,0);
const visual=cc.instantiate(prefab);visual.name='BZCW_PlayerVisual';player.addChild(visual);visual.setPosition(0,0,0);visual.setScale(1.2,1.2,1.2);
for(const c of visual.getComponentsInChildren(cc.SkinnedMeshRenderer)){c.shadowCastingMode=1;c.receiveShadow=true;}
const anim=visual.getComponent(cc.SkeletalAnimation) || visual.getComponentInChildren(cc.SkeletalAnimation);anim.playOnLoad=false;anim.defaultClip=anim.clips.find(c=>c.name==='Idle');
const body=player.addComponent(cc.RigidBody);body.mass=1;body.useGravity=false;body.angularFactor=new cc.Vec3(0,0,0);body.linearDamping=0;body.allowSleep=false;
const collider=player.addComponent(cc.CapsuleCollider);collider.radius=0.3;collider.cylinderHeight=1.1;collider.center=new cc.Vec3(0,0.85,0);
const Player=cc.js.getClassByName('BZCW_PlayerController');const InputButton=cc.js.getClassByName('BZCW_PlayerInputButton');if(!Player||!InputButton)throw Error('Scripts not compiled');
const control=player.addComponent(Player);control.visual=visual;
const camera=scene.children.find(n=>n.name==='Main Camera').getComponent(cc.Camera);control.camera=camera;camera.visibility &= ~cc.Layers.Enum.UI_2D;camera.node.setWorldPosition(0,3.18,-5.7);camera.node.lookAt(new cc.Vec3(0,1.25,0));
for(const n of scene.children.filter(n=>n.name==='jues_01'||n.name==='jues_DZ_02'))n.active=false;
const uiLayer=cc.Layers.Enum.UI_2D;
function uiNode(name,parent,w,h){const n=new cc.Node(name);n.layer=uiLayer;parent.addChild(n);n.addComponent(cc.UITransform).setContentSize(w,h);return n;}
const canvasNode=uiNode('BZCW_PlayerHUD',scene,1280,720);const canvas=canvasNode.addComponent(cc.Canvas);
const uiCameraNode=new cc.Node('BZCW_HUDCamera');canvasNode.addChild(uiCameraNode);uiCameraNode.setPosition(0,0,1000);const uiCamera=uiCameraNode.addComponent(cc.Camera);uiCamera.projection=cc.Camera.ProjectionType.ORTHO;uiCamera.orthoHeight=360;uiCamera.clearFlags=cc.Camera.ClearFlag.DEPTH_ONLY;uiCamera.visibility=uiLayer;uiCamera.priority=20;uiCamera.near=0.1;uiCamera.far=2000;canvas.cameraComponent=uiCamera;
const sf=cc.builtinResMgr.get('default-spriteframe');
function sprite(n,color){const s=n.addComponent(cc.Sprite);s.spriteFrame=sf;s.type=cc.Sprite.Type.SIMPLE;s.color=new cc.Color(...color);return s;}
function label(name,parent,text,w,h,size=20){const n=uiNode(name,parent,w,h);const l=n.addComponent(cc.Label);l.string=text;l.fontSize=size;l.lineHeight=size+5;l.color=new cc.Color(240,246,255,255);l.overflow=cc.Label.Overflow.SHRINK;return l;}
function pin(n,horizontal,vertical,x,y){const w=n.addComponent(cc.Widget);w.target=canvasNode;w.alignMode=cc.Widget.AlignMode.ALWAYS;if(horizontal==='left'){w.isAlignLeft=true;w.left=x;}else if(horizontal==='right'){w.isAlignRight=true;w.right=x;}if(vertical==='top'){w.isAlignTop=true;w.top=y;}else{w.isAlignBottom=true;w.bottom=y;}}
function button(name,parent,text,x,y,w=116,h=44){const n=uiNode(name,parent,w,h);n.setPosition(x,y,0);sprite(n,[31,49,68,235]);const b=n.addComponent(cc.Button);b.transition=cc.Button.Transition.COLOR;b.target=n;b.normalColor=new cc.Color(31,49,68,235);b.hoverColor=new cc.Color(49,82,103,255);b.pressedColor=new cc.Color(26,148,133,255);const l=label(name+'_Text',n,text,w-8,h-4,18);return {n,b};}
const title=label('BZCW_ControlHelp',canvasNode,'WASD / 方向键移动  ·  Shift 加速  ·  空格跳跃\n右键拖动视角  ·  滚轮缩放  ·  Home 回到起点',640,64,18);title.horizontalAlign=cc.Label.HorizontalAlign.LEFT;pin(title.node,'left','top',24,16);
const status=label('BZCW_ActionStatus',canvasNode,'当前动作：待机  ·  24 FPS',330,40,22);status.horizontalAlign=cc.Label.HorizontalAlign.RIGHT;pin(status.node,'right','top',24,20);control.status=status;
const pad=uiNode('BZCW_MovementPad',canvasNode,230,180);pin(pad,'left','bottom',24,20);
for(const [name,text,x,y,dx,dz]of [['Forward','↑',0,55,0,1],['Left','←',-72,0,-1,0],['Back','↓',0,0,0,-1],['Right','→',72,0,1,0]]){const {n}=button('BZCW_Move'+name,pad,text,x,y,62,52);const c=n.addComponent(InputButton);c.player=control;c.horizontal=dx;c.forward=dz;}
label('BZCW_MovementCaption',pad,'按住方向键移动',230,24,16).node.setPosition(0,-54,0);
const actions=uiNode('BZCW_ActionButtons',canvasNode,502,180);pin(actions,'right','bottom',24,20);
const defs=[['Jump','1 起跳'],['Fall','2 下落'],['PullUp','3 拉单杠'],['Run','4 跑步'],['Throw','5 投掷'],['Idle','6 待机'],['CarryIdle','7 抱动物待机']];
for(let i=0;i<defs.length;i++){const [name,text]=defs[i];const {n,b}=button('BZCW_Action_'+name,actions,text,(i%4-1.5)*125,42-Math.floor(i/4)*54);const e=new cc.EventHandler();e.target=player;e.component='BZCW_PlayerController';e.handler='onAction';e.customEventData=name;b.clickEvents.push(e);}
label('BZCW_ActionCaption',actions,'点击或按数字键播放动作，移动恢复自动切换',502,24,16).node.setPosition(0,-63,0);
return {player:player.uuid,animationClips:anim.clips.map(c=>({name:c.name,sample:c.sample,duration:c.duration})),buttons:defs.length,spawn:player.position};

