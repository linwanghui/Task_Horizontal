import {
    Button, Camera, Color, Graphics, Label, Layers, Mask, Node, Prefab, RenderTexture,
    ScrollView, Sprite, SpriteFrame, UITransform,
} from 'cc';
import { ANIMALS } from './BZCW_AnimalData';
import { fittedModel } from './BZCW_AnimalWorld';
import { BZCW_BASE_CAPTURE_ORDER } from './BZCW_Constant';

const WIDTH = 1120;
const HEIGHT = 662;
const LIST_WIDTH = 790;
const LIST_HEIGHT = 494;
const GROUP_HEADER = 54;
const ROW = 154;
const GROUP_FOOTER = 40;
const INK = new Color(64, 43, 32);
const PAPER = new Color(255, 235, 191);
const GROUPS = [
    { title: '基础捕捉', color: new Color(170, 204, 124), ids: BZCW_BASE_CAPTURE_ORDER },
    { title: '进阶发现', color: new Color(176, 188, 229), ids: ANIMALS.map((_, id) => id).filter(id => !BZCW_BASE_CAPTURE_ORDER.includes(id)) },
];
const groupHeight = (count: number) => GROUP_HEADER + Math.ceil(count / 4) * ROW + GROUP_FOOTER;

type Entry = { id: number; icon: Sprite; title: Label; highlight: Node };

export class BZCW_AnimalIndex {
    private readonly entries: Entry[] = [];
    private readonly groupProgress: { label: Label; fill: Graphics; ids: readonly number[] }[] = [];
    private readonly frames: (SpriteFrame | null)[];
    private readonly previews: { camera: Camera; frame: SpriteFrame; texture: RenderTexture }[] = [];
    private readonly stage = new Node('AnimalIndexPreviews');
    private readonly detailIcon: Sprite;
    private readonly detailTitle: Label;
    private readonly detailStatus: Label;
    private readonly detailHint: Label;
    private readonly total: Label;
    private readonly totalFill: Graphics;
    private discovered: ReadonlySet<number> = new Set();
    private selected = GROUPS[0].ids[0];

