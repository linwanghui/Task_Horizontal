import { _decorator, Component, Node, Camera, SkeletalAnimation, Animation, Vec3, Quat, Mat3, geometry, MeshRenderer, SkinnedMeshRenderer, Mesh, Skeleton, Material, BoxCollider, input, Input, EventKeyboard, EventMouse, KeyCode, Label } from 'cc';
import { BZCW_ThrowFlight } from './BZCW_ThrowFlight';
const { ccclass, property } = _decorator;
const MIN_CAMERA_DISTANCE = 3;
const CAMERA_PADDING = 0.16;
const CAMERA_RAY_OFFSETS = [[0, 0], [-1, -1], [-1, 1], [1, -1], [1, 1]];
const PLAYER_RADIUS = 0.28;
const PLAYER_HEIGHT = 1.65;
// The right hand swings forward through frame 27 of the 24 FPS Throw clip.
const THROW_RELEASE_TIME = 27 / 24;
const CONTACT_EPSILON = 0.0001;
// Shared center of the closed hand poses in the PullUp clip, relative to the visual root.
const PULL_UP_GRIP = new Vec3(.01, 1.612, .047);
type Axis = 'x' | 'y' | 'z';

function easeBetween(start: number, end: number, value: number) {
    const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
    return t * t * (3 - 2 * t);
}

@ccclass('BZCW_PlayerController')
export class BZCW_PlayerController extends Component {
    @property(Node) visual: Node | null = null;
    @property(Mesh) alternateMesh: Mesh | null = null;
    @property(Skeleton) alternateSkeleton: Skeleton | null = null;
    @property(Material) alternateMaterial: Material | null = null;
    @property(Camera) camera: Camera | null = null;
    @property(Node) cameraRig: Node | null = null;
    @property(Label) status: Label | null = null;
    @property speed = 5;
    @property runMultiplier = 1.6;
    @property jumpSpeed = 7.5;
    @property gravity = 22;
    @property cameraDistance = MIN_CAMERA_DISTANCE;
    @property([Node]) cameraObstacles: Node[] = [];
    @property(Node) obstacleRoot: Node | null = null;
    @property(BZCW_ThrowFlight) throwFlight: BZCW_ThrowFlight | null = null;
    @property lobbyForwardEdge = 17.52;
    @property({ min: 0.1, tooltip: '接近大厅前沿时显示投掷入口的距离（米）' }) throwEdgeDistance = 1.15;
    @property yaw = 0;
    @property pitch = 18;
    private animation: SkeletalAnimation | null = null;
    private skinRenderer: SkinnedMeshRenderer | null = null;
    private originalSkin: { mesh: Mesh; skeleton: Skeleton; materials: Material[] } | null = null;
    characterIndex = 0;
    private keys = new Set<number>();
    private touchAxes = new Map<string, Vec3>();
    private velocity = new Vec3();
    private home = new Vec3();
    private vertical = 0;
    private grounded = true;
    private holdingBar = false;
    private onPullUpRep: (() => void) | null = null;
    private trainingSpeed = 1;
    private pullUpBaseSpeed = 1;
    private trainingGroundY = 0;
    private readonly gripOffset = new Vec3();
    private jumpRequested = false;
    private rightMouse = false;
    private preview = '';
    private previewTime = 0;
    private current = '';
    private forward = new Vec3();
    private right = new Vec3();
    private position = new Vec3();
    private facing = new Quat();
    private obstacleRenderers: MeshRenderer[] = [];
    private obstacleBoxes: BoxCollider[] = [];
    private readonly localBox = new geometry.AABB();
    private readonly worldBox = new geometry.AABB();
    private readonly triggerPlayerBox = new geometry.AABB();
    private readonly triggerBox = new geometry.OBB();
    private readonly obstacleMin = new Vec3();
    private readonly obstacleMax = new Vec3();
    private cameraRay = new geometry.Ray();
    private cameraBack = new Vec3();
    private cameraRight = new Vec3();
    private cameraUp = new Vec3();
    private flightCameraPosition = new Vec3();
    private flightLookPosition = new Vec3();
    private readonly aimCameraPosition = new Vec3();
    private readonly aimLookPosition = new Vec3();
    private readonly cameraBank = new Quat();
    private aimViewActive = false;
    private normalFov = 62;
    private resolvedCameraDistance = MIN_CAMERA_DISTANCE;
    private rayOptions = { mode: geometry.ERaycastMode.CLOSEST, doubleSided: true, distance: 0 };
    private labels: Record<string, string> = { Jump: '跳跃', PullUp: '拉单杠', Run: '跑步', Throw: '投掷', Idle: '待机' };

