import { _decorator, Component, Node, Camera, SkeletalAnimation, Animation, Vec3, Quat, input, Input, EventKeyboard, EventMouse, KeyCode, Label } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('BZCW_PlayerController')
export class BZCW_PlayerController extends Component {
    @property(Node) visual: Node | null = null;
    @property(Camera) camera: Camera | null = null;
    @property(Node) cameraRig: Node | null = null;
    @property(Label) status: Label | null = null;
    @property speed = 5;
    @property runMultiplier = 1.6;
    @property jumpSpeed = 7.5;
    @property gravity = 22;
    @property cameraDistance = 6;
    @property yaw = 0;
    @property pitch = 18;
    private animation: SkeletalAnimation | null = null;
    private keys = new Set<number>();
    private touchAxes = new Map<string, Vec3>();
    private velocity = new Vec3();
    private home = new Vec3();
    private vertical = 0;
    private grounded = true;
    private jumpRequested = false;
    private rightMouse = false;
    private preview = '';
    private previewTime = 0;
    private current = '';
    private forward = new Vec3();
    private right = new Vec3();
    private position = new Vec3();
    private facing = new Quat();
    private labels: Record<string, string> = { Jump: '起跳', Fall: '下落', PullUp: '拉单杠', Run: '跑步', Throw: '投掷', Idle: '待机', CarryIdle: '抱动物待机' };

