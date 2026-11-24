import { BlockInputEvents, Button, Camera, Canvas, Color, EventTouch, Graphics, Label, Node, UITransform, Vec3 } from 'cc';

const WIDTH = 560;
const HEIGHT = 254;
const TRACK_WIDTH = 366;
const GEAR_SIZE = 48;
const INK = new Color(15, 20, 37);
const CREAM = new Color(255, 247, 215);
const GOLD = new Color(255, 194, 52);
const GOLD_LIGHT = new Color(255, 232, 136);
const BROWN = new Color(112, 69, 41);
const TAN = new Color(218, 186, 124);
const WHITE = new Color(250, 251, 255);

function uiNode(parent: Node, name: string, width: number, height: number, x = 0, y = 0): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    node.setPosition(x, y);
    node.addComponent(UITransform).setContentSize(width, height);
    return node;
}

function rounded(graphics: Graphics, x: number, y: number, width: number, height: number, radius: number, color: Color) {
    graphics.fillColor = color;
    graphics.roundRect(x, y, width, height, radius);
    graphics.fill();
}

function plate(graphics: Graphics, width: number, height: number, radius: number, rim: Color, face: Color) {
    const x = -width / 2;
    const y = -height / 2;
    rounded(graphics, x, y, width, height, radius, INK);
    rounded(graphics, x + 4, y + 4, width - 8, height - 8, radius - 4, rim);
    rounded(graphics, x + 7, y + 7, width - 14, height - 14, radius - 7, face);
}

function textNode(parent: Node, name: string, value: string, width: number, height: number, size: number,
    color: Color, x: number, y: number, align = Label.HorizontalAlign.CENTER): Label {
    const label = uiNode(parent, name, width, height, x, y).addComponent(Label);
    label.string = value;
    label.fontSize = size;
    label.lineHeight = size + 5;
    label.color = color;
    label.isBold = true;
    label.overflow = Label.Overflow.SHRINK;
    label.enableWrapText = false;
    label.horizontalAlign = align;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    return label;
}

function button(node: Node, click: () => void): Button {
    const control = node.addComponent(Button);
    control.target = node;
    control.transition = Button.Transition.SCALE;
    control.zoomScale = .94;
    node.on(Button.EventType.CLICK, click);
    return control;
}

function drawGear(graphics: Graphics) {
    const radii = [10.5, 14, 14, 10.5];
    for (let i = 0; i < 32; i++) {
        const angle = i * Math.PI / 16;
        const radius = radii[i % radii.length];
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (i === 0) graphics.moveTo(x, y);
        else graphics.lineTo(x, y);
    }
    graphics.close();
    graphics.fillColor = BROWN;
    graphics.fill();
    graphics.fillColor = GOLD_LIGHT;
    graphics.circle(0, 0, 5);
    graphics.fill();
}

export class BZCW_ThrowPowerPanel {
    readonly panel: Node;
    private readonly gear: Node;
    private readonly camera: Camera | null;
    private readonly track: UITransform;
    private readonly handle: Node;
    private readonly touchPoint = new Vec3();
    private readonly fill: Graphics;
    private readonly currentPower: Label;
    private readonly maxPower: Label;
    private readonly landing: Label;
    private readonly decrease: Button;
    private readonly increase: Button;
    private selected = 1;
    private maximum = 1;