    onLoad() {
        this.cameraRig = this.cameraRig || this.camera?.node.parent || null;
        this.normalFov = this.camera?.fov ?? this.normalFov;
        this.animation = this.visual?.getComponent(SkeletalAnimation) || this.visual?.getComponentInChildren(SkeletalAnimation) || null;
        this.skinRenderer = this.visual?.getComponentsInChildren(SkinnedMeshRenderer)[0] ?? null;
        if (this.skinRenderer?.mesh && this.skinRenderer.skeleton) {
            this.originalSkin = { mesh: this.skinRenderer.mesh, skeleton: this.skinRenderer.skeleton, materials: [...this.skinRenderer.sharedMaterials] };
        }
        this.home.set(this.node.worldPosition);
        if (this.animation) {
            this.animation.playOnLoad = false;
            this.animation.on(Animation.EventType.FINISHED, this.onFinished, this);
            this.animation.on(Animation.EventType.LASTFRAME, this.onAnimationLoop, this);
        }
        this.play('Idle');
        this.updateCameraRotation();
    }
    start() {
        this.obstacleRenderers = this.cameraObstacles.flatMap(node => node.getComponentsInChildren(MeshRenderer));
        this.obstacleBoxes = this.obstacleRoot?.getComponentsInChildren(BoxCollider) || [];
        this.resolvedCameraDistance = this.cameraDistance;
        this.lateUpdate(0);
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
        this.aimViewActive = false;
        this.restoreCameraFov();
    }
    onDestroy() {
        this.animation?.off(Animation.EventType.FINISHED, this.onFinished, this);
        this.animation?.off(Animation.EventType.LASTFRAME, this.onAnimationLoop, this);
    }
    private keyDown(e: EventKeyboard) {
        const wasDown = this.keys.has(e.keyCode); this.keys.add(e.keyCode);
        if (wasDown) return;
        if (e.keyCode === KeyCode.SPACE) this.requestJump();
        if (e.keyCode === KeyCode.HOME) this.resetPlayer();
        if (e.keyCode === KeyCode.KEY_P) this.gardenAction?.('Cheats');
        const actions = ['Jump', 'PullUp', 'Run', 'Throw', 'Idle'];
        const index = e.keyCode - KeyCode.DIGIT_1;
        if (index >= 0 && index < actions.length) this.onAction(null, actions[index]);
    }
    private keyUp(e: EventKeyboard) { this.keys.delete(e.keyCode); }
    private mouseDown(e: EventMouse) { if (e.getButton() === 2) this.rightMouse = true; }
    private mouseUp(e: EventMouse) { if (e.getButton() === 2) this.rightMouse = false; }
    private mouseMove(e: EventMouse) {
        if (!this.rightMouse) return;
        this.rotateView(e.getDeltaX(), e.getDeltaY());
    }
    rotateView(deltaX: number, deltaY: number) {
        if (this.throwLocked) return;
        this.yaw -= deltaX * 0.2;
        this.pitch = Math.max(-10, Math.min(65, this.pitch - deltaY * 0.2));
    }
    private mouseWheel(e: EventMouse) { this.cameraDistance = Math.max(MIN_CAMERA_DISTANCE, Math.min(12, this.cameraDistance - e.getScrollY() * 0.005)); }
    setTouchAxis(id: string, x: number, z: number) {
        if (x || z) {
            this.touchAxes.set(id, new Vec3(x, 0, z));
            if (!this.throwFlight?.busy) this.preview = '';
        }
        else this.touchAxes.delete(id);
    }
    requestJump() {
        if (this.holdingBar || this.trainingUpgradeOpen || this.throwPanelOpen || this.throwLocked) return;
        this.preview = '';
        this.jumpRequested = true;
    }
    get canTrain() {
        return this.enabledInHierarchy && this.grounded && !this.jumpRequested &&
            !this.throwFlight?.busy && !this.throwFlight?.captureTarget;
    }
    get isPullingUp() { return this.holdingBar && this.enabledInHierarchy; }
    equipCharacter(index: number): boolean {
        const renderer = this.skinRenderer;
        const original = this.originalSkin;
        if (!renderer || !original || this.holdingBar || this.throwFlight?.busy || (index !== 0 && index !== 1)) return false;
        if (index === this.characterIndex) return true;
        const mesh = index === 0 ? original.mesh : this.alternateMesh;
        const skeleton = index === 0 ? original.skeleton : this.alternateSkeleton;
        const material = this.alternateMaterial;
        if (!mesh || !skeleton || (index === 1 && !material)) return false;
        renderer.mesh = mesh;
        renderer.skeleton = skeleton;
        renderer.sharedMaterials = index === 0 ? original.materials : [material!];
        this.characterIndex = index;
        return true;
    }
    get atThrowEdge() {
        const route = this.throwFlight?.route;
        return !!route && this.grounded && !this.holdingBar
            && route.logicalZ(this.node.worldPosition.z) >= this.lobbyForwardEdge - PLAYER_RADIUS - this.throwEdgeDistance;
    }
    get visualHeight() {
        const renderer = this.skinRenderer;
        const bounds = renderer?.mesh?.struct;
        return renderer && bounds?.minPosition && bounds.maxPosition
            ? (bounds.maxPosition.y - bounds.minPosition.y) * Math.abs(renderer.node.worldScale.y)
            : PLAYER_HEIGHT;
    }
    gripBar(center: Readonly<Vec3>, rotation: Readonly<Quat>, onRep: () => void): boolean {
        const state = this.animation?.getState('PullUp');
        if (this.holdingBar || !this.canTrain || !this.visual || !state || state.duration <= 0 || state.speed <= 0) return false;
        this.trainingGroundY = this.node.worldPosition.y;
        this.visual.setWorldRotation(rotation);
        Vec3.multiply(this.gripOffset, PULL_UP_GRIP, this.visual.worldScale);
        Vec3.transformQuat(this.gripOffset, this.gripOffset, rotation);
        this.gripOffset.add(this.visual.worldPosition);
        this.position.set(center).subtract(this.gripOffset).add(this.node.worldPosition);
        this.node.setWorldPosition(this.position);
        this.vertical = 0;
        this.holdingBar = true;
        this.onPullUpRep = onRep;
        this.preview = '';
        this.current = 'PullUp';
        this.pullUpBaseSpeed = state.speed;
        state.speed = this.pullUpBaseSpeed * this.trainingSpeed;
        this.animation!.play('PullUp');
        if (this.status) this.status.string = '当前动作：拉单杠';
        return true;
    }
    stopPullUp() {
        if (this.preview === 'PullUp') this.preview = '';
        if (!this.holdingBar) return;
        this.holdingBar = false;
        const state = this.animation?.getState('PullUp');
        if (state) state.speed = this.pullUpBaseSpeed;
        this.onPullUpRep = null;
        this.position.set(this.node.worldPosition);
        this.position.y = this.trainingGroundY;
        this.node.setWorldPosition(this.position);
        this.play('Idle', true);
    }

