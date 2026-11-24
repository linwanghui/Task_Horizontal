import {
    _decorator, Component, Node, Prefab, Vec3, Quat, Label, Line, GradientRange, Color,
    Material, Mesh, MeshRenderer, primitives, utils,
} from 'cc';
import { BZCW_PetWorldEndless } from './BZCW_PetWorldEndless';
import { fittedModel } from './BZCW_AnimalWorld';
import { BZCW_FOOD_SHOP, BZCW_PROGRESSION } from './BZCW_Constant';
const { ccclass, property } = _decorator;
const ARC_HEIGHT = 6.5;
const TRAIL_LENGTH = 9;
const LANDING_HOLD = .45;
const { baseArmPower, armPowerPerLevel, levelsPerMapArea } = BZCW_PROGRESSION;
const powerPerArea = armPowerPerLevel * levelsPerMapArea;

@ccclass('BZCW_ThrowFlight')
export class BZCW_ThrowFlight extends Component {
    @property(BZCW_PetWorldEndless) route: BZCW_PetWorldEndless | null = null;
    @property([Prefab]) foods: Prefab[] = [];
    @property(Label) report: Label | null = null;
    @property duration = 4.2;
    private projectile: Node | null = null;
    private elapsed = -1;
    private launchZ = 0;
    private targetZ = 0;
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
    private trailHalo: Line | null = null;
    private readonly trailPoints = Array.from({ length: 14 }, () => new Vec3());
    private impact: Node | null = null;
    private impactRing: Node | null = null;
    private readonly impactChips: Node[] = [];
    private readonly impactMeshes: Mesh[] = [];
    private impactMaterial: Material | null = null;
    private readonly impactColor = new Color(255, 221, 144);
    private foodHalfHeight = 0;

    get busy() { return this.elapsed >= 0; }
    get windingUp() { return this.busy && !this.released; }
    get flightProgress() { return this.completed ? 1 : Math.min(1, Math.max(0, this.elapsed / Math.max(.001, this.duration))); }
    get impactProgress() { return Math.min(1, Math.max(0, (this.elapsed - this.duration) / LANDING_HOLD)); }
    get landedDistance() { return this.completed ? this.horizontalDistance : 0; }
    get cameraTarget() { return this.captureTarget ?? (this.released && this.projectile?.active ? this.projectile : null); }

    getThrowTarget(strength: number, armPower: number, foodIndex: number) {
        const area = Math.max(0, Math.floor((armPower - baseArmPower) / powerPerArea));
        const firstPower = area === 0 ? 1 : baseArmPower + area * powerPerArea;
        const nextPower = baseArmPower + (area + 1) * powerPerArea;
        const armProgress = (armPower - firstPower) / (nextPower - firstPower);
        const bonus = BZCW_FOOD_SHOP[foodIndex]?.bonus ?? 0;
        const timing = Math.max(0, Math.min(1, strength));
        // Leave room at both ends so timing and food can only change distance within this area.
        const progress = .14 + (.43 * armProgress + .19 * timing) * (1 + bonus);
        const logicalZ = this.route?.getAreaTarget(area, progress);
        return logicalZ == null ? null : { area, logicalZ };
    }

    begin(hand: Node | null, bait: number, strength = 1, armPower: number = baseArmPower) {
        const food = this.foods[bait];
        if (this.busy || this.captureTarget || !food || !hand) return false;
        const target = this.getThrowTarget(strength, armPower, bait);
        if (!target) return false;
        this.projectile?.destroy();
        const model = fittedModel(food, .32, true);
        this.projectile = model.node;
        this.foodHalfHeight = model.dimensions.y / 2;
        hand.addChild(this.projectile);
        this.projectile.setPosition(0, .06, .08);
        this.released = false;
        this.targetZ = target.logicalZ;
        this.completed = false;
        this.elapsed = 0;
        if (this.report) this.report.string = '准备投掷';
        return true;
    }

    release() {
        if (!this.busy || this.released || !this.route || !this.projectile) return;
        this.origin.set(this.projectile.worldPosition);
        this.launchZ = this.route.logicalZ(this.origin.z);
        this.launchRange = this.targetZ - this.launchZ;
        this.horizontalDistance = Math.hypot(this.origin.x, this.launchRange);
        this.projectile.setParent(this.node, true);
        this.launchRotation.set(this.projectile.rotation);
        this.released = true;
        this.route.trackingTarget = this.projectile;
    }

