import { Camera, Canvas, Color, Graphics, Label, Material, Mesh, MeshRenderer, Node, Sprite, SpriteFrame, UITransform, Vec3, utils } from 'cc';

const triggerHeight = 1.25;
const priceHeight = .92;
const priceDistance = 16;
const fullTurn = Math.PI * 2;

type MarkerGeometry = { positions: number[]; colors: number[]; indices: number[] };

// Build the ground marks as two meshes so the dashes and pad trim do not need separate renderers.
function addBand(mesh: MarkerGeometry, innerRadius: number, outerRadius: number, innerHeight: number,
    outerHeight: number, color: Color, start = 0, arc = fullTurn, segments = 40) {
    const first = mesh.positions.length / 3;
    for (let step = 0; step <= segments; step++) {
        const angle = start + arc * step / segments;
        const x = Math.cos(angle), z = -Math.sin(angle);
        mesh.positions.push(x * innerRadius, innerHeight, z * innerRadius, x * outerRadius, outerHeight, z * outerRadius);
        for (let vertex = 0; vertex < 2; vertex++) mesh.colors.push(color.r / 255, color.g / 255, color.b / 255, 1);
        if (step === segments) break;
        const i = first + step * 2;
        mesh.indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    }
}

function createTrainingRing(radius: number): Mesh {
    const geometry: MarkerGeometry = { positions: [], colors: [], indices: [] };
    const dashCount = 12;
    const spacing = fullTurn / dashCount;
    const outline = new Color(23, 79, 93);
    const white = new Color(242, 255, 255);
    for (let dash = 0; dash < dashCount; dash++) {
        const start = dash * spacing;
        addBand(geometry, radius * .873, radius * .894, 0, 0, outline, start, spacing * .62, 4);
        addBand(geometry, radius * .894, radius * .979, 0, 0, white, start, spacing * .62, 4);
        addBand(geometry, radius * .979, radius, 0, 0, outline, start, spacing * .62, 4);
    }
    return utils.createMesh(geometry, undefined, { calculateBounds: true });
}

function createUpgradePad(radius: number): Mesh {
    const geometry: MarkerGeometry = { positions: [], colors: [], indices: [] };
    const upperEdge = radius * .97;
    const border = radius * .89;
    const innerEdge = radius * .82;
    const side = new Color(108, 65, 30);
    const gold = new Color(255, 198, 70);
    const lip = new Color(255, 231, 143);
    const trim = new Color(176, 104, 38);
    addBand(geometry, radius, radius, 0, -.05, side);
    addBand(geometry, upperEdge, radius, .085, 0, gold);
    addBand(geometry, border, upperEdge, .085, .085, lip);
    addBand(geometry, innerEdge, border, .071, .085, trim);
    addBand(geometry, 0, innerEdge, .071, .071, gold);

    // An up arrow is modeled in the top plane so it remains readable around the pad.
    const arrow = new Color(120, 58, 27);
    const points = [[-.35, .01], [0, .39], [.35, .01], [.135, .01], [.135, -.29], [-.135, -.29], [-.135, .01]];
    const first = geometry.positions.length / 3;
    for (const [x, z] of points) {
        geometry.positions.push(x * radius, .075, z * radius);
        geometry.colors.push(arrow.r / 255, arrow.g / 255, arrow.b / 255, 1);
    }
    for (const index of [0, 1, 2, 3, 4, 5, 3, 5, 6]) geometry.indices.push(first + index);
    return utils.createMesh(geometry, undefined, { calculateBounds: true });
}

export class BZCW_TrainingZones {
    private readonly trainingZone: Node | null;
    private readonly upgradeZone: Node | null;
    private readonly meshes: Mesh[] = [];
    private readonly visuals: Node[] = [];
    private readonly material: Material;
    private readonly badge = new Node('BZCW_TrainingUpgradePrice');
    private readonly badgeGraphics: Graphics;
    private readonly badgeLabel: Label;
    private readonly coin: Node | null;
    private readonly point = new Vec3();
    private readonly offset = new Vec3();
    private readonly screen = new Vec3();
    private readonly uiWorld = new Vec3();
    private readonly localPoint = new Vec3();
    private lastPrice = '';

