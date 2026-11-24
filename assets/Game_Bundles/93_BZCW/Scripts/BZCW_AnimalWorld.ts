import { Color, geometry, instantiate, Material, Mesh, MeshRenderer, Node, Prefab, primitives, SkeletalAnimation, Texture2D, utils, Vec3 } from 'cc';
import { ANIMALS, BZCW_ANIMAL_SIZES, type AnimalVariant, type OwnedAnimal } from './BZCW_AnimalData';
import type { BZCW_ThrowFlight } from './BZCW_ThrowFlight';

const QUALITY_FINISHES = [
    null,
    { color: new Color(255, 198, 66), roughness: .34, metallic: .65, emissive: new Color(68, 42, 8) },
    { color: new Color(95, 228, 248), roughness: .22, metallic: .24, emissive: new Color(19, 59, 80) },
    { color: new Color(185, 168, 234), roughness: .29, metallic: .30, emissive: new Color(0, 0, 0) },
];
const RAINBOW_QUALITY = 3;
const ADULT_HEIGHT = 1.7;
const PASTURE_HALF_WIDTH = 7.09;
const PASTURE_HALF_DEPTH = 5.69;
const PASTURE_EDGE_PADDING = .75;
const APPROACH_SECONDS = 4.5;
export const CAPTURE_SECONDS = APPROACH_SECONDS + .8;
type Pet = { node: Node; dimensions: Vec3; animation: SkeletalAnimation | null; state: string; goal: Vec3; pause: number };

export function fittedModel(prefab: Prefab, size: number, centered = false) {
    const holder = new Node(prefab.name);
    const model = instantiate(prefab);
    holder.addChild(model);
    const min = new Vec3(Infinity, Infinity, Infinity);
    const max = new Vec3(-Infinity, -Infinity, -Infinity);
    const local = new geometry.AABB(), world = new geometry.AABB();
    const low = new Vec3(), high = new Vec3();
    for (const render of holder.getComponentsInChildren(MeshRenderer)) {
        const bounds = render.mesh?.struct;
        if (!bounds?.minPosition || !bounds.maxPosition) continue;
        geometry.AABB.fromPoints(local, bounds.minPosition, bounds.maxPosition);
        geometry.AABB.transform(world, local, render.node.worldMatrix);
        world.getBoundary(low, high);
        Vec3.min(min, min, low); Vec3.max(max, max, high);
    }
    const dimensions = new Vec3(size, size, size);
    if (Number.isFinite(min.x)) {
        Vec3.subtract(dimensions, max, min);
        const scale = size / Math.max(.001, dimensions.x, dimensions.y, dimensions.z);
        dimensions.multiplyScalar(scale);
        model.setScale(model.scale.x * scale, model.scale.y * scale, model.scale.z * scale);
        model.setPosition(model.position.x * scale - (min.x + max.x) * scale / 2,
            model.position.y * scale - (centered ? (min.y + max.y) / 2 : min.y) * scale,
            model.position.z * scale - (min.z + max.z) * scale / 2);
    }
    return { node: holder, dimensions };
}

export class BZCW_AnimalWorld {
    private readonly herd = new Map<number, Pet>();
    private readonly pasture = new Node('BZCW_PastureAnimals');
    private readonly qualityMaterials = new Map<Material, Material[]>();
    private rainbowTexture: Texture2D | null = null;
    private readonly delta = new Vec3();
    private readonly pastureWorldPoint = new Vec3();
    private catching: Pet | null = null;
    private marker: Node | null = null;
    private ringMesh: Mesh | null = null;
    private ringMaterial: Material | null = null;
    private revealFx: Node | null = null;
    private revealMesh: Mesh | null = null;
    private revealMaterial: Material | null = null;
    private readonly revealColor = new Color(255, 216, 122);
    private readonly landing = new Vec3();
    private readonly approach = new Vec3();
    private readonly arrival = new Vec3();
    private readonly heading = new Vec3();
    private readonly captureView = { position: new Vec3(), lookAt: new Vec3() };
    private revealed = false;