    update(dt: number) {
        if (!this.busy || !this.released || !this.route || !this.projectile) return;
        const flightTime = this.elapsed += dt;
        const progress = this.flightProgress;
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
        if (progress >= 1) this.updateImpact(this.impactProgress);
        if (flightTime >= this.duration + LANDING_HOLD) {
            this.landingPosition.set(this.position);
            this.completed = true;
            this.elapsed = -1;
            if (this.impact) this.impact.active = false;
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
            if (this.trailHalo) this.trailHalo.node.active = false;
            return;
        }
        const halo = this.trailHalo ??= this.createTrail('BZCW_FoodTrailHalo', .34, 105);
        const core = this.trail ??= this.createTrail('BZCW_FoodTrail', .135, 255);
        const trailLength = TRAIL_LENGTH + Math.min(16, this.horizontalDistance * .042);
        const start = Math.max(0, progress - trailLength / this.horizontalDistance);
        for (let i = 0; i < this.trailPoints.length; ++i) {
            const sample = start + (progress - start) * i / (this.trailPoints.length - 1);
            this.samplePath(this.trailPoints[i], sample);
        }
        halo.positions = core.positions = this.trailPoints;
        halo.node.active = core.node.active = true;
    }

    private createTrail(name: string, width: number, alpha: number) {
        const node = new Node(name);
        this.node.addChild(node);
        const trail = node.addComponent(Line);
        trail.worldSpace = true;
        trail.width.constant = width;
        trail.color.mode = GradientRange.Mode.Gradient;
        trail.color.gradient.setKeys([
            { time: 0, color: new Color(255, 191, 100) },
            { time: 1, color: new Color(255, 248, 218) },
        ], [
            { time: 0, alpha: 0 }, { time: .65, alpha: Math.round(alpha * .75) }, { time: 1, alpha },
        ]);
        return trail;
    }

    private updateImpact(t: number) {
        if (!this.impact) this.createImpact();
        this.impact!.active = true;
        const ground = this.route!.terrainY;
        this.impact!.setWorldPosition(this.position.x, ground + .075, this.position.z);
        this.impactColor.a = Math.round(255 * (1 - t) ** 2);
        this.impactMaterial!.setProperty('mainColor', this.impactColor);
        const travel = 1 - (1 - t) ** 2;
        const radius = .26 + 1.38 * travel;
        this.impactRing!.setScale(radius, .45, radius);
        const rise = Math.sin(Math.PI * t);
        for (let i = 0; i < this.impactChips.length; ++i) {
            const angle = i * (2 * Math.PI / this.impactChips.length);
            const distance = .17 + (i % 2 ? .95 : 1.48) * travel;
            const chip = this.impactChips[i];
            chip.setPosition(Math.cos(angle) * distance, .06 + (i % 2 ? .42 : .65) * rise, Math.sin(angle) * distance);
            const size = (i % 2 ? .082 : .125) * (1 - .58 * t);
            chip.setScale(size, size, size);
            chip.setRotationFromEuler(120 * t, i * 31, 160 * t);
        }
    }

    private createImpact() {
        this.impact = new Node('BZCW_ThrowImpact');
        this.node.addChild(this.impact);
        this.impactMaterial = new Material();
        this.impactMaterial.initialize({ effectName: 'builtin-unlit', technique: 1 });
        const ringMesh = utils.createMesh(primitives.torus(1, .085, { radialSegments: 6, tubularSegments: 32 }));
        const chipMesh = utils.createMesh(primitives.box());
        this.impactMeshes.push(ringMesh, chipMesh);
        const part = (name: string, mesh: Mesh) => {
            const node = new Node(name);
            this.impact!.addChild(node);
            const renderer = node.addComponent(MeshRenderer);
            renderer.mesh = mesh;
            renderer.setSharedMaterial(this.impactMaterial!, 0);
            return node;
        };
        this.impactRing = part('Ring', ringMesh);
        for (let i = 0; i < 8; ++i) this.impactChips.push(part('Chip' + i, chipMesh));
    }

    hideFood() {
        if (this.projectile?.isValid) this.projectile.active = false;
        if (this.trail?.isValid) this.trail.node.active = false;
        if (this.trailHalo?.isValid) this.trailHalo.node.active = false;
        if (this.impact?.isValid) this.impact.active = false;
    }

    cancel() {
        this.completed = false;
        this.elapsed = -1;
        this.hideFood();
        this.captureTarget = null;
        this.captureView = null;
        if (this.route?.isValid) this.route.trackingTarget = null;
        if (this.report?.isValid) this.report.string = '';
    }

    onDisable() { this.cancel(); }

    onDestroy() {
        if (this.impact?.isValid) this.impact.destroy();
        if (this.trail?.isValid) this.trail.node.destroy();
        if (this.trailHalo?.isValid) this.trailHalo.node.destroy();
        if (this.projectile?.isValid) this.projectile.destroy();
        for (const mesh of this.impactMeshes) mesh.destroy();
        this.impactMaterial?.destroy();
    }
}
