import { Button, Color, Graphics, Label, Mask, Node, ScrollView, Sprite, SpriteFrame, UITransform, Vec2 } from 'cc';
import { ANIMALS, animalIncome, animalTraits, type OwnedAnimal } from './BZCW_AnimalData';

const WIDTH = 588;
const HEIGHT = 846;
const VIEW_WIDTH = 544;
const VIEW_HEIGHT = 636;
const ROW_HEIGHT = 128;
const INK = new Color(67, 43, 32);
const PAPER = new Color(255, 234, 187);
const GOLD = new Color(231, 166, 63);

export class BZCW_PetManager {
    private readonly content: Node;
    private readonly scroll: ScrollView;
    private readonly count: Label;
    private readonly equipBest: Button;

    constructor(private readonly root: Node, private readonly capacity: number,
        private readonly iconFor: (species: number) => SpriteFrame | null,
        private readonly move: (id: number) => void, private readonly sell: (id: number) => void,
        equipBest: () => void) {
        const close = root.getChildByName('Close')!;
        for (const child of [...root.children]) {
            if (child === close) continue;
            child.removeFromParent();
            child.destroy();
        }
        root.getComponent(UITransform)!.setContentSize(WIDTH, HEIGHT);
        this.box(root, 'Border', WIDTH, HEIGHT, 0, 0, INK);
        this.box(root, 'Paper', WIDTH - 10, HEIGHT - 10, 0, 0, PAPER);
        const header = this.box(root, 'Header', WIDTH - 20, 78, 0, 371, new Color(104, 63, 104));
        this.label(header, 'Title', '我的动物', 224, 53, 35, -149, 0, Color.WHITE);
        const counter = this.box(header, 'Capacity', 131, 49, 135, 0, GOLD);
        this.count = this.label(counter, 'Count', '', 120, 45, 26, 0, 0);
        close.setPosition(243, 371);
        close.setSiblingIndex(root.children.length - 1);

        this.box(root, 'ListBacking', VIEW_WIDTH + 8, VIEW_HEIGHT + 8, 0, -1, new Color(162, 112, 69));
        const viewport = this.node(root, 'PetViewport', VIEW_WIDTH, VIEW_HEIGHT, 0, -1);
        viewport.addComponent(Mask);
        this.content = this.node(viewport, 'PetRows', VIEW_WIDTH, VIEW_HEIGHT, 0, VIEW_HEIGHT / 2);
        this.content.getComponent(UITransform)!.setAnchorPoint(.5, 1);
        this.scroll = viewport.addComponent(ScrollView);
        this.scroll.content = this.content;
        this.scroll.horizontal = false;
        this.scroll.cancelInnerEvents = true;
        this.equipBest = this.action(root, 'EquipBest', '装备最佳动物', 0, -369, VIEW_WIDTH, 62, GOLD, equipBest, INK);
    }

    layout(width: number, height: number) {
        const scale = Math.min(width * .94 / WIDTH, height * .92 / HEIGHT, 1.2);
        this.root.setScale(scale, scale, 1);
    }

    refresh(pets: Iterable<OwnedAnimal>) {
        const offset = this.root.activeInHierarchy ? this.scroll.getScrollOffset().y : 0;
        this.scroll.stopAutoScroll();
        const animals = [...pets];
        const placed = animals.filter(pet => pet.placed);
        const bag = animals.filter(pet => !pet.placed);
        this.count.string = placed.length + ' / ' + this.capacity;
        this.equipBest.interactable = animals.length > 0;
        for (const row of [...this.content.children]) {
            row.removeFromParent();
            row.destroy();
        }
        let top = 8;
        top = this.section('围栏  ' + placed.length + ' / ' + this.capacity, '围栏还没有动物', placed, top);
        top = this.section('背包  ' + bag.length, '背包还没有动物', bag, top + 8);
        const height = Math.max(VIEW_HEIGHT, top + 8);
        this.content.getComponent(UITransform)!.height = height;
        if (this.root.activeInHierarchy) {
            this.scroll.scrollToOffset(new Vec2(0, Math.max(0, Math.min(offset, height - VIEW_HEIGHT))));
        }
    }