    constructor(private readonly root: Node, icons: readonly (SpriteFrame | null)[],
        private readonly prefabs: readonly Prefab[], private readonly fallback: SpriteFrame | null) {
        this.frames = ANIMALS.map((_, index) => icons[index] ?? null);
        const close = root.getChildByName('Close')!;
        for (const child of [...root.children]) {
            if (child === close) continue;
            child.removeFromParent();
            child.destroy();
        }
        root.getComponent(UITransform)!.setContentSize(WIDTH, HEIGHT);
        this.panel(root, 'Frame', WIDTH, HEIGHT, 0, 0, INK);
        this.panel(root, 'Paper', WIDTH - 10, HEIGHT - 10, 0, 0, PAPER);
        this.panel(root, 'Header', WIDTH - 20, 73, 0, 284, new Color(104, 63, 104));
        this.label(root, 'Title', '动物图鉴', 246, 54, 38, -419, 285, Color.WHITE);
        this.label(root, 'Map', '世界地图', 160, 46, 25, 349, 285, new Color(255, 220, 147));
        close.setPosition(514, 284);
        close.setSiblingIndex(root.children.length - 1);

        this.panel(root, 'ListBackground', LIST_WIDTH + 8, LIST_HEIGHT + 8, -145, -10, new Color(107, 80, 57));
        const viewport = this.node(root, 'AnimalViewport', LIST_WIDTH, LIST_HEIGHT, -145, -10);
        viewport.addComponent(Mask);
        const content = this.node(viewport, 'AnimalGroups', LIST_WIDTH,
            GROUPS.reduce((height, group) => height + groupHeight(group.ids.length), 0), 0, LIST_HEIGHT / 2);
        content.getComponent(UITransform)!.setAnchorPoint(.5, 1);
        let top = 0;
        for (const group of GROUPS) {
            const height = groupHeight(group.ids.length);
            this.panel(content, group.title, LIST_WIDTH, height, 0, -top - height / 2, new Color(239, 213, 164));
            this.panel(content, 'GroupHeader', LIST_WIDTH - 24, 38, 0, -top - 26, group.color);
            this.label(content, 'GroupTitle', group.title, 188, 38, 25, -276, -top - 26);
            group.ids.forEach((id, index) => {
                const card = this.panel(content, 'Animal' + id, 176, 142, -288 + index % 4 * 192,
                    -top - GROUP_HEADER - 71 - Math.floor(index / 4) * ROW, INK);
                const highlight = this.panel(card, 'Selected', 170, 136, 0, 0, new Color(238, 170, 65));
                this.panel(card, 'CardSurface', 160, 126, 0, 0, group.color);
                const icon = this.node(card, 'Icon', 95, 95, 0, 10).addComponent(Sprite);
                icon.sizeMode = Sprite.SizeMode.CUSTOM;
                const title = this.label(card, 'Name', '', 154, 30, 22, 0, -48);
                card.addComponent(Button);
                card.on(Button.EventType.CLICK, () => {
                    this.selected = id;
                    this.updateSelection();
                });
                this.entries.push({ id, icon, title, highlight });
            });
            const footer = -top - height + 22;
            this.panel(content, 'GroupTrack', LIST_WIDTH - 44, 20, 0, footer, new Color(150, 118, 80));
            const fill = this.node(content, 'GroupProgress', LIST_WIDTH - 44, 20, 0, footer).addComponent(Graphics);
            const label = this.label(content, 'GroupCount', '', 170, 28, 19, 0, footer, Color.WHITE);
            this.groupProgress.push({ fill, label, ids: group.ids });
            top += height;
        }
        const scroll = viewport.addComponent(ScrollView);
        scroll.content = content;
        scroll.horizontal = false;
        scroll.cancelInnerEvents = true;

        this.panel(root, 'Details', 262, 502, 397, -10, new Color(111, 79, 74));
        this.panel(root, 'DetailWindow', 228, 225, 397, 103, new Color(245, 223, 188));
        this.detailIcon = this.node(root, 'DetailIcon', 188, 188, 397, 103).addComponent(Sprite);
        this.detailIcon.sizeMode = Sprite.SizeMode.CUSTOM;
        this.detailTitle = this.label(root, 'SelectedName', '', 246, 48, 33, 397, -41, Color.WHITE);
        this.detailStatus = this.label(root, 'SelectedStatus', '', 246, 38, 25, 397, -87, PAPER);
        this.panel(root, 'HintPanel', 228, 99, 397, -174, new Color(81, 55, 52));
        this.detailHint = this.label(root, 'SelectedHint', '', 216, 80, 21, 397, -174, PAPER);
        this.panel(root, 'TotalTrack', WIDTH - 44, 42, 0, -293, INK);
        this.totalFill = this.node(root, 'TotalProgress', WIDTH - 52, 34, 0, -293).addComponent(Graphics);
        this.total = this.label(root, 'TotalCount', '', 440, 42, 25, 0, -293, Color.WHITE);

        this.stage.active = false;
        root.scene?.addChild(this.stage);
        this.stage.setPosition(-2000, 2000, 0);
    }

    layout(width: number, height: number) {
        const scale = Math.min(width * .94 / WIDTH, height * .9 / HEIGHT, 1.35);
        this.root.setScale(scale, scale, 1);
    }

    setOpen(open: boolean) {
        this.stage.active = open;
    }

    refresh(discovered: ReadonlySet<number>) {
        this.discovered = discovered;
        for (const entry of this.entries) {
            const found = discovered.has(entry.id);
            entry.title.string = found ? ANIMALS[entry.id].name : '???';
            this.showIcon(entry.icon, entry.id, found, 95);
        }
        for (const group of this.groupProgress) {
            const count = group.ids.filter(id => discovered.has(id)).length;
            this.progress(group.fill, count / group.ids.length, new Color(91, 154, 73));
            group.label.string = count + ' / ' + group.ids.length;
        }
        this.progress(this.totalFill, discovered.size / ANIMALS.length, new Color(91, 154, 73));
        this.total.string = '已解锁  ' + discovered.size + ' / ' + ANIMALS.length;
        this.updateSelection();
    }