    setTrainingSpeed(multiplier: number) {
        this.trainingSpeed = multiplier;
        const state = this.animation?.getState('PullUp');
        if (this.holdingBar && state) state.speed = this.pullUpBaseSpeed * multiplier;
    }
    gardenAction: ((action: string) => void) | null = null;
    trainingUpgradeOpen = false;
    throwPanelOpen = false;
    private get throwLocked() {
        return !!(this.throwFlight?.busy || this.throwFlight?.captureTarget);
    }

    overlapsTrigger(collider: BoxCollider, margin: number) {
        const playerBox = this.triggerPlayerBox;
        playerBox.center.set(this.node.worldPosition).add3f(0, PLAYER_HEIGHT / 2, 0);
        playerBox.halfExtents.set(PLAYER_RADIUS + margin, PLAYER_HEIGHT / 2, PLAYER_RADIUS + margin);
        const box = this.triggerBox;
        const node = collider.node;
        const scale = node.worldScale;
        Vec3.transformMat4(box.center, collider.center, node.worldMatrix);
        box.halfExtents.set(collider.size).multiply3f(Math.abs(scale.x) / 2, Math.abs(scale.y) / 2, Math.abs(scale.z) / 2);
        Mat3.fromQuat(box.orientation, node.worldRotation);
        return geometry.intersect.aabbWithOBB(playerBox, box) !== 0;
    }

