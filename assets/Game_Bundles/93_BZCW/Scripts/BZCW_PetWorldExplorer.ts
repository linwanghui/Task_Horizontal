import { _decorator, Component, Node, Camera, CapsuleCharacterController, Vec3, input, Input, EventKeyboard, EventMouse, KeyCode } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('BZCW_PetWorldExplorer')
export class BZCW_PetWorldExplorer extends Component {
    @property(Camera) camera: Camera | null = null;
    @property(Node) avatar: Node | null = null;
    @property speed = 6;
    @property flySpeed = 30;
    @property yaw = 0;
    @property pitch = 20;
    @property distance = 6;
    private keys = new Set<number>();
    private right = false;
    private flying = false;
    private vertical = 0;
    private controller: CapsuleCharacterController | null = null;
    private home = new Vec3();
    onLoad() {
        this.controller = this.getComponent(CapsuleCharacterController); this.home.set(this.node.worldPosition);
        input.on(Input.EventType.KEY_DOWN, this.down, this); input.on(Input.EventType.KEY_UP, this.up, this);
        input.on(Input.EventType.MOUSE_DOWN, this.mouseDown, this); input.on(Input.EventType.MOUSE_UP, this.mouseUp, this);
        input.on(Input.EventType.MOUSE_MOVE, this.mouseMove, this); input.on(Input.EventType.MOUSE_WHEEL, this.wheel, this);
    }
    private down(e: EventKeyboard) {
        this.keys.add(e.keyCode);
        if (e.keyCode === KeyCode.TAB) { this.flying = !this.flying; if (this.controller) this.controller.enabled = !this.flying; if (this.avatar) this.avatar.active = !this.flying; }
        if (e.keyCode === KeyCode.HOME) {
            if (this.controller) this.controller.enabled = false;
            this.node.setWorldPosition(this.home);
            if (this.controller) this.controller.enabled = !this.flying;
            this.vertical = 0;
            const generator = this.node.scene?.getComponentInChildren('BZCW_PetWorldEndless') as any;
            generator?.reset();
        }
    }
    private up(e: EventKeyboard) { this.keys.delete(e.keyCode); }
    private mouseDown(e: EventMouse) { if (e.getButton() === 2) this.right = true; }
    private mouseUp(e: EventMouse) { if (e.getButton() === 2) this.right = false; }
    private mouseMove(e: EventMouse) { if (this.right) { this.yaw -= e.getDeltaX() * .23; this.pitch = Math.max(-60, Math.min(75, this.pitch - e.getDeltaY() * .2)); } }
    private wheel(e: EventMouse) { this.distance = Math.max(2.5, Math.min(14, this.distance - e.getScrollY() * .006)); }
    update(dt: number) {
        const axis = (positive: number, negative: number) => Number(this.keys.has(positive)) - Number(this.keys.has(negative));
        const x = axis(KeyCode.KEY_D, KeyCode.KEY_A), z = axis(KeyCode.KEY_W, KeyCode.KEY_S), a = this.yaw * Math.PI / 180;
        const move = new Vec3(x * Math.cos(a) + z * Math.sin(a), 0, z * Math.cos(a) - x * Math.sin(a));
        if (move.lengthSqr() > 1) move.normalize();
        const fast = this.keys.has(KeyCode.SHIFT_LEFT) ? 2 : 1;
        if (this.flying) {
            move.multiplyScalar(this.flySpeed * fast * dt); move.y = axis(KeyCode.KEY_E, KeyCode.KEY_Q) * this.flySpeed * dt;
            this.node.setWorldPosition(Vec3.add(new Vec3(), this.node.worldPosition, move));
        } else if (this.controller) {
            if (this.controller.isGrounded && this.vertical < 0) this.vertical = -2;
            if (this.controller.isGrounded && this.keys.has(KeyCode.SPACE)) this.vertical = 7;
            this.vertical -= 22 * dt; move.multiplyScalar(this.speed * fast * dt); move.y = this.vertical * dt; this.controller.move(move);
            if (this.avatar && (x || z)) this.avatar.setRotationFromEuler(0, Math.atan2(move.x, move.z) * 180 / Math.PI, 0);
        }
        if (this.node.worldPosition.y < -40) { if (this.controller) this.controller.enabled = false; this.node.setWorldPosition(this.home); if (this.controller) this.controller.enabled = !this.flying; this.vertical = 0; }
    }
    lateUpdate() {
        if (!this.camera) return;
        const target = Vec3.add(new Vec3(), this.node.worldPosition, new Vec3(0, 1.5, 0));
        const yaw = this.yaw * Math.PI / 180, pitch = this.pitch * Math.PI / 180;
        if (this.flying) {
            this.camera.node.setWorldPosition(target);
            this.camera.node.lookAt(Vec3.add(new Vec3(), target, new Vec3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))));
        } else {
            this.camera.node.setWorldPosition(target.x - Math.sin(yaw) * Math.cos(pitch) * this.distance, target.y + Math.sin(pitch) * this.distance, target.z - Math.cos(yaw) * Math.cos(pitch) * this.distance);
            this.camera.node.lookAt(target);
        }
    }
    onDestroy() {
        input.off(Input.EventType.KEY_DOWN, this.down, this); input.off(Input.EventType.KEY_UP, this.up, this);
        input.off(Input.EventType.MOUSE_DOWN, this.mouseDown, this); input.off(Input.EventType.MOUSE_UP, this.mouseUp, this);
        input.off(Input.EventType.MOUSE_MOVE, this.mouseMove, this); input.off(Input.EventType.MOUSE_WHEEL, this.wheel, this);
    }
}
