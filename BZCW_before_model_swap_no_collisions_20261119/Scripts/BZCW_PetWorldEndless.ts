import { _decorator, Component, Node, Prefab, instantiate, Vec3 } from 'cc';
import { BZCW_PetWorldArea } from './BZCW_PetWorldArea';
const { ccclass, property } = _decorator;
type Slot = { node: Node, template: number, start: number, end: number };

@ccclass('BZCW_PetWorldEndless')
export class BZCW_PetWorldEndless extends Component {
    @property([Prefab]) areas: Prefab[] = [];
    @property(Node) player: Node | null = null;
    @property aheadCount = 6;
    @property behindCount = 2;
    @property seed = 20261118;
    @property randomOrder = false;
    @property startZ = 12;
    @property floatingOriginDistance = 800;
    @property poolLimit = 12;
    private active: Slot[] = [];
    private pool: Slot[] = [];
    private cursor = 0;
    private sequence = 0;
    private state = 1;
    private travelled = 0;
    private ready = false;
    get activeCount() { return this.active.length; }
    get pooledCount() { return this.pool.length; }
    get generatedCount() { return this.sequence; }
    get distanceTravelled() { return this.travelled + (this.player?.worldPosition.z || 0); }
    start() { this.initialize(); }
    initialize() {
        if (this.ready || !this.areas.length) return;
        this.ready = true; this.cursor = this.startZ; this.state = this.seed >>> 0 || 1;
        this.advanceTo(this.player?.worldPosition.z || 0);
    }
    private nextTemplate() {
        if (!this.randomOrder) return this.sequence % this.areas.length;
        this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
        return this.state % this.areas.length;
    }
    private spawn() {
        const template = this.nextTemplate();
        const cached = this.pool.findIndex(s => s.template === template);
        const node = cached >= 0 ? this.pool.splice(cached, 1)[0].node : instantiate(this.areas[template]);
        node.setParent(this.node); node.active = true; node.setPosition(0, 0, this.cursor);
        const length = node.getComponent(BZCW_PetWorldArea)?.length || 20.67515;
        this.active.push({node, template, start: this.cursor, end: this.cursor + length});
        this.cursor += length; this.sequence++;
    }
    advanceTo(z: number) {
        if (!this.ready) { this.initialize(); return; }
        const nominal = this.areas[0]?.data?.getComponent(BZCW_PetWorldArea)?.length || 20.67515;
        // Recycle first so the number of active instances remains bounded while travelling.
        const retire = () => {
            while (this.active.length && this.active[0].end < z - this.behindCount * nominal) {
                const old = this.active.shift()!; old.node.active = false;
                if (this.pool.length < this.poolLimit) this.pool.push(old); else old.node.destroy();
            }
        };
        retire();
        while (this.cursor < z + this.aheadCount * nominal || !this.active.length) { this.spawn(); retire(); }
    }
    update() {
        if (!this.ready || !this.player) return;
        let z = this.player.worldPosition.z;
        this.advanceTo(z);
        if (this.floatingOriginDistance > 0 && z > this.floatingOriginDistance) {
            const shift = Math.floor(z / this.floatingOriginDistance) * this.floatingOriginDistance;
            const p = this.player.worldPosition.clone(); p.z -= shift; this.player.setWorldPosition(p);
            for (const slot of this.active) {
                slot.start -= shift; slot.end -= shift;
                slot.node.setPosition(slot.node.position.x, slot.node.position.y, slot.node.position.z - shift);
            }
            this.cursor -= shift; this.travelled += shift;
        }
    }
    reset() {
        for (const s of [...this.active, ...this.pool]) s.node.destroy();
        this.active = []; this.pool = []; this.ready = false; this.sequence = 0; this.travelled = 0;
        this.initialize();
    }
    onDestroy() { this.active = []; this.pool = []; }
}
