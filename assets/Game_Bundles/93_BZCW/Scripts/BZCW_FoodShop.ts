import {
    Button, Camera, Color, Graphics, instantiate, Label, Layers, Mask, Node, Prefab,
    RenderTexture, ScrollView, Sprite, SpriteFrame, UITransform, Widget,
} from 'cc';
import { fittedModel } from './BZCW_AnimalWorld';
import { BZCW_FOOD_SHOP } from './BZCW_Constant';

const GAP = 14;
const PREVIEW_SIZE = 224;
const ACTION_COLORS = {
    equip: new Color(97, 145, 55),
    equipped: new Color(128, 116, 91),
    buy: new Color(184, 117, 43),
    unaffordable: new Color(146, 67, 50),
    locked: new Color(105, 96, 86),
};
const RARITY_COLORS = {
    普通: new Color(111, 90, 66),
    罕见: new Color(58, 111, 54),
    稀有: new Color(51, 101, 144),
    史诗: new Color(113, 71, 147),
    传说: new Color(151, 95, 32),
};

type Card = { icon: Sprite; button: Button; label: Label; paint: Graphics; color?: Color };
type Preview = { node: Node; camera: Camera; texture: RenderTexture; frame: SpriteFrame; model: Node | null; index: number };

export class BZCW_FoodShop {
    private readonly cards: Card[];
    private readonly balance: Label;
    private readonly scroll: ScrollView;
    private readonly step: number;
    private readonly viewportWidth: number;
    private readonly contentWidth: number;
    private readonly stage = new Node('FoodShopPreviews');
    private readonly previews: Preview[] = [];
    private angle = 25;

    constructor(private readonly root: Node, private readonly foods: readonly Prefab[], walletTemplate: Node,
        select: (index: number) => void) {
        const wallet = instantiate(walletTemplate);
        wallet.name = 'Balance';
        const walletWidget = wallet.getComponent(Widget);
        if (walletWidget) walletWidget.enabled = false;
        root.addChild(wallet);
        wallet.setPosition(314, 222);
        this.balance = wallet.getChildByName('Value')!.getComponent(Label)!;

        const viewport = root.getChildByName('FoodViewport')!;
        const viewportLayout = viewport.getComponent(UITransform)!;
        const content = viewport.getChildByName('FoodCards')!;
        const template = content.getChildByName('FoodCardTemplate')!;
        this.viewportWidth = viewportLayout.width;
        const cardWidth = template.getComponent(UITransform)!.width;
        this.step = cardWidth + GAP;
        this.contentWidth = BZCW_FOOD_SHOP.length * this.step + GAP;
        content.getComponent(UITransform)!.width = this.contentWidth;
        viewport.addComponent(Mask);
        this.cards = BZCW_FOOD_SHOP.map((food, index) => {
            const node = instantiate(template);
            node.name = food.id;
            content.addChild(node);
            node.setPosition(GAP + cardWidth / 2 + index * this.step, 0);
            node.getChildByName('Name')!.getComponent(Label)!.string = food.name;
            const rarity = node.getChildByName('Quality')!.getComponent(Label)!;
            rarity.string = food.bonus > 0 ? `${food.tier} · 射程 +${Math.round(food.bonus * 100)}%` : food.tier;
            rarity.color = RARITY_COLORS[food.tier];
            const purchase = node.getChildByName('Buy')!;
            purchase.getComponent(Sprite)!.enabled = false;
            purchase.on(Button.EventType.CLICK, () => select(index));
            const background = new Node('StateBackground');
            background.layer = purchase.layer;
            purchase.addChild(background);
            background.setSiblingIndex(0);
            const { width, height } = purchase.getComponent(UITransform)!.contentSize;
            background.addComponent(UITransform).setContentSize(width, height);
            return {
                icon: node.getChildByName('Icon')!.getComponent(Sprite)!,
                button: purchase.getComponent(Button)!,
                label: purchase.getChildByName('Text')!.getComponent(Label)!,
                paint: background.addComponent(Graphics),
            };
        });
        template.active = false;
        this.scroll = viewport.addComponent(ScrollView);
        this.scroll.content = content;
        this.scroll.vertical = false;
        this.scroll.cancelInnerEvents = true;

        const track = new Node('ScrollTrack');
        track.layer = root.layer;
        root.addChild(track);
        track.setPosition(0, -252);
        const trackWidth = this.viewportWidth - 12;
        this.bar(track, trackWidth, new Color(120, 88, 57));
        const thumb = new Node('Thumb');
        thumb.layer = root.layer;
        track.addChild(thumb);
        const thumbWidth = trackWidth * this.viewportWidth / this.contentWidth;
        const travel = trackWidth - thumbWidth;
        thumb.setPosition(-travel / 2, 0);
        this.bar(thumb, thumbWidth, new Color(239, 193, 112));
        viewport.on(ScrollView.EventType.SCROLLING, () => {
            thumb.setPosition((this.scrollPosition / (this.contentWidth - this.viewportWidth) - .5) * travel, 0);
        });

        this.stage.active = false;
        root.scene?.addChild(this.stage);
        // The preview cameras render only the nearby model in their own texture.
        this.stage.setPosition(2000, 2000, 0);
    }

