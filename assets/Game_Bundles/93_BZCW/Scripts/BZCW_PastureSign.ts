import { Button, Camera, Canvas, Color, Graphics, Label, Node, Sprite, SpriteFrame, UITransform, Vec3 } from 'cc';

const SIGN_WIDTH = 362;
const SIGN_HEIGHT = 174;
const BUTTON_WIDTH = 302;
const BUTTON_HEIGHT = 57;
const VIEW_RANGE = 20;
const INK = new Color(25, 23, 29);
const WHITE = new Color(250, 252, 255);

const WOOD = {
    edge: new Color(97, 53, 30),
    rim: new Color(175, 107, 51),
    face: new Color(243, 196, 124),
    light: new Color(255, 225, 167),
    stud: new Color(156, 100, 58),
    text: new Color(74, 44, 30),
};

const CRYSTAL = {
    edge: new Color(37, 58, 115),
    rim: new Color(95, 139, 210),
    face: new Color(189, 218, 252),
    light: new Color(229, 248, 255),
    stud: new Color(117, 160, 225),
    text: new Color(36, 64, 112),
};

const AVAILABLE = { rim: new Color(160, 229, 119), face: new Color(44, 121, 55) };
const UNAVAILABLE = { rim: new Color(121, 129, 146), face: new Color(57, 65, 83) };

export interface BZCW_PastureSignState {
    placed: number;
    capacity: number;
    nextCapacity: number | null;
    cost: number;
    canUpgrade: boolean;
    crystal: boolean;
}

function uiNode(parent: Node, name: string, width: number, height: number, x = 0, y = 0): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    node.addComponent(UITransform).setContentSize(width, height);
    parent.addChild(node);
    node.setPosition(x, y);
    return node;
}

function label(parent: Node, name: string, width: number, height: number, size: number, x: number, y: number): Label {
    const text = uiNode(parent, name, width, height, x, y).addComponent(Label);
    text.fontSize = size;
    text.lineHeight = size + 5;
    text.color = WHITE;
    text.isBold = true;
    text.overflow = Label.Overflow.SHRINK;
    text.enableWrapText = false;
    text.horizontalAlign = Label.HorizontalAlign.CENTER;
    text.verticalAlign = Label.VerticalAlign.CENTER;
    return text;
}

function icon(node: Node, frame: SpriteFrame | null, drawFallback: (graphics: Graphics) => void) {
    if (!frame) {
        drawFallback(node.addComponent(Graphics));
        return;
    }
    const sprite = node.addComponent(Sprite);
    sprite.sizeMode = Sprite.SizeMode.CUSTOM;
    sprite.spriteFrame = frame;
}

function rounded(graphics: Graphics, x: number, y: number, width: number, height: number, radius: number, color: Color) {
    graphics.fillColor = color;
    graphics.roundRect(x, y, width, height, radius);
    graphics.fill();
}

function dot(graphics: Graphics, x: number, y: number, radius: number, color: Color) {
    graphics.fillColor = color;
    graphics.circle(x, y, radius);
    graphics.fill();
}

function post(graphics: Graphics, topX: number, footX: number, footY: number, halfWidth: number, color: Color) {
    graphics.fillColor = color;
    graphics.moveTo(topX - halfWidth, -78);
    graphics.lineTo(topX + halfWidth, -78);
    graphics.lineTo(footX + halfWidth, footY + 3);
    graphics.lineTo(footX + halfWidth - 3, footY);
    graphics.lineTo(footX - halfWidth + 3, footY);
    graphics.lineTo(footX - halfWidth, footY + 3);
    graphics.close();
    graphics.fill();
}

function drawPaw(graphics: Graphics) {
    const amber = new Color(250, 164, 69);
    const pads = [[0, -8, 11], [-14, 5, 5], [-6, 14, 5], [6, 14, 5], [14, 5, 5]];
    for (const [x, y, size] of pads) {
        dot(graphics, x, y, size + 2, INK);
        dot(graphics, x, y, size, amber);
    }
}

function drawCoin(graphics: Graphics) {
    dot(graphics, 0, 0, 13, new Color(81, 53, 30));
    dot(graphics, 0, 0, 11, new Color(242, 177, 48));
    rounded(graphics, -2, -7, 4, 14, 2, new Color(255, 235, 144));
}