    onAction(_event: unknown, name: string) {
        if (this.gardenAction && (name === 'Throw' || name === 'PullUp')) {
            this.gardenAction(name);
            return;
        }
        this.playAction(name);
    }
    handSocket(side: 'R' | 'L') {
        if (!this.animation) return null;
        const path = `Root_M/Spine1_M/Chest_M/Scapula_${side}/Shoulder_${side}/Elbow_${side}/Wrist_${side}`;
        // The live skeleton already updates the joint. Runtime-created sockets are not registered in this mode.
        return this.animation.useBakedAnimation
            ? this.animation.createSocket(path)
            : this.animation.node.getChildByPath(path);
    }
    playAction(name: string, throwStrength?: number, armPower?: number, bait = 0): boolean {
        if (!this.labels[name] || this.trainingUpgradeOpen || this.throwLocked) return false;
        if (name === 'Jump') { this.requestJump(); return true; }
        if (this.holdingBar) return false;
        if (!this.grounded) return false;
        const state = this.animation?.getState(name);
        if (name === 'Throw' && this.throwFlight) {
            if (!state) return false;
            this.visual?.setRotationFromEuler(0, 0, 0);
            const started = this.throwFlight.begin(this.handSocket('R'), bait, throwStrength, armPower);
            if (throwStrength !== undefined && !started) return false;
        }
        this.preview = name;
        this.previewTime = name === 'PullUp' ? (state?.duration || 2) : Number.POSITIVE_INFINITY;
        this.play(name, true);
        return true;
    }
    resetPlayer() {
        if (this.throwLocked) return;
        this.stopPullUp();
        this.throwFlight?.cancel();
        this.position.set(this.home);
        this.position.z = this.throwFlight?.route?.worldZ(this.home.z) ?? this.home.z;
        this.node.setWorldPosition(this.position); this.vertical = 0; this.jumpRequested = false;
        this.grounded = true; this.preview = ''; this.play('Idle');
    }
    private onFinished(_type: string, state: { name: string }) {
        if (state.name === 'PullUp' && this.holdingBar) {
            this.onPullUpRep?.();
            if (this.holdingBar) this.animation?.play('PullUp');
        }
        if (state.name === this.preview && (this.preview === 'Throw' || this.previewTime !== Number.POSITIVE_INFINITY)) this.preview = '';
    }
    private onAnimationLoop(_type: string, state: { name: string }) {
        if (state.name === 'PullUp') this.onPullUpRep?.();
    }
    private play(name: string, restart = false) {
        if (name === this.current && !restart) return;
        const state = this.animation?.getState(name);
        if (!state || !this.animation) return;
        if (name === 'Jump') {
            state.speed = state.duration / (2 * this.jumpSpeed / this.gravity);
            state.setTime(0);
        }
        this.current = name;
        if (name === 'Throw') this.animation.play(name);
        else this.animation.crossFade(name, 0.12);
        if (this.status) this.status.string = `当前动作：${this.labels[name]}  ·  24 FPS`;
    }
    update(dt: number) {
        dt = Math.min(dt, 0.05);
        this.updateCameraRotation();
        if (this.holdingBar) return;
        this.position.set(this.node.worldPosition);
        let x = Number(this.keys.has(KeyCode.KEY_D) || this.keys.has(KeyCode.ARROW_RIGHT)) - Number(this.keys.has(KeyCode.KEY_A) || this.keys.has(KeyCode.ARROW_LEFT));
        let z = Number(this.keys.has(KeyCode.KEY_W) || this.keys.has(KeyCode.ARROW_UP)) - Number(this.keys.has(KeyCode.KEY_S) || this.keys.has(KeyCode.ARROW_DOWN));
        for (const axis of this.touchAxes.values()) { x += axis.x; z += axis.z; }
        if (this.trainingUpgradeOpen || this.throwPanelOpen || this.throwLocked) {
            x = 0; z = 0; this.jumpRequested = false;
        }
        const moving = x !== 0 || z !== 0;
        if (moving) this.preview = '';
        if (this.grounded) this.vertical = 0;
        if (this.jumpRequested && this.grounded) { this.vertical = this.jumpSpeed; this.grounded = false; this.play('Jump', true); }
        this.jumpRequested = false;
        this.vertical -= this.gravity * dt;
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
        this.moveAgainstObstacles(dt);
        this.node.setWorldPosition(this.position);
        if (moving && this.visual) {
            Quat.fromEuler(this.facing, 0, Math.atan2(this.velocity.x, this.velocity.z) * 180 / Math.PI, 0);
            Quat.slerp(this.facing, this.visual.rotation, this.facing, Math.min(1, dt * 14));
            this.visual.setRotation(this.facing);
        }
        if (this.preview) { this.previewTime -= dt; if (this.previewTime <= 0) this.preview = ''; }
        if (this.preview) this.play(this.preview);
        else if (!this.grounded) this.play('Jump');
        else this.play(moving ? 'Run' : 'Idle');
    }
    private moveAgainstObstacles(dt: number) {
        // Sweep along separate axes so diagonal input still slides along a wall.
        this.sweepAxis('x', 'y', 'z', this.velocity.x * dt);
        this.sweepAxis('z', 'x', 'y', this.velocity.z * dt);
        // Keep the player's footprint on the lobby platform, including while jumping.
        const route = this.throwFlight?.route;
        if (route) this.position.z = Math.min(this.position.z, route.worldZ(this.lobbyForwardEdge) - PLAYER_RADIUS);
        const floor = this.home.y;
        const wantedY = this.position.y + this.vertical * dt;
        this.sweepAxis('y', 'x', 'z', this.vertical * dt);
        this.grounded = this.vertical <= 0 &&
            (this.position.y <= floor || this.position.y > wantedY + CONTACT_EPSILON);
        this.position.y = Math.max(floor, this.position.y);
        if (this.grounded || this.position.y < wantedY - CONTACT_EPSILON) this.vertical = 0;
    }
    private sweepAxis(axis: Axis, other1: Axis, other2: Axis, delta: number) {
        if (delta === 0) return;
        const start = this.position[axis];
        let end = start + delta;
        for (const collider of this.obstacleBoxes) {
            if (!collider.enabledInHierarchy || collider.isTrigger) continue;
            this.localBox.center.set(collider.center);
            Vec3.multiplyScalar(this.localBox.halfExtents, collider.size, 0.5);
            geometry.AABB.transform(this.worldBox, this.localBox, collider.node.worldMatrix);
            this.worldBox.getBoundary(this.obstacleMin, this.obstacleMax);
            // Expand the box by the player's footprint, using the player's feet as the reference point.
            this.obstacleMin.subtract3f(PLAYER_RADIUS, PLAYER_HEIGHT, PLAYER_RADIUS);
            this.obstacleMax.add3f(PLAYER_RADIUS, 0, PLAYER_RADIUS);
            if (this.position[other1] <= this.obstacleMin[other1] + CONTACT_EPSILON ||
                this.position[other1] >= this.obstacleMax[other1] - CONTACT_EPSILON ||
                this.position[other2] <= this.obstacleMin[other2] + CONTACT_EPSILON ||
                this.position[other2] >= this.obstacleMax[other2] - CONTACT_EPSILON) continue;
            const min = this.obstacleMin[axis], max = this.obstacleMax[axis];
            if (delta > 0 && start <= min + CONTACT_EPSILON) end = Math.min(end, Math.max(start, min));
            if (delta < 0 && start >= max - CONTACT_EPSILON) end = Math.max(end, Math.min(start, max));
        }
        this.position[axis] = end;
    }
    lateUpdate(dt: number) {
        const flight = this.throwFlight;
        const throwTime = this.animation?.getState('Throw')?.time ?? 0;
        // The animation system has already written the current wrist pose.
        if (flight?.windingUp && throwTime >= THROW_RELEASE_TIME) flight.release();
        if (!this.camera || !this.cameraRig) return;
        if (flight?.windingUp) {
            this.updateAimCamera(dt, throwTime);
            return;
        }
        this.aimViewActive = false;
        const captureView = flight?.captureView;
        const target = flight?.cameraTarget;
        if (captureView) {
            this.restoreCameraFov();
            this.camera.node.setWorldPosition(captureView.position);
            this.camera.node.lookAt(captureView.lookAt);
            return;
        }
        if (target && flight) {
            this.updateFlightCamera(flight, target);
            return;
        }
        this.restoreCameraFov();
        this.camera.node.setRotationFromEuler(0, 0, 0);
        const availableDistance = this.getClearCameraDistance(this.camera, this.cameraRig);
        // Retract immediately on a hit and ease outward after the wall clears.
        this.resolvedCameraDistance = Math.min(availableDistance,
            this.resolvedCameraDistance + (availableDistance - this.resolvedCameraDistance) * (1 - Math.exp(-12 * dt)));
        this.camera.node.setPosition(0, 0, this.resolvedCameraDistance);
    }

