宠物峡谷 · Cocos Creator 3.8.6 模块化场景

工程：E:/pojest_G/罗布乐思给动物投喂食物/DWTWSWT
主场景：assets/Game_Bundles/93_BZCW/BZCW_Game.scene
无限生成示例：assets/PetWorld/Scenes/EndlessPetWorld.scene

本次交付
使用提供的 sence_04_WC.mb 和新版 daoju.mb 制作，原 Maya 文件未覆盖。
291 个独立 FBX 模块，外置贴图 50 张，共享源材质 113 个。
296 个可独立使用的预制体，另有 33 个完整区域组预制体，共 329 个。
每个模块和区域组均带碰撞。133 个道具模型全部安排在主场景中。
第一层平台的树木已减量、缩小；冰柱和 FROST 悬挂冰饰移至墙边，底部靠近地面。
为避免大面积地形产生阴影条纹，地形保留接收道具阴影，关闭地形自身的阴影投射；树木和道具仍投射阴影。

四个场景
RestoredPetWorld：完整还原布局，包含大厅、围栏、连续峡谷和森林、雪原、沙漠、蘑菇、沼泽、水晶主题区域。
EndlessPetWorld：按玩家前进方向持续生成完整区域，并回收远处区域。
FreeBuildPlayground：32×32 米模块地板与少量示例，可自行自由搭配。
ModuleGallery：所有单独模块的展示。仅展示场景会对大模型缩放，预制体本身保留实际尺寸。

区域整体预制体
目录：assets/Game_Bundles/93_BZCW/Models/Prefabs/Areas
每个 Area_XX_主题.prefab 都包含：一整段地面、两侧墙体、平台植被、道具、道路、碰撞以及 Entry/Exit 连接点。
区域根节点的 Y=0 为可行走地面，沿本地 +Z 方向前进。
入口 Entry=(0,0,0)，出口 Exit=(0,0,length)。典型段长约 20.67515 米，准确长度见 BZCW_PetWorldArea.length 和 Data/area_catalog.json。
下一段的位置应对齐上一段 Exit。请使用长度或连接点，不要把段长写死成 20 米。
各主题区域的道路高度和连接方式一致，可按顺序或随机拼接。
自由拖放时建议保持区域根节点缩放为 1；如需整体缩放，程序应按变换后的 Exit 拼接。

给程序使用
BZCW_PetWorldArea.ts：区域的长度、主题、源模块和连接点。
BZCW_PetWorldEndless.ts：无限生成示例，挂在 Endless_Area_Generator 上。
areas：可生成的区域预制体列表，可换成自己的主题组合。
player：玩家节点；默认是场景自带的巡游角色，可换为正式角色。
aheadCount / behindCount：前方生成数量和后方保留数量。
randomOrder：关闭时按列表循环；开启时按 seed 随机选择。
poolLimit：回收池数量上限，默认 12。
floatingOriginDistance：默认 800 米，长距离前进时移动原点，降低大坐标抖动。
reset()：清空已生成区域并重新开始。
生成器支持沿 +Z 前进的连续路线；需回头跑很远或制作分岔路线时，应扩展对应的加载规则。

运行预览
WASD 移动，鼠标右键拖动视角，Shift 加速，空格跳跃。
Tab 切换飞行，Q/E 升降，滚轮调整第三人称距离，Home 返回起点。
这是场景和资源交付，巡游角色用于检查场景；未制作视频中的养成、货币和商店交易玩法。

自由组合道具
Prefabs/Modules：按 Trees、Foliage、Rocks、Fences、TerrainSections 等分类。
Prefabs/BuildingBlocks：4、8、16 米积木地面。
Prefabs/Facilities：活动区和商店装饰。
可以从资源面板直接拖入任何场景。复杂地形使用静态网格碰撞，树木等采用简化碰撞，便于运行。
这些碰撞用于静态环境；如要让道具受重力移动，请另外配置刚体及适合动态物体的凸碰撞。

模型和贴图
Models/Modules：291 个 FBX。
SourceModels：两份完整布局 FBX，用于原布局参考。
Textures：颜色/法线贴图，均为外置文件。
Materials：独立 Cocos .mtl 材质引用外部贴图。
FBX 使用相对贴图路径，没有嵌入图片内容。移动或传递资源时，请保留完整 PetWorld 文件夹及所有 .meta 文件。
不要将 Unity 的 .prefab 或 .mat 导入此工程；此交付已生成 Cocos 原生 .prefab、.mtl 和 .scene。

检查记录
Data/cocos_build_report.json：模块、碰撞、贴图及全部道具使用情况。
Data/fbx_external_verification.json：FBX 无内嵌贴图检查。
Data/fbx_portable_paths.json：相对贴图路径检查。
Data/area_catalog.json：33 个区域的连接数据。
Data/endless_verification.json：连续生成和回收检查。
Previews：Cocos 实际渲染的画面。