    constructor(parent: Node, private readonly prefabs: Prefab[], private readonly flight: BZCW_ThrowFlight | null,
        private readonly playerHeight: () => number, private readonly pastureRoot: Node | null = null) {
        parent.addChild(this.pasture);
    }

    private make(variant: AnimalVariant): Pet | null {
        const prefab = this.prefabs[variant.species];
        if (!prefab) return null;
        const bodyScale = BZCW_ANIMAL_SIZES[variant.size]?.scale ?? 1;
        const size = ANIMALS[variant.species].size * this.playerHeight() / ADULT_HEIGHT * bodyScale;
        const { node, dimensions } = fittedModel(prefab, size);
        this.applyQuality(node, variant.quality);
        return { node, dimensions, animation: node.getComponentInChildren(SkeletalAnimation), state: '', goal: new Vec3(), pause: 0 };
    }

    private applyQuality(node: Node, quality: number) {
        const finish = QUALITY_FINISHES[quality];
        if (!finish) return;
        const rainbow = quality === RAINBOW_QUALITY;
        for (const renderer of node.getComponentsInChildren(MeshRenderer)) {
            renderer.sharedMaterials.forEach((source, index) => {
                if (!source) return;
                let materials = this.qualityMaterials.get(source);
                if (!materials) {
                    materials = [];
                    this.qualityMaterials.set(source, materials);
                }
                let material = materials[quality];
                if (!material) {
                    material = new Material();
                    material.copy(source, rainbow ? { defines: { USE_EMISSIVE_MAP: true } } : undefined);
                    const color = source.getProperty('mainColor');
                    const value = color instanceof Color ? .44 + .56 * Math.max(color.r, color.g, color.b) / 255 : 1;
                    material.setProperty('mainColor', new Color(finish.color.r * value, finish.color.g * value,
                        finish.color.b * value, color instanceof Color ? color.a : 255));
                    material.setProperty('roughness', finish.roughness);
                    material.setProperty('metallic', finish.metallic);
                    material.setProperty('specularIntensity', .65);
                    if (rainbow) {
                        material.setProperty('emissiveMap', this.getRainbowTexture());
                        material.setProperty('emissiveScale', new Vec3(.45, .45, .45));
                    } else {
                        material.setProperty('emissive', finish.emissive);
                    }
                    materials[quality] = material;
                }
                renderer.setSharedMaterial(material, index);
            });
        }
    }

    private getRainbowTexture() {
        if (this.rainbowTexture) return this.rainbowTexture;
        const edge = 32;
        const pixels = new Uint8Array(edge * edge * 4);
        const color = new Color();
        for (let y = 0; y < edge; y++) {
            for (let x = 0; x < edge; x++) {
                // The hue repeats along both UV axes so the gradient tiles across the mesh.
                color.fromHSV(((x + y) % edge) / edge, .78, 1);
                pixels.set([color.r, color.g, color.b, 255], (y * edge + x) * 4);
            }
        }
        const texture = new Texture2D();
        texture.reset({ width: edge, height: edge });
        texture.uploadData(pixels);
        texture.setWrapMode(Texture2D.WrapMode.REPEAT, Texture2D.WrapMode.REPEAT);
        this.rainbowTexture = texture;
        return texture;
    }

    private animate(pet: Pet, state: 'Idle' | 'Move') {
        if (pet.state === state) return;
        pet.state = state;
        pet.animation?.crossFade(state, 0.12);
    }

    place(animal: OwnedAnimal, placed: boolean) {
        const old = this.herd.get(animal.id);
        if (old) {
            if (!placed) { old.node.destroy(); this.herd.delete(animal.id); }
            return true;
        }
        if (!placed) return true;
        const pet = this.make(animal);
        if (!pet) return false;
        this.pasture.addChild(pet.node);
        this.pickGoal(pet);
        pet.node.setPosition(pet.goal);
        this.pickGoal(pet);
        this.animate(pet, 'Idle');
        this.herd.set(animal.id, pet);
        return true;
    }