    private updateAimCamera(dt: number, throwTime: number) {
        const camera = this.camera!;
        const eye = camera.node;
        if (!this.aimViewActive) {
            this.aimViewActive = true;
            this.aimCameraPosition.set(eye.worldPosition);
            Vec3.scaleAndAdd(this.aimLookPosition, eye.worldPosition, eye.forward, 3);
        }
        // Move around the shoulder as the arm swings through the release pose.
        const swing = easeBetween(.16, THROW_RELEASE_TIME, throwTime);
        const player = this.node.worldPosition;
        this.flightCameraPosition.set(player).add3f(.48 + 1.22 * swing, 1.48 + .12 * swing, -2.65 + 1.7 * swing);
        this.flightLookPosition.set(player).add3f(-.92 * (1 - swing), 1.13, 1.07 - .73 * swing);
        const blend = 1 - Math.exp(-13 * Math.min(dt, .05));
        this.aimCameraPosition.lerp(this.flightCameraPosition, blend);
        this.aimLookPosition.lerp(this.flightLookPosition, blend);
        eye.setWorldPosition(this.aimCameraPosition);
        eye.lookAt(this.aimLookPosition);
        camera.fov += (this.normalFov * (.79 - .09 * swing) - camera.fov) * blend;
    }

    private updateFlightCamera(flight: BZCW_ThrowFlight, target: Node) {
        const camera = this.camera!;
        const progress = flight.flightProgress;
        const chase = easeBetween(0, .2, progress);
        const land = easeBetween(.77, 1, progress);
        const kick = flight.impactProgress;
        const recoil = Math.sin(Math.PI * kick) * (1 - kick);
        const position = target.worldPosition;
        // Follow the projectile directly at high speed so long throws cannot leave the frame.
        this.flightCameraPosition.set(position).add3f(
            .46 * (1 - chase) + .78 * land, 1.42 + 1.48 * chase - 1.36 * land + .27 * recoil,
            -3.1 - 1.62 * chase + 1.3 * land,
        );
        this.flightLookPosition.set(position).add3f(0, .12 + .28 * chase - .2 * land, .72 + 2.22 * chase - 2.5 * land);
        camera.node.setWorldPosition(this.flightCameraPosition);
        camera.node.lookAt(this.flightLookPosition);
        const roll = Math.sin(Math.PI * chase) * 2.2 - 1.35 * recoil;
        camera.node.rotate(Quat.fromEuler(this.cameraBank, 0, 0, roll));
        camera.fov = this.normalFov * (.8 + .32 * chase - .24 * land + .035 * recoil);
    }