    constructor(powerHud: Node, panelLayer: Node, onOpen: () => void, onClose: () => void,
        private readonly onChange: (power: number) => void) {
        this.camera = panelLayer.parent?.getComponent(Canvas)?.cameraComponent ?? null;
        const powerTransform = powerHud.getComponent(UITransform)!;
        const rightEdge = powerTransform.width * (1 - powerTransform.anchorX);
        this.gear = uiNode(powerHud, 'AdjustThrowPower', GEAR_SIZE, GEAR_SIZE, rightEdge + GEAR_SIZE / 2 + 7);
        const gearFace = this.gear.addComponent(Graphics);
        plate(gearFace, GEAR_SIZE, GEAR_SIZE, 15, GOLD_LIGHT, GOLD);
        drawGear(gearFace);
        button(this.gear, onOpen);

        this.panel = uiNode(panelLayer, 'ThrowPower', WIDTH, HEIGHT);
        this.panel.active = false;
        this.panel.addComponent(BlockInputEvents);
        const background = this.panel.addComponent(Graphics);
        plate(background, WIDTH, HEIGHT, 30, GOLD, CREAM);
        rounded(background, -WIDTH / 2 + 14, 57, WIDTH - 28, 55, 15, GOLD_LIGHT);
        rounded(background, -WIDTH / 2 + 21, -105, WIDTH - 42, 57, 16, BROWN);

        const { LEFT, RIGHT } = Label.HorizontalAlign;
        textNode(this.panel, 'Title', '投掷力量', 192, 48, 31, INK, -159, 84, LEFT);
        this.currentPower = textNode(this.panel, 'CurrentPower', '', 200, 43, 25, INK, -155, 33, LEFT);
        this.maxPower = textNode(this.panel, 'MaxPower', '', 200, 43, 25, BROWN, 155, 33, RIGHT);
        textNode(this.panel, 'LandingTitle', '满力度落点', 150, 47, 24, GOLD_LIGHT, -168, -76, LEFT);
        this.landing = textNode(this.panel, 'Landing', '', 323, 47, 27, WHITE, 86, -76, RIGHT);

        const close = uiNode(this.panel, 'Close', 44, 44, 231, 84);
        plate(close.addComponent(Graphics), 44, 44, 14, new Color(255, 101, 174), new Color(250, 0, 118));
        textNode(close, 'Text', '×', 32, 38, 31, WHITE, 0, 1);
        button(close, onClose);

        const track = uiNode(this.panel, 'PowerSlider', TRACK_WIDTH + 44, 48, 0, -13);
        this.track = track.getComponent(UITransform)!;
        const trackGraphics = track.addComponent(Graphics);
        const trackLeft = -TRACK_WIDTH / 2;
        rounded(trackGraphics, trackLeft - 8, -14, TRACK_WIDTH + 16, 28, 14, INK);
        rounded(trackGraphics, trackLeft - 4, -10, TRACK_WIDTH + 8, 20, 10, TAN);
        this.fill = uiNode(track, 'Fill', TRACK_WIDTH, 20).addComponent(Graphics);

        this.handle = uiNode(track, 'Handle', 44, 44);
        const handleFace = this.handle.addComponent(Graphics);
        handleFace.fillColor = INK;
        handleFace.circle(0, 0, 21);
        handleFace.fill();
        handleFace.fillColor = GOLD_LIGHT;
        handleFace.circle(0, 0, 17);
        handleFace.fill();
        handleFace.fillColor = BROWN;
        handleFace.circle(0, 0, 6);
        handleFace.fill();

        track.on(Node.EventType.TOUCH_START, this.slide, this);
        track.on(Node.EventType.TOUCH_MOVE, this.slide, this);
        this.decrease = this.createStepButton('Decrease', '−', -230, -1);
        this.increase = this.createStepButton('Increase', '+', 230, 1);
        this.refresh(1, 1, '');
    }

    layout(width: number, height: number) {
        const edge = 20;
        const scale = Math.min(1, (width - edge * 2) / WIDTH, (height - edge * 2) / HEIGHT);
        if (scale <= 0) return;
        this.panel.setScale(scale, scale, 1);
        const layer = this.panel.parent!.getComponent(UITransform)!;
        const anchor = layer.convertToNodeSpaceAR(this.gear.worldPosition);
        const halfWidth = WIDTH * scale / 2;
        const halfHeight = HEIGHT * scale / 2;
        const maxX = width / 2 - edge - halfWidth;
        const maxY = height / 2 - edge - halfHeight;
        const below = anchor.y - 36 - halfHeight;
        const y = below >= -maxY ? below : anchor.y + 36 + halfHeight;
        const x = anchor.x + halfWidth - (GEAR_SIZE / 2 + 8) * scale;
        this.panel.setPosition(Math.max(-maxX, Math.min(maxX, x)),
            Math.max(-maxY, Math.min(maxY, y)));
    }

    refresh(selected: number, maximum: number, landing: string) {
        this.maximum = Math.max(1, Math.floor(maximum));
        this.selected = this.clampPower(selected);
        this.currentPower.string = '当前 ' + this.selected.toLocaleString('zh-CN');
        this.maxPower.string = '上限 ' + this.maximum.toLocaleString('zh-CN');
        this.landing.string = landing;
        this.decrease.interactable = this.selected > 1;
        this.increase.interactable = this.selected < this.maximum;
        this.updateSlider();
    }

    destroy() {
        this.gear.destroy();
        this.panel.destroy();
    }

    private createStepButton(name: string, symbol: string, x: number, step: number): Button {
        const node = uiNode(this.panel, name, 46, 46, x, -13);
        plate(node.addComponent(Graphics), 46, 46, 14, GOLD_LIGHT, GOLD);
        textNode(node, 'Text', symbol, 36, 39, 32, INK, 0, 1);
        return button(node, () => this.changePower(this.selected + step));
    }

    private slide(event: EventTouch) {
        // Match the HUD's camera projection when the viewport differs from the design size.
        const location = this.camera ? event.getLocation() : event.getUILocation();
        this.touchPoint.set(location.x, location.y, 0);
        if (this.camera) this.camera.screenToWorld(this.touchPoint, this.touchPoint);
        const local = this.track.convertToNodeSpaceAR(this.touchPoint, this.touchPoint);
        this.changePower(1 + (.5 + local.x / TRACK_WIDTH) * (this.maximum - 1));
    }

    private clampPower(power: number): number {
        return Math.max(1, Math.min(this.maximum, Math.round(power)));
    }

    private changePower(power: number) {
        const selected = this.clampPower(power);
        if (selected !== this.selected) this.onChange(selected);
    }

    private updateSlider() {
        const progress = this.maximum === 1 ? 0 : (this.selected - 1) / (this.maximum - 1);
        this.handle.setPosition(TRACK_WIDTH * (progress - .5), 0);
        this.fill.clear();
        rounded(this.fill, -TRACK_WIDTH / 2 - 4, -10, TRACK_WIDTH * progress + 8, 20, 4, GOLD);
    }
}