    private pickGoal(pet: Pet) {
        // Leave space for the footprint at any facing, including when a giant animal turns.
        const radius = Math.hypot(pet.dimensions.x, pet.dimensions.z) / 2 + PASTURE_EDGE_PADDING;
        const scale = this.pastureRoot?.worldScale ?? Vec3.ONE;
        const halfX = Math.max(0, PASTURE_HALF_WIDTH - radius / Math.abs(scale.x));
        const halfZ = Math.max(0, PASTURE_HALF_DEPTH - radius / Math.abs(scale.z));
        pet.goal.set((Math.random() * 2 - 1) * halfX, .08, (Math.random() * 2 - 1) * halfZ);
        if (this.pastureRoot) {
            Vec3.transformMat4(this.pastureWorldPoint, pet.goal, this.pastureRoot.worldMatrix);
            this.pasture.inverseTransformPoint(pet.goal, this.pastureWorldPoint);
        } else {
            pet.goal.add3f(-9.77, 0, 4.84);
        }
        pet.pause = .5 + Math.random() * 1.4;
    }

    update(dt: number) {
        for (const pet of this.herd.values()) {
            if (pet.pause > 0) { pet.pause -= dt; continue; }
            Vec3.subtract(this.delta, pet.goal, pet.node.position);
            const distance = this.delta.length();
            if (distance < .04) {
                this.animate(pet, 'Idle');
                this.pickGoal(pet);
                continue;
            }
            this.animate(pet, 'Move');
            pet.node.setRotationFromEuler(0, Math.atan2(this.delta.x, this.delta.z) * 180 / Math.PI, 0);
            Vec3.scaleAndAdd(this.delta, pet.node.position, this.delta, Math.min(1, dt * .95 / distance));
            pet.node.setPosition(this.delta);
        }
    }

    startCapture(variant: AnimalVariant) {
        this.endCapture(false);
        const route = this.flight?.route;
        if (!route || !this.flight) return false;
        const pet = this.make(variant);
        if (!pet) return false;
        this.catching = pet;
        this.revealed = false;
        route.node.addChild(pet.node);
        this.landing.set(this.flight.landingPosition);
        this.landing.y = route.terrainY + .06;
        this.heading.set(-.34, 0, -1).normalize();
        Vec3.scaleAndAdd(this.arrival, this.landing, this.heading, -(pet.dimensions.z / 2 + .7));
        Vec3.scaleAndAdd(this.approach, this.arrival, this.heading, -4.5);
        pet.node.setWorldPosition(this.approach);
        pet.node.setRotationFromEuler(0, Math.atan2(this.heading.x, this.heading.z) * 180 / Math.PI, 0);
        this.animate(pet, 'Move');
        this.flight.captureTarget = pet.node;
        route.trackingTarget = pet.node;
        const ring = this.marker = new Node('BZCW_CaptureRing');
        route.node.addChild(ring);
        ring.setWorldPosition(this.landing.x, this.landing.y + .09, this.landing.z);
        const renderer = ring.addComponent(MeshRenderer);
        this.ringMesh ??= utils.createMesh(primitives.torus(1, .035, { radialSegments: 8, tubularSegments: 36 }));
        if (!this.ringMaterial) {
            this.ringMaterial = new Material();
            this.ringMaterial.initialize({ effectName: 'builtin-unlit' });
            this.ringMaterial.setProperty('mainColor', new Color(255, 219, 104, 255));
        }
        renderer.mesh = this.ringMesh;
        renderer.setMaterial(this.ringMaterial, 0);
        this.flight.captureView = this.captureView;
        this.updateCapture(0);
        return true;
    }

