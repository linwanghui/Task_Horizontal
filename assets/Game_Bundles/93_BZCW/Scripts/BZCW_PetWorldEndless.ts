import { _decorator, Component, Node, Prefab, instantiate, Vec3 } from 'cc';
import { BZCW_PetWorldArea } from './BZCW_PetWorldArea';
const { ccclass, property } = _decorator;

// The camera can turn around during capture and sit several metres behind its subject.
const TRACKING_CAMERA_MARGIN = 12;

const AREA_NAMES: Record<string, string> = {
    Forest: '森林',
    Snow: '雪地',
    Desert: '沙漠',
    Mushroom: '蘑菇林',
    Swamp: '沼泽',
    Crystal: '水晶区',
};

type Template = { prefab: Prefab; start: number; entry: Vec3; length: number };
type Slot = { node: Node; template: number };

@ccclass('BZCW_PetWorldEndless')
export class BZCW_PetWorldEndless extends Component {
    @property([Prefab]) areas: Prefab[] = [];
    @property(Node) player: Node | null = null;
    @property([Node]) lobbyRoots: Node[] = [];
    @property aheadCount = 5;
    @property behindCount = 1;
    @property seed = 20261118;
    @property randomOrder = false;
    @property startZ = 18.62307459317831;
    @property terrainY = -6.100432815;
    @property rampTopZ = 17.8;
    @property floatingOriginDistance = 800;
    @property poolLimit = 8;

    trackingTarget: Node | null = null;
    private readonly active = new Map<number, Slot>();
    private readonly pool: Slot[] = [];
    private readonly wanted = new Set<number>();
    private readonly templates: Template[] = [];
    private readonly position = new Vec3();
    private routeLength = 0;
    private offset = 0;
    private generated = 0;
    get activeCount() { return this.active.size; }
    get pooledCount() { return this.pool.length; }
    get generatedCount() { return this.generated; }
    get distanceTravelled() { return this.logicalZ(this.player?.worldPosition.z ?? 0); }

    start() { this.initialize(); }
    initialize() {
        if (this.templates.length) return;
        const ordered = this.areas.slice();
        if (this.randomOrder) {
            let state = this.seed >>> 0;
            for (let i = ordered.length - 1; i > 0; --i) {
                state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
                const j = state % (i + 1);
                [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
            }
        }
        for (const prefab of ordered) {
            const area = prefab.data.getComponent(BZCW_PetWorldArea);
            const entry = area?.entry?.position.clone() || new Vec3();
            const length = (area?.exit ? area.exit.position.z - entry.z : area?.length) || 20.67515;
            if (!Number.isFinite(length) || length <= 0) continue;
            this.templates.push({ prefab, start: this.routeLength, entry, length });
            this.routeLength += length;
        }
        if (this.templates.length) this.advanceTo(this.player?.worldPosition.z ?? 0);
    }

    logicalZ(worldZ: number) { return worldZ + this.offset; }
    worldZ(logicalZ: number) { return logicalZ - this.offset; }

    getAreaTarget(index: number, progress: number): number | null {
        const count = this.templates.length;
        if (!count) return null;
        const segment = this.templates[index % count];
        return this.startZ + Math.floor(index / count) * this.routeLength + segment.start + segment.length * progress;
    }

    getAreaName(worldZ: number): string | null {
        const count = this.templates.length;
        if (!count) return null;
        const { prefab } = this.templates[this.segmentAt(this.logicalZ(worldZ)) % count];
        return AREA_NAMES[prefab.name.split('_').pop() ?? ''] ?? null;
    }

    private segmentAt(z: number) {
        const progress = Math.max(0, z - this.startZ);
        const cycle = Math.floor(progress / this.routeLength);
        const localZ = progress - cycle * this.routeLength;
        let i = this.templates.length - 1;
        while (i > 0 && this.templates[i].start > localZ) --i;
        return cycle * this.templates.length + i;
    }

    private addWindow(z: number) {
        const index = this.segmentAt(this.logicalZ(z));
        for (let i = Math.max(0, index - this.behindCount); i <= index + this.aheadCount; ++i) this.wanted.add(i);
    }

    advanceTo(z: number) {
        if (!this.templates.length) return;
        this.wanted.clear();
        this.addWindow(z);
        if (this.trackingTarget?.activeInHierarchy) {
            const z = this.logicalZ(this.trackingTarget.worldPosition.z);
            const fogEnd = this.node.scene!.globals.fog.fogEnd;
            const radius = fogEnd + TRACKING_CAMERA_MARGIN;
            const first = this.segmentAt(z - radius);
            const last = this.segmentAt(z + radius);
            for (let i = first; i <= last; ++i) this.wanted.add(i);
        }
        for (const [index, slot] of this.active) {
            if (this.wanted.has(index)) continue;
            this.active.delete(index);
            slot.node.active = false;
            if (this.pool.length < this.poolLimit) this.pool.push(slot);
            else slot.node.destroy();
        }
        for (const index of this.wanted) {
            if (!this.active.has(index)) this.spawn(index);
        }
    }

    private spawn(index: number) {
        const count = this.templates.length;
        const template = index % count;
        const data = this.templates[template];
        const cached = this.pool.findIndex(slot => slot.template === template);
        const node = cached >= 0 ? this.pool.splice(cached, 1)[0].node : instantiate(data.prefab);
        node.setParent(this.node);
        const z = this.startZ + Math.floor(index / count) * this.routeLength + data.start;
        node.setPosition(-data.entry.x, this.terrainY - data.entry.y, this.worldZ(z) - data.entry.z);
        node.active = true;
        this.active.set(index, { node, template });
        ++this.generated;
    }

    update() {
        if (!this.player || !this.templates.length) return;
        const z = this.player.worldPosition.z;
        if (this.floatingOriginDistance > 0 && Math.abs(z) > this.floatingOriginDistance) {
            const shift = Math.trunc(z / this.floatingOriginDistance) * this.floatingOriginDistance;
            this.rebase(shift);
        }
        this.advanceTo(this.player.worldPosition.z);
    }

    private rebase(shift: number) {
        this.offset += shift;
        for (const node of [this.player, this.trackingTarget, ...this.lobbyRoots]) {
            if (!node) continue;
            this.position.set(node.worldPosition);
            this.position.z -= shift;
            node.setWorldPosition(this.position);
        }
        for (const { node } of this.active.values()) node.setPosition(node.position.x, node.position.y, node.position.z - shift);
    }

    reset() {
        if (this.offset) this.rebase(-this.offset);
        for (const slot of this.active.values()) slot.node.destroy();
        for (const slot of this.pool) slot.node.destroy();
        this.active.clear();
        this.pool.length = 0;
        this.generated = 0;
        this.advanceTo(this.player?.worldPosition.z ?? 0);
    }
}