    private section(title: string, emptyText: string, pets: OwnedAnimal[], top: number) {
        this.box(this.content, 'Section', VIEW_WIDTH - 16, 44, 0, -top - 22, INK);
        this.label(this.content, 'SectionTitle', title, 260, 38, 24, -121, -top - 22, PAPER);
        top += 52;
        if (!pets.length) {
            this.label(this.content, 'Empty', emptyText, VIEW_WIDTH - 24, 63, 21, 0, -top - 31);
            return top + 64;
        }
        for (const pet of pets) {
            const animal = ANIMALS[pet.species];
            const row = this.box(this.content, 'Pet' + pet.id, VIEW_WIDTH - 16, ROW_HEIGHT, 0, -top - ROW_HEIGHT / 2, INK);
            this.box(row, 'Surface', VIEW_WIDTH - 24, ROW_HEIGHT - 8, 0, 0, new Color(255, 220, 150));
            this.box(row, 'IconBackground', 104, 104, -198, 0, pet.placed ? new Color(180, 202, 117) : new Color(212, 172, 113));
            const frame = this.iconFor(pet.species);
            if (frame) {
                const { width, height } = frame.originalSize;
                const scale = 88 / Math.max(width, height);
                const icon = this.node(row, 'Icon', width * scale, height * scale, -198, 0).addComponent(Sprite);
                icon.sizeMode = Sprite.SizeMode.CUSTOM;
                icon.spriteFrame = frame;
            }
            this.label(row, 'Name', animal.name, 216, 34, 27, -30, 34);
            this.label(row, 'Traits', animalTraits(pet), 216, 28, 18, -30, 1);
            this.label(row, 'Income', '+' + animalIncome(pet).toLocaleString('zh-CN') + ' 金币 / 秒', 216, 32, 21, -30, -29,
                new Color(53, 101, 48));
            this.action(row, 'Move', pet.placed ? '收回' : '放入围栏', 174, 28, 138, 45,
                pet.placed ? new Color(45, 113, 157) : new Color(73, 131, 59), () => this.move(pet.id));
            this.action(row, 'Sell', '出售', 174, -28, 138, 45, new Color(169, 57, 56), () => this.sell(pet.id));
            top += ROW_HEIGHT + 9;
        }
        return top;
    }

    private action(parent: Node, name: string, title: string, x: number, y: number,
        width: number, height: number, color: Color, click: () => void, textColor = Color.WHITE) {
        const node = this.box(parent, name, width, height, x, y, color);
        this.label(node, 'Text', title, width - 6, height, height >= 60 ? 28 : 22, 0, 0, textColor);
        const button = node.addComponent(Button);
        node.on(Button.EventType.CLICK, click);
        return button;
    }

    private node(parent: Node, name: string, width: number, height: number, x: number, y: number) {
        const node = new Node(name);
        node.layer = parent.layer;
        node.addComponent(UITransform).setContentSize(width, height);
        parent.addChild(node);
        node.setPosition(x, y);
        return node;
    }

    private box(parent: Node, name: string, width: number, height: number, x: number, y: number, color: Color) {
        const node = this.node(parent, name, width, height, x, y);
        const graphics = node.addComponent(Graphics);
        graphics.fillColor = color;
        graphics.roundRect(-width / 2, -height / 2, width, height, 14);
        graphics.fill();
        return node;
    }

    private label(parent: Node, name: string, text: string, width: number, height: number,
        size: number, x: number, y: number, color = INK) {
        const label = this.node(parent, name, width, height, x, y).addComponent(Label);
        label.string = text;
        label.fontSize = size;
        label.lineHeight = size + 4;
        label.color = color;
        label.isBold = true;
        label.horizontalAlign = Label.HorizontalAlign.CENTER;
        label.verticalAlign = Label.VerticalAlign.CENTER;
        return label;
    }
}