    updateCapture(time: number) {
        const pet = this.catching;
        if (!pet) return;
        const p = Math.min(1, time / APPROACH_SECONDS);
        const progress = p * p * (3 - 2 * p);
        Vec3.lerp(this.delta, this.approach, this.arrival, progress);
        pet.node.setWorldPosition(this.delta);
        this.animate(pet, p >= 1 ? 'Idle' : 'Move');
        const { position, lookAt } = this.captureView;
        if (p < 1) {
            const eyeHeight = Math.max(.24, pet.dimensions.y * .82);
            Vec3.scaleAndAdd(position, this.delta, this.heading, pet.dimensions.z / 2 + .12);
            position.y += eyeHeight + .035 * Math.sin(time * 11) * Math.sin(p * Math.PI);
            lookAt.set(this.landing).add3f(0, .16, 0);
            const flash = .85 + .18 * Math.sin(time * 6);
            this.marker?.setScale(flash, 1, flash);
            return;
        }
        if (!this.revealed) {
            this.revealed = true;
            this.flight?.hideFood();
            if (this.marker) this.marker.active = false;
            this.startRevealEffect(pet);
        }
        const distance = Math.max(.85, pet.dimensions.length() * 1.55);
        const revealTime = time - APPROACH_SECONDS;
        this.updateRevealEffect(pet, revealTime);
        const rise = 1 - (1 - Math.min(1, revealTime / .66)) ** 3;
        position.set(this.delta).add3f(-.77 * distance, pet.dimensions.y * .65 + distance * (.23 + .25 * rise), -.64 * distance);
        lookAt.set(this.delta).add3f(0, pet.dimensions.y * .48, 0);
        // Leave room on the left for the result panel.
        const slide = Math.min(1, Math.max(0, (time - APPROACH_SECONDS - .2) / (CAPTURE_SECONDS - APPROACH_SECONDS - .2)));
        const horizontalOffset = .34 * slide * slide * (3 - 2 * slide);
        lookAt.add3f((lookAt.z - position.z) * horizontalOffset, 0, (position.x - lookAt.x) * horizontalOffset);
    }

    private startRevealEffect(pet: Pet) {
        const glow = this.revealFx = new Node('BZCW_RevealGlints');
        pet.node.addChild(glow);
        this.revealMesh ??= utils.createMesh(primitives.box({ width: 1, height: 1, length: 1 }));
        if (!this.revealMaterial) {
            this.revealMaterial = new Material();
            this.revealMaterial.initialize({ effectName: 'builtin-unlit', technique: 3 });
        }
        for (let i = 0; i < 8; ++i) {
            const streak = new Node('GoldGlint');
            glow.addChild(streak);
            const renderer = streak.addComponent(MeshRenderer);
            renderer.mesh = this.revealMesh;
            renderer.setSharedMaterial(this.revealMaterial, 0);
        }
    }

    private updateRevealEffect(pet: Pet, seconds: number) {
        const glow = this.revealFx;
        if (!glow || !this.revealMaterial) return;
        const progress = Math.min(1, seconds / .65);
        glow.active = progress < 1;
        if (!glow.active) return;
        const body = Math.max(.45, pet.dimensions.length());
        const opacity = Math.min(1, progress * 9) * (1 - progress) ** 1.6;
        this.revealColor.a = Math.round(255 * opacity);
        this.revealMaterial.setProperty('mainColor', this.revealColor);
        glow.children.forEach((streak, i) => {
            const angle = i * Math.PI / 4 + .28;
            const radius = body * (.27 + .39 * progress);
            streak.setPosition(Math.cos(angle) * radius, body * (.19 + .58 * progress), Math.sin(angle) * radius);
            streak.setRotationFromEuler(23, -angle * 180 / Math.PI, 15);
            const width = .025 * body * (1 - .65 * progress);
            streak.setScale(width, (i % 2 ? .12 : .2) * body * (1 - progress * .4), width);
        });
    }

    endCapture(hideFood = true) {
        this.catching?.node.destroy();
        this.catching = null;
        this.revealFx = null;
        this.marker?.destroy();
        this.marker = null;
        if (this.flight) {
            this.flight.captureTarget = null;
            this.flight.captureView = null;
            if (hideFood) this.flight.hideFood();
        }
        if (this.flight?.route) this.flight.route.trackingTarget = null;
    }

    destroy() {
        this.endCapture();
        this.pasture.destroy();
        this.herd.clear();
        for (const materials of this.qualityMaterials.values()) {
            materials.forEach(material => material.destroy());
        }
        this.qualityMaterials.clear();
        this.rainbowTexture?.destroy();
        this.ringMesh?.destroy();
        this.ringMaterial?.destroy();
        this.revealMesh?.destroy();
        this.revealMaterial?.destroy();
    }
}
