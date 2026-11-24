import { _decorator, Component, Node, Camera, Canvas, UITransform, Graphics, Color, Vec2, Vec3, Button, input, Input, EventTouch, game, Game, view } from 'cc';
import { BZCW_PlayerController } from './BZCW_PlayerController';
const { ccclass, property } = _decorator;

@ccclass('BZCW_PlayerTouchInput')
export class BZCW_PlayerTouchInput extends Component {
    @property(BZCW_PlayerController) player: BZCW_PlayerController | null = null;
    @property(Node) moveArea: Node | null = null;
    @property(Node) joystickRoot: Node | null = null;
    @property(Node) joystickHandle: Node | null = null;
    @property radius = 84;
    @property deadZone = 0.08;
    private moveId = -1;
    private lookId = -1;
    private camera: Camera | null = null;
    private buttons: Button[] = [];
    private center = new Vec3();
    private screenPoint = new Vec3();
    private worldPoint = new Vec3();
    private localPoint = new Vec3();
    private readonly axisId = 'BZCW_FloatingJoystick';

    onLoad() {
        this.camera = this.getComponent(Canvas)?.cameraComponent || null;
        this.buttons = this.getComponentsInChildren(Button);
        this.drawJoystick();
        this.resetInput();
    }
    onEnable() {
        input.on(Input.EventType.TOUCH_START, this.touchStart, this);
        input.on(Input.EventType.TOUCH_MOVE, this.touchMove, this);
        input.on(Input.EventType.TOUCH_END, this.touchEnd, this);
        input.on(Input.EventType.TOUCH_CANCEL, this.touchEnd, this);
        game.on(Game.EVENT_HIDE, this.resetInput, this);
        view.on('canvas-resize', this.resetInput, this);
    }
    onDisable() {
        input.off(Input.EventType.TOUCH_START, this.touchStart, this);
        input.off(Input.EventType.TOUCH_MOVE, this.touchMove, this);
        input.off(Input.EventType.TOUCH_END, this.touchEnd, this);
        input.off(Input.EventType.TOUCH_CANCEL, this.touchEnd, this);
        game.off(Game.EVENT_HIDE, this.resetInput, this);
        view.off('canvas-resize', this.resetInput, this);
        this.resetInput();
    }
    /** Uses the HUD camera, matching its custom screen adaptation instead of design-resolution coordinates. */
    private toLocal(node: Node, point: Vec2): Vec3 {
        const transform = node.getComponent(UITransform)!;
        this.screenPoint.set(point.x, point.y, 0);
        this.camera!.screenToWorld(this.screenPoint, this.worldPoint);
        return transform.convertToNodeSpaceAR(this.worldPoint, this.localPoint);
    }
    private contains(node: Node, point: Vec2): boolean {
        if (!node.activeInHierarchy) return false;
        const transform = node.getComponent(UITransform);
        if (!transform || !this.camera) return false;
        const p = this.toLocal(node, point);
        const left = -transform.width * transform.anchorX;
        const bottom = -transform.height * transform.anchorY;
        return p.x >= left && p.x <= left + transform.width && p.y >= bottom && p.y <= bottom + transform.height;
    }
    private touchStart(e: EventTouch) {
        if (!this.player || !this.camera || !this.moveArea || !this.joystickRoot) return;
        const point = e.getLocation();
        if (this.node.getChildByName('GardenModalShade')?.activeInHierarchy) return;
        const gardenButtons = this.node.getChildByName('GardenHUD')?.getComponentsInChildren(Button) ?? [];
        const gardenPanelButtons = this.node.getChildByName('GardenPanels')?.getComponentsInChildren(Button) ?? [];
        // Buttons keep their own touch: their presses must never start a camera drag.
        if ([...this.buttons, ...gardenButtons, ...gardenPanelButtons].some(b => b.enabledInHierarchy && this.contains(b.node, point))) return;
        if (this.contains(this.moveArea, point)) {
            if (this.moveId !== -1) return;
            this.moveId = e.getID();
            this.center.set(this.toLocal(this.moveArea, point)); this.center.z = 0;
            this.joystickRoot.setPosition(this.center);
            this.joystickRoot.setScale(1, 1, 1);
            this.joystickHandle?.setPosition(0, 0, 0);
            this.player.setTouchAxis(this.axisId, 0, 0);
        } else if (this.lookId === -1) this.lookId = e.getID();
    }
    private touchMove(e: EventTouch) {
        if (this.node.getChildByName('GardenModalShade')?.activeInHierarchy) {
            if (this.moveId !== -1 || this.lookId !== -1) this.resetInput();
            return;
        }
        if (e.getID() === this.moveId && this.moveArea && this.joystickHandle) {
            const point = this.toLocal(this.moveArea, e.getLocation());
            let x = (point.x - this.center.x) / this.radius;
            let y = (point.y - this.center.y) / this.radius;
            const length = Math.hypot(x, y);
            if (length > 1) { x /= length; y /= length; }
            this.joystickHandle.setPosition(x * this.radius, y * this.radius, 0);
            if (length <= this.deadZone) this.player?.setTouchAxis(this.axisId, 0, 0);
            else {
                const strength = (Math.min(length, 1) - this.deadZone) / (1 - this.deadZone);
                this.player?.setTouchAxis(this.axisId, x / Math.min(length, 1) * strength, y / Math.min(length, 1) * strength);
            }
        } else if (e.getID() === this.lookId) {
            const delta = e.getDelta();
            this.player?.rotateView(delta.x, delta.y);
        }
    }
    private touchEnd(e: EventTouch) {
        if (e.getID() === this.moveId) this.releaseJoystick();
        if (e.getID() === this.lookId) this.lookId = -1;
    }
    private releaseJoystick() {
        this.moveId = -1;
        this.player?.setTouchAxis(this.axisId, 0, 0);
        this.joystickRoot?.setPosition(0, 0, 0);
        this.joystickRoot?.setScale(0.9, 0.9, 1);
        this.joystickHandle?.setPosition(0, 0, 0);
    }
    private resetInput() { this.lookId = -1; this.releaseJoystick(); }

    drawJoystick() {
        if (!this.joystickRoot || !this.joystickHandle) return;
        const base = this.joystickRoot.getComponent(Graphics) || this.joystickRoot.addComponent(Graphics);
        base.clear(); base.fillColor = new Color(18, 39, 57, 115);
        base.circle(0, 0, this.radius + 10); base.fill();
        base.lineWidth = 3; base.strokeColor = new Color(161, 230, 236, 180);
        base.circle(0, 0, this.radius + 10); base.stroke();
        base.lineWidth = 1; base.strokeColor = new Color(191, 240, 247, 70);
        base.circle(0, 0, this.radius * 0.65); base.stroke();
        const thumb = this.joystickHandle.getComponent(Graphics) || this.joystickHandle.addComponent(Graphics);
        thumb.clear(); thumb.fillColor = new Color(84, 214, 208, 235);
        thumb.circle(0, 0, 33); thumb.fill(); thumb.lineWidth = 3;
        thumb.strokeColor = new Color(222, 255, 255, 255); thumb.circle(0, 0, 33); thumb.stroke();
    }
}