    private restoreCameraFov() {
        if (this.camera?.isValid && this.camera.fov !== this.normalFov) this.camera.fov = this.normalFov;
    }

    private updateCameraRotation() {
        if (!this.camera || !this.cameraRig) return;
        this.cameraRig.setRotationFromEuler(-this.pitch, this.yaw, 0);
        if (!this.aimViewActive && !this.throwFlight?.cameraTarget) this.camera.node.setRotationFromEuler(0, 0, 0);
    }
    private getClearCameraDistance(camera: Camera, rig: Node) {
        let clearDistance = this.cameraDistance;
        this.cameraRay.o.set(rig.worldPosition);
        Vec3.negate(this.cameraBack, rig.forward);
        this.cameraRight.set(rig.right);
        this.cameraUp.set(rig.up);
        const aspect = camera.camera.aspect;
        const halfFovSize = camera.near * Math.tan(camera.fov * Math.PI / 360);
        const halfWidth = halfFovSize * (camera.fovAxis === Camera.FOVAxis.VERTICAL ? aspect : 1) + CAMERA_PADDING;
        const halfHeight = halfFovSize / (camera.fovAxis === Camera.FOVAxis.HORIZONTAL ? aspect : 1) + CAMERA_PADDING;

        // Test the view center and the near-plane corners against render meshes, independently of physics.
        for (const [x, y] of CAMERA_RAY_OFFSETS) {
            Vec3.multiplyScalar(this.cameraRay.d, this.cameraBack, this.cameraDistance);
            Vec3.scaleAndAdd(this.cameraRay.d, this.cameraRay.d, this.cameraRight, x * halfWidth);
            Vec3.scaleAndAdd(this.cameraRay.d, this.cameraRay.d, this.cameraUp, y * halfHeight);
            const worldToOrbitDistance = this.cameraDistance / this.cameraRay.d.length();
            this.cameraRay.d.normalize();
            for (const renderer of this.obstacleRenderers) {
                const model = renderer.model;
                if (!renderer.enabledInHierarchy || !model) continue;
                this.rayOptions.distance = clearDistance / worldToOrbitDistance;
                const hit = geometry.intersect.rayModel(this.cameraRay, model, this.rayOptions);
                if (hit > 0) clearDistance = Math.min(clearDistance, Math.max(0, hit * worldToOrbitDistance - CAMERA_PADDING));
            }
        }
        return clearDistance;
    }
}