export class BZCW_PastureSign {
    private readonly root: Node;
    private readonly posts: Graphics;
    private readonly board: Graphics;
    private readonly capacity: Label;
    private readonly upgrade: Button;
    private readonly upgradeFace: Graphics;
    private readonly upgradeTarget: Label;
    private readonly coin: Node;
    private readonly price: Label;
    private readonly maxed: Label;
    private readonly offset = new Vec3();
    private readonly screen = new Vec3();
    private readonly uiWorld = new Vec3();
    private readonly position = new Vec3();
    private readonly ground = new Vec3();
    private readonly groundPosition = new Vec3();
    private readonly paintedFoot = new Vec3();
    private crystal: boolean | null = null;
    private upgradeStyle = '';
    private cachedCost = -1;

    constructor(private readonly canvas: Node, private readonly camera: Camera | null,
        private readonly anchor: Node | null, coinFrame: SpriteFrame | null, onUpgrade: () => void,
        pawFrame: SpriteFrame | null = null) {
        this.root = uiNode(canvas, 'BZCW_PastureSignUI', SIGN_WIDTH, SIGN_HEIGHT);
        this.root.active = false;
        const shade = canvas.getChildByName('GardenModalShade');
        if (shade) this.root.setSiblingIndex(shade.getSiblingIndex());
        this.posts = uiNode(this.root, 'Posts', SIGN_WIDTH, SIGN_HEIGHT).addComponent(Graphics);
        this.board = uiNode(this.root, 'Board', SIGN_WIDTH, SIGN_HEIGHT).addComponent(Graphics);
        icon(uiNode(this.root, 'Paw', 48, 48, -89, 37), pawFrame, drawPaw);
        this.capacity = label(this.root, 'Capacity', 202, 64, 49, 27, 37);

        const upgradeNode = uiNode(this.root, 'Upgrade', BUTTON_WIDTH, BUTTON_HEIGHT, 0, -37);
        this.upgradeFace = upgradeNode.addComponent(Graphics);
        this.upgrade = upgradeNode.addComponent(Button);
        this.upgrade.target = upgradeNode;
        this.upgrade.transition = Button.Transition.SCALE;
        this.upgrade.zoomScale = 0.96;
        upgradeNode.on(Button.EventType.CLICK, () => {
            if (this.upgrade.interactable) onUpgrade();
        });
        this.upgradeTarget = label(upgradeNode, 'NextCapacity', 140, 40, 25, -69, 0);
        this.coin = uiNode(upgradeNode, 'Coin', 30, 30, 30, 0);
        icon(this.coin, coinFrame, drawCoin);
        this.price = label(upgradeNode, 'Price', 88, 40, 27, 91, 0);
        this.maxed = label(upgradeNode, 'MaxCapacity', BUTTON_WIDTH - 32, 40, 25, 0, 0);
    }

    update(state: BZCW_PastureSignState, visible: boolean) {
        this.root.active = visible && this.positionSign(state.crystal);
        if (!this.root.active) return;
        if (this.crystal !== state.crystal) {
            this.drawBoard(state.crystal);
            this.crystal = state.crystal;
        }
        this.capacity.string = state.placed + ' / ' + state.capacity;
        this.updateUpgrade(state);
    }

    destroy() { this.root.destroy(); }

    private positionSign(crystal: boolean): boolean {
        const camera = this.camera;
        const anchor = this.anchor;
        const uiCamera = this.canvas.getComponent(Canvas)?.cameraComponent;
        const transform = this.canvas.getComponent(UITransform);
        if (!camera?.enabledInHierarchy || !anchor?.activeInHierarchy || !uiCamera?.enabledInHierarchy || !transform) return false;

        Vec3.subtract(this.offset, anchor.worldPosition, camera.node.worldPosition);
        const depth = Vec3.dot(this.offset, camera.node.forward);
        if (depth <= camera.near || this.offset.lengthSqr() > VIEW_RANGE ** 2) return false;

        camera.camera.update();
        const point = anchor.worldPosition;
        this.project(point, camera, uiCamera, transform, this.position);
        const scale = Math.min(1.12, Math.max(.38, 6.4 / depth));
        const { x, y } = this.position;
        if (Math.abs(x) > (transform.width + SIGN_WIDTH * scale) / 2 ||
            Math.abs(y) > (transform.height + SIGN_HEIGHT * scale) / 2) return false;
        this.root.setPosition(x, y, 0);
        this.root.setScale(scale, scale, 1);
        this.ground.set(point.x, anchor.parent?.worldPosition.y ?? 0, point.z);
        this.project(this.ground, camera, uiCamera, transform, this.groundPosition);
        this.drawPosts((this.groundPosition.x - x) / scale, (this.groundPosition.y - y) / scale, crystal);
        return true;
    }