    constructor(private readonly canvas: Node, bar: Node | null, private readonly camera: Camera | null,
        trainingZone: Node | null, upgradeZone: Node | null, private readonly trainingRadius: number,
        private readonly upgradeRadius: number, coinFrame: SpriteFrame | null) {
        this.trainingZone = trainingZone ?? bar?.getChildByName('BZCW_TrainingZone') ?? null;
        this.upgradeZone = upgradeZone ?? bar?.getChildByName('BZCW_TrainingUpgradeZone') ?? null;
        this.material = new Material();
        this.material.initialize({ effectName: 'builtin-unlit', defines: { USE_VERTEX_COLOR: true } });
        if (this.trainingZone) this.addVisual(this.trainingZone, 'TrainingRange', createTrainingRing(trainingRadius));
        if (this.upgradeZone) this.addVisual(this.upgradeZone, 'UpgradePad', createUpgradePad(upgradeRadius));

        this.badge.layer = canvas.layer;
        this.badge.active = false;
        canvas.addChild(this.badge);
        this.badgeGraphics = this.badge.addComponent(Graphics);
        const text = new Node('Price');
        text.layer = canvas.layer;
        this.badge.addChild(text);
        this.badgeLabel = text.addComponent(Label);
        this.badgeLabel.fontSize = 32;
        this.badgeLabel.lineHeight = 40;
        this.badgeLabel.isBold = true;
        this.badgeLabel.color = new Color(255, 236, 147);
        this.coin = coinFrame ? new Node('Coin') : null;
        if (this.coin) {
            this.coin.layer = canvas.layer;
            this.badge.addChild(this.coin);
            const sprite = this.coin.addComponent(Sprite);
            sprite.sizeMode = Sprite.SizeMode.CUSTOM;
            sprite.spriteFrame = coinFrame;
            this.coin.getComponent(UITransform)!.setContentSize(38, 30);
        }
    }

    containsTraining(player: Node | null, margin = 0): boolean {
        return this.contains(this.trainingZone, player, this.trainingRadius + margin);
    }

    containsUpgrade(player: Node | null, margin = 0): boolean {
        return this.contains(this.upgradeZone, player, this.upgradeRadius + margin);
    }

    updatePrice(cost: number, maxed: boolean, visible: boolean) {
        const camera = this.camera;
        const uiCamera = this.canvas.getComponent(Canvas)?.cameraComponent;
        const transform = this.canvas.getComponent(UITransform);
        const zone = this.upgradeZone;
        if (!visible || !camera?.enabledInHierarchy || !uiCamera?.enabledInHierarchy || !transform || !zone?.activeInHierarchy) {
            this.badge.active = false;
            return;
        }

        this.point.set(zone.worldPosition);
        this.point.y += priceHeight * Math.abs(zone.worldScale.y);
        Vec3.subtract(this.offset, this.point, camera.node.worldPosition);
        if (this.offset.lengthSqr() > priceDistance * priceDistance || Vec3.dot(this.offset, camera.node.forward) <= camera.near) {
            this.badge.active = false;
            return;
        }

        camera.camera.update();
        camera.worldToScreen(this.point, this.screen);
        this.screen.z = 0;
        uiCamera.screenToWorld(this.screen, this.uiWorld);
        transform.convertToNodeSpaceAR(this.uiWorld, this.localPoint);
        const { x, y } = this.localPoint;
        const offscreen = Math.abs(x) > transform.width / 2 + 90 || Math.abs(y) > transform.height / 2 + 27;
        this.badge.active = !offscreen;
        if (offscreen) return;

        this.badge.setPosition(x, y, 0);
        const price = maxed ? '已满级' : cost.toLocaleString('zh-CN');
        if (price !== this.lastPrice) this.drawPrice(price, maxed);
    }

    destroy() {
        this.badge.destroy();
        for (const visual of this.visuals) visual.destroy();
        for (const mesh of this.meshes) mesh.destroy();
        this.material.destroy();
    }

    private contains(zone: Node | null, player: Node | null, radius: number): boolean {
        if (!zone?.activeInHierarchy || !player?.activeInHierarchy) return false;
        const point = zone.inverseTransformPoint(this.localPoint, player.worldPosition);
        return point.x ** 2 + point.z ** 2 <= radius ** 2 && Math.abs(point.y) <= triggerHeight;
    }

    private addVisual(anchor: Node, name: string, mesh: Mesh) {
        const node = new Node(name);
        node.layer = anchor.layer;
        anchor.addChild(node);
        const renderer = node.addComponent(MeshRenderer);
        renderer.mesh = mesh;
        renderer.setMaterial(this.material, 0);
        this.meshes.push(mesh);
        this.visuals.push(node);
    }

    private drawPrice(price: string, maxed: boolean) {
        this.lastPrice = price;
        const hasCoin = !!this.coin && !maxed;
        const iconOffset = hasCoin ? 42 : 0;
        const width = Math.max(116, (maxed ? 102 : price.length * 19) + iconOffset + 30);
        const graphics = this.badgeGraphics;
        graphics.clear();
        graphics.fillColor = new Color(42, 27, 19, 238);
        graphics.roundRect(-width / 2, -24, width, 48, 22);
        graphics.fill();
        graphics.lineWidth = 3;
        graphics.strokeColor = new Color(252, 186, 83);
        graphics.roundRect(-width / 2, -24, width, 48, 22);
        graphics.stroke();

        if (this.coin) {
            this.coin.active = hasCoin;
            this.coin.setPosition(-width / 2 + 33, 0);
        }
        this.badgeLabel.node.setPosition(iconOffset / 2, 0);
        this.badgeLabel.string = price;
    }
}
