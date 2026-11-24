import { _decorator, Component, UITransform, Widget, view, game, Canvas, Prefab, Node, SpriteFrame } from 'cc';
import { BZCW_GardenUI } from './BZCW_GardenUI';
import { BZCW_PlayerTouchInput } from './BZCW_PlayerTouchInput';
const { ccclass, property } = _decorator;

@ccclass('BZCW_PlayerHUD')
export class BZCW_PlayerHUD extends Component {
    @property([Prefab]) gardenPrefabs: Prefab[] = [];
    @property([Prefab]) animalPrefabs: Prefab[] = [];
    @property([SpriteFrame]) animalIcons: (SpriteFrame | null)[] = [];
    @property([SpriteFrame]) foodIcons: SpriteFrame[] = [];
    @property(Node) trainingBar: Node | null = null;
    @property(Node) trainingZone: Node | null = null;
    @property(Node) upgradeZone: Node | null = null;
    @property({ min: 0.5, tooltip: '单杠锻炼区域的水平半径（米）' }) trainingRadius = 1.36;
    @property({ min: 0.5, tooltip: '单杠升级区域的水平半径（米）' }) upgradeRadius = 0.94;
    private garden: BZCW_GardenUI | null = null;

    onEnable() {
        view.on('canvas-resize', this.resize, this);
        view.on('design-resolution-changed', this.resize, this);
        this.resize();
    }
    start() {
        if (this.gardenPrefabs.length) {
            const player = this.getComponent(BZCW_PlayerTouchInput)?.player ?? null;
            this.garden = new BZCW_GardenUI(this.node, this.gardenPrefabs, player, this.trainingBar,
                this.trainingZone, this.upgradeZone, this.trainingRadius, this.upgradeRadius,
                this.animalPrefabs, this.animalIcons, this.foodIcons);
        }
        this.resize();
    }
    update(dt: number) { this.garden?.update(dt); }
    onDestroy() { this.garden?.destroy(); }
    lateUpdate(dt: number) {
        this.resize();
        this.garden?.lateUpdate(dt);
    }
    onDisable() {
        view.off('canvas-resize', this.resize, this);
        view.off('design-resolution-changed', this.resize, this);
    }
    private resize() {
        const canvas = game.canvas;
        const height = 1080;
        const width = canvas && canvas.height ? height * canvas.width / canvas.height : 1920;
        this.getComponent(UITransform)?.setContentSize(width, height);
        this.garden?.layout(width, height);
        const uiCanvas = this.getComponent(Canvas);
        if (uiCanvas?.cameraComponent) {
            uiCanvas.alignCanvasWithScreen = false;
            uiCanvas.cameraComponent.orthoHeight = height / 2;
            const pos = this.node.worldPosition;
            uiCanvas.cameraComponent.node.setWorldPosition(pos.x, pos.y, 1000);
        }
        for (const child of this.node.children) {
            const widget = child.getComponent(Widget);
            if (!widget) continue;
            widget.enabled = false;
            const size = child.getComponent(UITransform)?.contentSize;
            if (!size) continue;
            const halfWidth = size.width * child.scale.x / 2;
            const halfHeight = size.height * child.scale.y / 2;
            if (child.name === 'BZCW_ControlHelp') child.setPosition(-width / 2 + 24 + halfWidth, height / 2 - 16 - halfHeight, 0);
            if (child.name === 'BZCW_ActionStatus') child.setPosition(width / 2 - 24 - halfWidth, height / 2 - 20 - halfHeight, 0);
            if (child.name === 'BZCW_MovementPad') child.setPosition(-width / 2 + 24 + halfWidth, -height / 2 + 20 + halfHeight, 0);
            if (child.name === 'BZCW_ActionButtons') child.setPosition(width / 2 - 24 - halfWidth, -height / 2 + 20 + halfHeight, 0);
            if (child.name === 'MoveAre') child.setPosition(-width / 2 + widget.left + halfWidth, -height / 2 + widget.bottom + halfHeight, 0);
        }
    }
}