    private project(point: Readonly<Vec3>, camera: Camera, uiCamera: Camera, transform: UITransform, out: Vec3) {
        camera.worldToScreen(point, this.screen);
        this.screen.z = 0;
        uiCamera.screenToWorld(this.screen, this.uiWorld);
        transform.convertToNodeSpaceAR(this.uiWorld, out);
    }

    private drawPosts(footX: number, footY: number, crystal: boolean) {
        const x = Math.round(footX);
        const y = Math.round(footY);
        const theme = crystal ? 1 : 0;
        if (x === this.paintedFoot.x && y === this.paintedFoot.y && theme === this.paintedFoot.z) return;
        this.paintedFoot.set(x, y, theme);
        this.posts.clear();
        if (y >= -85) return;
        const palette = crystal ? CRYSTAL : WOOD;
        for (const base of [-137, 137]) {
            post(this.posts, base, base + x, y, 14, INK);
            post(this.posts, base, base + x, y + 4, 10, palette.edge);
            post(this.posts, base - 4, base + x - 4, y + 7, 3, palette.rim);
        }
    }

    private drawBoard(crystal: boolean) {
        const p = crystal ? CRYSTAL : WOOD;
        const board = this.board;
        board.clear();
        rounded(board, -181, -91, SIGN_WIDTH, SIGN_HEIGHT, 20, INK);
        rounded(board, -176, -85, SIGN_WIDTH - 10, SIGN_HEIGHT - 11, 15, p.rim);
        rounded(board, -170, -75, SIGN_WIDTH - 22, SIGN_HEIGHT - 24, 12, p.face);
        rounded(board, -160, 64, 320, 7, 3, p.light);
        for (const x of [-153, 153]) {
            for (const y of [-63, 46]) {
                rounded(board, x - 6, y - 6, 12, 12, 3, p.stud);
                rounded(board, x - 4, y - 2, 8, 4, 2, p.light);
            }
        }
        this.capacity.color = p.text;
    }

    private updateUpgrade(state: BZCW_PastureSignState) {
        const hasUpgrade = state.nextCapacity !== null;
        const style = hasUpgrade && state.canUpgrade ? 'available' : 'unavailable';
        if (style !== this.upgradeStyle) {
            const { rim, face } = style === 'available' ? AVAILABLE : UNAVAILABLE;
            const graphics = this.upgradeFace;
            const x = -BUTTON_WIDTH / 2;
            const y = -BUTTON_HEIGHT / 2;
            graphics.clear();
            rounded(graphics, x, y, BUTTON_WIDTH, BUTTON_HEIGHT, 14, INK);
            rounded(graphics, x + 4, y + 4, BUTTON_WIDTH - 8, BUTTON_HEIGHT - 8, 10, rim);
            rounded(graphics, x + 7, y + 8, BUTTON_WIDTH - 14, BUTTON_HEIGHT - 16, 8, face);
            this.upgradeStyle = style;
        }

        // A poor balance still allows a press so the game can explain the unavailable upgrade.
        this.upgrade.interactable = hasUpgrade;
        this.upgradeTarget.node.active = hasUpgrade;
        this.coin.active = hasUpgrade;
        this.price.node.active = hasUpgrade;
        this.maxed.node.active = !hasUpgrade;
        this.maxed.string = '已达上限';
        if (!hasUpgrade) return;
        this.upgradeTarget.string = '升级至 ' + state.nextCapacity;
        if (state.cost !== this.cachedCost) {
            this.price.string = state.cost.toLocaleString('zh-CN');
            this.cachedCost = state.cost;
        }
    }
}
