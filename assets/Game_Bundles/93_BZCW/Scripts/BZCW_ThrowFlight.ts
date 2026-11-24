import { _decorator, Component, Node, Prefab, Vec3, Quat, Label, Line, GradientRange, Color } from 'cc';
import { BZCW_PetWorldEndless } from './BZCW_PetWorldEndless';
import { fittedModel } from './BZCW_AnimalWorld';
const { ccclass, property } = _decorator;
const ARC_HEIGHT = 6.5;
const TRAIL_LENGTH = 9;

@ccclass('BZCW_ThrowFlight')
export class BZCW_ThrowFlight extends Component {
    @property(BZCW_PetWorldEndless) route: BZCW_PetWorldEndless | null = null;
    @property([Prefab]) foods: Prefab[] = [];
    @property(Label) report: Label | null = null;
    @property range = 156;
    @property duration = 4.2;
    private projectile: Node | null = null;
    private elapsed = -1;
    private launchZ = 0;
    private launchRange = 0;
    private horizontalDistance = 0;
    private released = false;
    completed = false;
    captureTarget: Node | null = null;
    captureView: { position: Vec3; lookAt: Vec3 } | null = null;
    readonly landingPosition = new Vec3();
    private readonly origin = new Vec3();
    private readonly position = new Vec3();
    private readonly launchRotation = new Quat();
    private readonly spin = new Quat();
    private trail: Line | null = null;
    private readonly trailPoints = Array.from({ length: 10 }, () => new Vec3());
    private foodHalfHeight = 0;

    get busy() { return this.elapsed >= 0; }
    get landedDistance() { return this.completed ? this.horizontalDistance : 0; }
    get cameraTarget() { return this.captureTarget ?? (this.released && this.projectile?.active ? this.projectile : null); }

    begin(hand: Node | null, bait: number, strength = 1, armPowerMultiplier = 1) {
        const food = this.foods[bait];
        if (this.busy || this.captureTarget || !this.route || !food || !hand) return false;
        this.projectile?.destroy();
        const model = fittedModel(food, .32, true);
        this.projectile = model.node;
        this.foodHalfHeight = model.dimensions.y / 2;
        hand.addChild(this.projectile);
        this.projectile.setPosition(0, .06, .08);
        this.released = false;
        this.launchRange = this.range * (0.45 + 0.55 * strength) * armPowerMultiplier;
        this.completed = false;
        this.elapsed = 0;
        if (this.report) this.report.string = '准备投掷';
        return true;
    }

    release() {
        if (!this.busy || this.released || !this.route || !this.projectile) return;
        this.origin.set(this.projectile.worldPosition);
        this.launchZ = this.route.logicalZ(this.origin.z);
        this.horizontalDistance = Math.hypot(this.origin.x, this.launchRange);
        this.projectile.setParent(this.node, true);
        this.launchRotation.set(this.projectile.rotation);
        this.released = true;
        this.route.trackingTarget = this.projectile;
    }

    update(dt: number) {
        if (!this.busy || !this.released || !this.route || !this.projectile) return;
        const flightTime = this.elapsed += dt;
        const progress = Math.min(1, flightTime / this.duration);
        const distance = this.horizontalDistance * progress;
        this.samplePath(this.position, progress);
        this.projectile.setWorldPosition(this.position);
        this.updateTrail(progress, distance);
        Quat.fromEuler(this.spin, flightTime * 170, flightTime * 75, 0);
        Quat.multiply(this.spin, this.launchRotation, this.spin);
        Quat.slerp(this.spin, this.spin, Quat.IDENTITY, Math.max(0, (progress - .9) / .1));
        this.projectile.setRotation(this.spin);
        const playerZ = this.route.player?.worldPosition.z ?? this.route.worldZ(this.launchZ);
        this.route.advanceTo(playerZ);
        if (this.report) this.report.string = progress < 1 ? `飞行 ${Math.floor(distance)} 米` : `投掷距离 ${Math.round(distance)} 米`;
        if (flightTime >= this.duration + 0.45) {
            this.landingPosition.set(this.position);
            this.completed = true;
            this.elapsed = -1;
        }
    }

    private samplePath(out: Vec3, progress: number) {
        const route = this.route!;
        const startY = this.origin.y;
        const endY = route.terrainY + this.foodHalfHeight + .035;
        // Constant horizontal velocity and constant downward acceleration form a parabola.
        const height = startY + (endY - startY) * progress + 4 * ARC_HEIGHT * progress * (1 - progress);
        out.set(this.origin.x * (1 - progress), height, route.worldZ(this.launchZ + this.launchRange * progress));
    }

    private updateTrail(progress: number, distance: number) {
        if (progress >= 1 || distance < .05) {
            if (this.trail) this.trail.node.active = false;
            return;
        }
        if (!this.trail) {
            const node = new Node('BZCW_FoodTrail');
            this.node.addChild(node);
            this.trail = node.addComponent(Line);
            this.trail.worldSpace = true;
            this.trail.width.constant = .11;
            this.trail.color.mode = GradientRange.Mode.Gradient;
            this.trail.color.gradient.setKeys([
                { time: 0, color: new Color(255, 224, 148) },
                { time: 1, color: new Color(255, 251, 220) },
            ], [
                { time: 0, alpha: 0 }, { time: .75, alpha: 230 }, { time: 1, alpha: 255 },
            ]);
        }
        const start = Math.max(0, progress - TRAIL_LENGTH / this.horizontalDistance);
        for (let i = 0; i < this.trailPoints.length; ++i) {
            const sample = start + (progress - start) * i / (this.trailPoints.length - 1);
            this.samplePath(this.trailPoints[i], sample);
        }
        this.trail.positions = this.trailPoints;
        this.trail.node.active = true;
    }

    hideFood() {
        if (this.projectile) this.projectile.active = false;
        if (this.trail) this.trail.node.active = false;
    }

    cancel() {
        this.completed = false;
        this.elapsed = -1;
        this.hideFood();
        this.captureTarget = null;
        this.captureView = null;
        if (this.route) this.route.trackingTarget = null;
        if (this.report) this.report.string = '';
    }

    onDisable() { this.cancel(); }
}
