import { _decorator, Component, UITransform, Widget, view, game, Canvas } from 'cc';
const { ccclass } = _decorator;

@ccclass('BZCW_PlayerHUD')
export class BZCW_PlayerHUD extends Component {
    onEnable() {
        view.on('canvas-resize', this.resize, this);
        view.on('design-resolution-changed', this.resize, this);
        this.resize();
    }
    start() { this.resize(); }
    lateUpdate() { this.resize(); }
    onDisable() {
        view.off('canvas-resize', this.resize, this);
        view.off('design-resolution-changed', this.resize, this);
    }
    private resize() {
        const canvas = game.canvas;
        const height = 1080;
        const width = canvas && canvas.height ? height * canvas.width / canvas.height : 1920;
        this.getComponent(UITransform)?.setContentSize(width, height);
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
        }
    }
}