    private get scrollPosition() {
        return Math.max(0, Math.min(this.contentWidth - this.viewportWidth, -this.scroll.getScrollOffset().x));
    }

    layout(width: number, height: number) {
        const { width: panelWidth, height: panelHeight } = this.root.getComponent(UITransform)!.contentSize;
        const scale = Math.min(width * .88 / panelWidth, height * .85 / panelHeight, 1.35);
        this.root.setScale(scale, scale, 1);
    }

    setOpen(open: boolean) {
        this.stage.active = open;
    }

    update(dt: number) {
        if (!this.stage.active || !this.root.activeInHierarchy) return;
        const offset = this.scrollPosition;
        const first = Math.floor(offset / this.step);
        const last = Math.min(this.cards.length - 1, Math.floor((offset + this.viewportWidth) / this.step));
        for (const preview of this.previews) {
            if (preview.index >= 0 && (preview.index < first || preview.index > last)) {
                this.cards[preview.index].icon.spriteFrame = null;
                preview.model?.destroy();
                preview.model = null;
                preview.index = -1;
                preview.node.active = false;
            }
        }
        this.angle = (this.angle + 42 * dt) % 360;
        for (let index = first; index <= last; ++index) {
            const prefab = this.foods[index];
            if (!prefab) continue;
            let preview = this.previews.find(slot => slot.index === index);
            if (!preview) {
                preview = this.previews.find(slot => slot.index < 0) ?? this.createPreview();
                preview.model = fittedModel(prefab, .95, true).node;
                preview.node.addChild(preview.model);
                preview.index = index;
                this.cards[index].icon.spriteFrame = preview.frame;
                preview.node.active = true;
            }
            preview.model?.setRotationFromEuler(0, this.angle, 0);
        }
    }

    destroy() {
        this.stage.active = false;
        for (const preview of this.previews) {
            preview.camera.targetTexture = null;
            if (preview.index >= 0) this.cards[preview.index].icon.spriteFrame = null;
            preview.frame.destroy();
            preview.texture.destroy();
        }
        this.stage.destroy();
    }

    private createPreview(): Preview {
        const node = new Node('Preview');
        this.stage.addChild(node);
        node.setPosition(this.previews.length * 5, 0, 0);
        const eye = new Node('Camera');
        node.addChild(eye);
        eye.setPosition(0, .75, 3);
        eye.lookAt(node.worldPosition);
        const texture = new RenderTexture();
        texture.reset({ width: PREVIEW_SIZE, height: PREVIEW_SIZE });
        const frame = new SpriteFrame();
        frame.reset({ texture });
        frame.packable = false;
        const camera = eye.addComponent(Camera);
        camera.projection = Camera.ProjectionType.ORTHO;
        camera.orthoHeight = .72;
        camera.near = .1;
        camera.far = 5;
        camera.visibility = Layers.Enum.DEFAULT;
        camera.clearColor = new Color(0, 0, 0, 0);
        camera.clearFlags = Camera.ClearFlag.SOLID_COLOR;
        camera.priority = -10;
        camera.targetTexture = texture;
        const preview = { node, camera, texture, frame, model: null, index: -1 };
        this.previews.push(preview);
        return preview;
    }

    refresh(coins: number, equippedIndex: number, owns: (index: number) => boolean, day: number) {
        this.balance.string = coins.toLocaleString('zh-CN');
        for (const [index, food] of BZCW_FOOD_SHOP.entries()) {
            const card = this.cards[index];
            const equipped = index === equippedIndex;
            const owned = owns(index);
            const locked = !owned && day < food.unlockDay;
            const affordable = coins >= food.price;
            const color = equipped ? ACTION_COLORS.equipped : owned ? ACTION_COLORS.equip :
                locked ? ACTION_COLORS.locked : affordable ? ACTION_COLORS.buy : ACTION_COLORS.unaffordable;
            if (card.color === color) continue;
            card.color = color;
            card.label.string = equipped ? '已装备' : owned ? '装备' : locked ?
                `第 ${food.unlockDay} 天解锁` : '购买  ' + food.price.toLocaleString('zh-CN');
            card.button.interactable = !equipped && (owned || (!locked && affordable));
            const { width, height } = card.button.node.getComponent(UITransform)!.contentSize;
            card.paint.clear();
            card.paint.fillColor = new Color(75, 47, 30);
            card.paint.roundRect(-width / 2, -height / 2, width, height, 12);
            card.paint.fill();
            card.paint.fillColor = color;
            card.paint.roundRect(-width / 2 + 3, -height / 2 + 3, width - 6, height - 6, 9);
            card.paint.fill();
        }
    }

    private bar(node: Node, width: number, color: Color) {
        node.addComponent(UITransform).setContentSize(width, 6);
        const graphics = node.addComponent(Graphics);
        graphics.fillColor = color;
        graphics.roundRect(-width / 2, -3, width, 6, 3);
        graphics.fill();
    }
}