    destroy() {
        this.stage.active = false;
        for (const preview of this.previews) {
            preview.camera.targetTexture = null;
            preview.frame.destroy();
            preview.texture.destroy();
        }
        this.stage.destroy();
    }

    private updateSelection() {
        for (const entry of this.entries) entry.highlight.active = entry.id === this.selected;
        const found = this.discovered.has(this.selected);
        const animal = ANIMALS[this.selected];
        this.showIcon(this.detailIcon, this.selected, found, 188);
        this.detailTitle.string = found ? animal.name : '???';
        this.detailStatus.string = found ? '已解锁' : '未解锁';
        this.detailHint.string = found ? '基础收益\n+' + animal.rate + ' 金币 / 秒' : '捕获后解锁资料\n远投更易出高收益';
    }

    private showIcon(sprite: Sprite, id: number, found: boolean, size: number) {
        sprite.spriteFrame = this.getIcon(id);
        sprite.color = found ? Color.WHITE : Color.BLACK;
        const rect = sprite.spriteFrame?.originalSize;
        if (rect?.width && rect.height) {
            const scale = size / Math.max(rect.width, rect.height);
            sprite.getComponent(UITransform)!.setContentSize(rect.width * scale, rect.height * scale);
        }
    }

    getIcon(id: number) {
        return (this.frames[id] ??= this.renderModel(id)) ?? this.fallback;
    }

    private renderModel(id: number): SpriteFrame | null {
        const prefab = this.prefabs[id];
        if (!prefab || !this.stage.parent) return null;
        const slot = new Node('AnimalPreview' + id);
        this.stage.addChild(slot);
        slot.setPosition(this.previews.length * 6, 0, 0);
        const model = fittedModel(prefab, 1, true).node;
        slot.addChild(model);
        model.setRotationFromEuler(0, 32, 0);
        const eye = new Node('Camera');
        slot.addChild(eye);
        eye.setPosition(0, .58, 2.7);
        eye.lookAt(slot.worldPosition);
        const texture = new RenderTexture();
        texture.reset({ width: 192, height: 192 });
        const frame = new SpriteFrame();
        frame.reset({ texture });
        frame.packable = false;
        const camera = eye.addComponent(Camera);
        camera.projection = Camera.ProjectionType.ORTHO;
        camera.orthoHeight = .7;
        camera.near = .1;
        camera.far = 4;
        camera.visibility = Layers.Enum.DEFAULT;
        camera.clearColor = new Color(0, 0, 0, 0);
        camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
        camera.priority = -10;
        camera.targetTexture = texture;
        this.previews.push({ camera, frame, texture });
        return frame;
    }

    private progress(graphics: Graphics, value: number, color: Color) {
        const { width, height } = graphics.node.getComponent(UITransform)!.contentSize;
        graphics.clear();
        if (value <= 0) return;
        const fill = width * value;
        graphics.fillColor = color;
        graphics.roundRect(-width / 2, -height / 2, fill, height, Math.min(height / 2, fill / 2));
        graphics.fill();
    }

    private node(parent: Node, name: string, width: number, height: number, x: number, y: number) {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform).setContentSize(width, height);
        parent.addChild(node);
        node.setPosition(x, y);
        return node;
    }

    private panel(parent: Node, name: string, width: number, height: number, x: number, y: number, color: Color) {
        const node = this.node(parent, name, width, height, x, y);
        const graphics = node.addComponent(Graphics);
        graphics.fillColor = color;
        graphics.roundRect(-width / 2, -height / 2, width, height, Math.min(15, height / 2));
        graphics.fill();
        return node;
    }

    private label(parent: Node, name: string, text: string, width: number, height: number, size: number,
        x: number, y: number, color = INK) {
        const label = this.node(parent, name, width, height, x, y).addComponent(Label);
        label.string = text;
        label.fontSize = size;
        label.lineHeight = size + 5;
        label.isBold = true;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        label.color = color;
        label.enableOutline = color !== INK;
        label.outlineColor = INK;
        label.outlineWidth = 2;
        return label;
    }
}