    onLoad() {
        this.animation = this.visual?.getComponent(SkeletalAnimation) || this.visual?.getComponentInChildren(SkeletalAnimation) || null;
        this.home.set(this.node.worldPosition);
        if (this.animation) {
            this.animation.playOnLoad = false;
            this.animation.on(Animation.EventType.FINISHED, this.onFinished, this);
        }
        this.play('Idle');
        this.updateCamera();
    }
    onEnable() {
        input.on(Input.EventType.KEY_DOWN, this.keyDown, this);
        input.on(Input.EventType.KEY_UP, this.keyUp, this);
        input.on(Input.EventType.MOUSE_DOWN, this.mouseDown, this);
        input.on(Input.EventType.MOUSE_UP, this.mouseUp, this);
        input.on(Input.EventType.MOUSE_MOVE, this.mouseMove, this);
        input.on(Input.EventType.MOUSE_WHEEL, this.mouseWheel, this);
    }
    onDisable() {
        input.off(Input.EventType.KEY_DOWN, this.keyDown, this);
        input.off(Input.EventType.KEY_UP, this.keyUp, this);
        input.off(Input.EventType.MOUSE_DOWN, this.mouseDown, this);
        input.off(Input.EventType.MOUSE_UP, this.mouseUp, this);
        input.off(Input.EventType.MOUSE_MOVE, this.mouseMove, this);
        input.off(Input.EventType.MOUSE_WHEEL, this.mouseWheel, this);
        this.keys.clear(); this.touchAxes.clear(); this.rightMouse = false;
    }
    onDestroy() { this.animation?.off(Animation.EventType.FINISHED, this.onFinished, this); }
    private keyDown(e: EventKeyboard) {
        const wasDown = this.keys.has(e.keyCode); this.keys.add(e.keyCode);
        if (wasDown) return;
        if (e.keyCode === KeyCode.SPACE) this.requestJump();
        if (e.keyCode === KeyCode.HOME) this.resetPlayer();
        const actions = ['Jump', 'Fall', 'PullUp', 'Run', 'Throw', 'Idle', 'CarryIdle'];
        const index = e.keyCode - KeyCode.DIGIT_1;
        if (index >= 0 && index < actions.length) this.onAction(null, actions[index]);
    }
    private keyUp(e: EventKeyboard) { this.keys.delete(e.keyCode); }
    private mouseDown(e: EventMouse) { if (e.getButton() === 2) this.rightMouse = true; }
    private mouseUp(e: EventMouse) { if (e.getButton() === 2) this.rightMouse = false; }
    private mouseMove(e: EventMouse) {
        if (!this.rightMouse) return;
        this.yaw -= e.getDeltaX() * 0.2;
        this.pitch = Math.max(-10, Math.min(65, this.pitch - e.getDeltaY() * 0.2));
    }
    private mouseWheel(e: EventMouse) { this.cameraDistance = Math.max(3, Math.min(12, this.cameraDistance - e.getScrollY() * 0.005)); }
    setTouchAxis(id: string, x: number, z: number) {
        if (x || z) { this.touchAxes.set(id, new Vec3(x, 0, z)); this.preview = ''; }
        else this.touchAxes.delete(id);
    }
    requestJump() { this.preview = ''; this.jumpRequested = true; }
    onAction(_event: unknown, name: string) {
        if (!this.labels[name]) return;
        if (name === 'Jump') { this.requestJump(); return; }
        this.preview = name;
        const state = this.animation?.getState(name);
        this.previewTime = ['Throw', 'PullUp'].includes(name) ? (state?.duration || 2) : Number.POSITIVE_INFINITY;
        this.play(name, true);
    }
    resetPlayer() {
        this.node.setWorldPosition(this.home); this.vertical = 0; this.jumpRequested = false;
        this.grounded = true; this.preview = ''; this.play('Idle');
    }
    private onFinished() { if (this.preview && this.previewTime !== Number.POSITIVE_INFINITY) this.preview = ''; }
    private play(name: string, restart = false) {
        if (name === this.current && !restart) return;
        if (!this.animation?.getState(name)) return;
        this.current = name;
        this.animation.crossFade(name, 0.12);
        if (this.status) this.status.string = `当前动作：${this.labels[name]}  ·  24 FPS`;
    }
    update(dt: number) {
        dt = Math.min(dt, 0.05);
        this.updateCamera();
        this.position.set(this.node.worldPosition);
        let x = Number(this.keys.has(KeyCode.KEY_D) || this.keys.has(KeyCode.ARROW_RIGHT)) - Number(this.keys.has(KeyCode.KEY_A) || this.keys.has(KeyCode.ARROW_LEFT));
        let z = Number(this.keys.has(KeyCode.KEY_W) || this.keys.has(KeyCode.ARROW_UP)) - Number(this.keys.has(KeyCode.KEY_S) || this.keys.has(KeyCode.ARROW_DOWN));
        for (const axis of this.touchAxes.values()) { x += axis.x; z += axis.z; }
        const moving = x !== 0 || z !== 0;
        if (moving) this.preview = '';
        if (this.grounded) this.vertical = 0;
        if (this.jumpRequested && this.grounded) { this.vertical = this.jumpSpeed; this.grounded = false; this.play('Jump', true); }
        this.jumpRequested = false;
        if (!this.grounded) this.vertical -= this.gravity * dt;
        // Project the camera axes onto the horizontal plane, so W always follows the view.
        this.forward.set(this.camera?.node.forward || Vec3.FORWARD);
        this.right.set(this.camera?.node.right || Vec3.RIGHT);
        this.forward.y = 0; this.right.y = 0;
        this.forward.normalize(); this.right.normalize();
        Vec3.multiplyScalar(this.velocity, this.forward, z);
        Vec3.scaleAndAdd(this.velocity, this.velocity, this.right, x);
        if (this.velocity.lengthSqr() > 1) this.velocity.normalize();
        const speed = this.speed * (this.keys.has(KeyCode.SHIFT_LEFT) || this.keys.has(KeyCode.SHIFT_RIGHT) ? this.runMultiplier : 1);
        this.velocity.multiplyScalar(speed); this.velocity.y = this.vertical;
        Vec3.scaleAndAdd(this.position, this.position, this.velocity, dt);
        // With all collision components removed, the spawn plane is the walking height.
        if (this.position.y <= this.home.y) {
            this.position.y = this.home.y; this.vertical = 0; this.grounded = true;
        }
        this.node.setWorldPosition(this.position);
        if (moving && this.visual) {
            Quat.fromEuler(this.facing, 0, Math.atan2(this.velocity.x, this.velocity.z) * 180 / Math.PI + 180, 0);
            Quat.slerp(this.facing, this.visual.rotation, this.facing, Math.min(1, dt * 14));
            this.visual.setRotation(this.facing);
        }
        if (this.preview) { this.previewTime -= dt; if (this.previewTime <= 0) this.preview = ''; }
        if (this.preview) this.play(this.preview);
        else if (!this.grounded) this.play(this.vertical > 0 ? 'Jump' : 'Fall');
        else this.play(moving ? 'Run' : 'Idle');
    }
    lateUpdate() { this.updateCamera(); }
    private updateCamera() {
        if (!this.camera || !this.cameraRig) return;
        this.cameraRig.setRotationFromEuler(-this.pitch, this.yaw, 0);
        this.camera.node.setPosition(0, 0, this.cameraDistance);
        this.camera.node.setRotationFromEuler(0, 0, 0);
    }
}
