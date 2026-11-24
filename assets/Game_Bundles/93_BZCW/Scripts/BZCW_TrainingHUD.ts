import { BlockInputEvents, Button, Camera, Color, Graphics, Label, Node, Sprite, SpriteFrame, UIOpacity, UITransform, Vec3 } from 'cc';
import type { BZCW_TrainingProgress } from './BZCW_TrainingProgress';

const PROGRESS_WIDTH = 840;
const PROGRESS_HEIGHT = 76;
const EXPERIENCE_LIFETIME = .9;

const INK = new Color(15, 20, 37);
const WHITE = new Color(250, 251, 255);
const TRACK = new Color(26, 54, 87);
const CYAN = new Color(58, 229, 255);
const BLUE = new Color(0, 177, 242);
const PINK = new Color(255, 101, 174);
const MAGENTA = new Color(250, 0, 118);
const CREAM = new Color(255, 247, 215);
const GOLD_LIGHT = new Color(255, 232, 136);
const GOLD = new Color(255, 194, 52);
const DISABLED_BORDER = new Color(182, 173, 145);
const DISABLED_FILL = new Color(134, 127, 109);

interface ExperienceDisplay {
    level: number;
    experience: number;
    required: number;
}

interface ExperienceAnimation {
    from: ExperienceDisplay;
    to: ExperienceDisplay;
    elapsed: number;
}

interface ExperiencePopup {
    node: Node;
    opacity: UIOpacity;
    camera: Camera | null;
    origin: Vec3;
    elapsed: number;
}

function uiNode(parent: Node, name: string, width: number, height: number, x = 0, y = 0): Node {
    const node = new Node(name);
    node.layer = parent.layer;
    parent.addChild(node);
    node.setPosition(x, y);
    node.addComponent(UITransform).setContentSize(width, height);
    return node;
}

function rounded(graphics: Graphics, x: number, y: number, width: number, height: number, radius: number, color: Color) {
    if (width <= 0 || height <= 0) return;
    graphics.fillColor = color;
    graphics.roundRect(x, y, width, height, Math.min(radius, width / 2, height / 2));
    graphics.fill();
}

function plate(graphics: Graphics, width: number, height: number, radius: number, rim: Color, face: Color) {
    graphics.clear();
    rounded(graphics, -width / 2, -height / 2, width, height, radius, INK);
    rounded(graphics, -width / 2 + 5, -height / 2 + 5, width - 10, height - 10, radius - 5, rim);
    rounded(graphics, -width / 2 + 11, -height / 2 + 11, width - 22, height - 22, radius - 11, face);
}

function textNode(parent: Node, name: string, text: string, width: number, height: number, fontSize: number,
    color: Color, x = 0, y = 0, outline = 0): Label {
    const label = uiNode(parent, name, width, height, x, y).addComponent(Label);
    label.string = text;
    label.fontSize = fontSize;
    label.lineHeight = fontSize + 8;
    label.color = color;
    label.isBold = true;
    label.overflow = Label.Overflow.SHRINK;
    label.horizontalAlign = Label.HorizontalAlign.CENTER;
    label.verticalAlign = Label.VerticalAlign.CENTER;
    label.enableOutline = outline > 0;
    label.outlineColor = INK;
    label.outlineWidth = outline;
    return label;
}

function button(node: Node, click: () => void): Button {
    const control = node.addComponent(Button);
    control.target = node;
    control.transition = Button.Transition.SCALE;
    control.zoomScale = .95;
    node.on(Button.EventType.CLICK, click);
    return control;
}

function snapshot(progress: BZCW_TrainingProgress): ExperienceDisplay {
    return {
        level: progress.level,
        experience: progress.experience,
        required: progress.requiredExperience,
    };
}

function easeOut(value: number): number {
    return 1 - (1 - value) ** 3;
}

export class BZCW_TrainingHUD {
    readonly upgradePanel: Node;
    private readonly trainingPanel: Node;
    private readonly popupLayer: Node;
    private readonly fill: Graphics;
    private readonly levelText: Label;
    private readonly experienceText: Label;
    private readonly upgradeButton: Button;
    private readonly upgradeButtonBackground: Graphics;
    private readonly upgradePrice: Label;
    private readonly upgradeCoin: Node;
    private readonly upgradeGain: Label;
    private readonly popups: ExperiencePopup[] = [];
    private readonly projected = new Vec3();
    private width = 1920;
    private height = 1080;
    private scale = 1;
    private displayed: ExperienceDisplay = { level: 1, experience: 0, required: 1 };
    private animation: ExperienceAnimation | null = null;

    constructor(canvas: Node, panelLayer: Node, coinFrame: SpriteFrame | null,
        onStop: () => void, onUpgrade: () => void) {
        this.trainingPanel = uiNode(canvas, 'Training', PROGRESS_WIDTH, PROGRESS_HEIGHT);
        this.trainingPanel.setSiblingIndex(Math.max(0, panelLayer.getSiblingIndex() - 1));
        this.trainingPanel.active = false;
        this.popupLayer = uiNode(canvas, 'TrainingExperiencePopups', 0, 0);
        this.popupLayer.setSiblingIndex(this.trainingPanel.getSiblingIndex() + 1);

        const bar = uiNode(this.trainingPanel, 'Progress', PROGRESS_WIDTH, PROGRESS_HEIGHT);
        const track = bar.addComponent(Graphics);
        plate(track, PROGRESS_WIDTH, PROGRESS_HEIGHT, 28, new Color(115, 223, 140), TRACK);
        this.fill = uiNode(bar, 'Fill', PROGRESS_WIDTH, PROGRESS_HEIGHT).addComponent(Graphics);
        this.levelText = textNode(bar, 'Level', '', 300, 68, 37, WHITE, -248, 0, 4);
        this.levelText.horizontalAlign = Label.HorizontalAlign.LEFT;
        this.experienceText = textNode(bar, 'Experience', '', 320, 68, 37, WHITE, 238, 0, 4);
        this.experienceText.horizontalAlign = Label.HorizontalAlign.RIGHT;

        const stop = uiNode(this.trainingPanel, 'Stop', 284, 100, 0, 108);
        plate(stop.addComponent(Graphics), 284, 100, 32, PINK, MAGENTA);
        textNode(stop, 'Text', '停止', 245, 80, 52, WHITE, 0, 0, 5);
        button(stop, onStop);

        this.upgradePanel = uiNode(panelLayer, 'TrainingUpgrade', 492, 284);
        this.upgradePanel.active = false;
        this.upgradePanel.addComponent(BlockInputEvents);
        plate(this.upgradePanel.addComponent(Graphics), 492, 284, 33, GOLD, CREAM);
        textNode(this.upgradePanel, 'Title', '单杠升级', 340, 62, 45, INK, 0, 78);
        this.upgradeGain = textNode(this.upgradePanel, 'Gain', '', 408, 55, 33, TRACK, 0, 11);

        const upgrade = uiNode(this.upgradePanel, 'Upgrade', 255, 68, 0, -67);
        this.upgradeButtonBackground = upgrade.addComponent(Graphics);
        this.upgradeButton = button(upgrade, onUpgrade);
        this.upgradePrice = textNode(upgrade, 'Price', '', 160, 61, 35, INK, 19);
        this.upgradeCoin = uiNode(upgrade, 'Coin', 46, 40, -68);
        if (coinFrame) {
            const icon = this.upgradeCoin.addComponent(Sprite);
            icon.sizeMode = Sprite.SizeMode.CUSTOM;
            icon.spriteFrame = coinFrame;
        } else {
            const coin = this.upgradeCoin.addComponent(Graphics);
            rounded(coin, -19, -17, 38, 34, 15, INK);
            rounded(coin, -16, -14, 32, 28, 12, GOLD);
            rounded(coin, -11, -9, 22, 18, 8, GOLD_LIGHT);
        }
    }

    layout(width: number, height: number) {
        this.width = width;
        this.height = height;
        this.scale = Math.min(1, width / 1050, height / 550);
        this.trainingPanel.setScale(this.scale, this.scale, 1);
        this.trainingPanel.setPosition(0, -height / 2 + 56 * this.scale + 14);
        this.upgradePanel.setScale(this.scale, this.scale, 1);
    }

    showTraining(progress: BZCW_TrainingProgress) {
        this.animation = null;
        this.trainingPanel.active = true;
        this.renderProgress(snapshot(progress));
    }

    hideTraining() {
        this.animation = null;
        this.trainingPanel.active = false;
    }

    showRep(amount: number, player: Node, camera: Camera | null, progress: BZCW_TrainingProgress) {
        this.animation = { from: this.displayed, to: snapshot(progress), elapsed: 0 };

        const label = textNode(this.popupLayer, 'ExperienceGain',
            amount > 0 ? '+' + amount + ' 经验值' : '锻炼完成', 320, 72, 43, CYAN, 0, 0, 5);
        const origin = player.getWorldPosition();
        origin.y += .92;
        const popup = { node: label.node, opacity: label.node.addComponent(UIOpacity), camera, origin, elapsed: 0 };
        this.popups.push(popup);
        this.placePopup(popup);
    }

    refreshUpgrade(progress: BZCW_TrainingProgress) {
        const nextExperience = progress.nextExperiencePerRep;
        const maxed = nextExperience === null;
        const canUpgrade = progress.canUpgradeBar;
        this.upgradeGain.string = maxed ? '单杠已满级' : '升级后每次锻炼经验 +' + nextExperience;
        this.upgradePrice.string = progress.barUpgradeCost.toLocaleString('zh-CN');
        this.upgradeButton.node.active = !maxed;
        this.upgradeButton.interactable = canUpgrade;
        this.upgradeGain.node.setPosition(0, maxed ? -16 : 11);
        const rim = canUpgrade ? GOLD_LIGHT : DISABLED_BORDER;
        const face = canUpgrade ? GOLD : DISABLED_FILL;
        plate(this.upgradeButtonBackground, 255, 68, 23, rim, face);
        this.upgradePrice.color = canUpgrade ? INK : WHITE;
        const icon = this.upgradeCoin.getComponent(Sprite);
        if (icon) icon.grayscale = !canUpgrade;
    }

    update(dt: number) {
        if (this.animation) this.advanceProgress(dt, this.animation);
        for (let index = this.popups.length - 1; index >= 0; index--) {
            const popup = this.popups[index];
            popup.elapsed += dt;
            if (popup.elapsed >= EXPERIENCE_LIFETIME) {
                popup.node.destroy();
                this.popups.splice(index, 1);
            } else {
                this.placePopup(popup);
            }
        }
    }

    destroy() {
        this.trainingPanel.destroy();
        this.popupLayer.destroy();
        this.upgradePanel.destroy();
    }

    private advanceProgress(dt: number, animation: ExperienceAnimation) {
        animation.elapsed += dt;
        const { from, to, elapsed } = animation;
        const leveledUp = from.level !== to.level;
        const duration = leveledUp ? .52 : .36;
        if (elapsed >= duration) {
            this.renderProgress(to);
            this.animation = null;
            return;
        }
        if (!leveledUp) {
            this.renderProgress({ ...to, experience: from.experience + (to.experience - from.experience) * easeOut(elapsed / duration) });
            return;
        }
        const levelUpAt = .26;
        if (elapsed < levelUpAt) {
            this.renderProgress({ ...from, experience: from.experience + (from.required - from.experience) * easeOut(elapsed / levelUpAt) });
            return;
        }
        this.renderProgress({ ...to, experience: to.experience * easeOut((elapsed - levelUpAt) / (duration - levelUpAt)) });
    }

    private renderProgress(display: ExperienceDisplay) {
        this.displayed = display;
        this.levelText.string = '等级 ' + display.level;
        const experience = Math.floor(display.experience);
        this.experienceText.string = '经验 ' + experience + '/' + display.required;
        const ratio = Math.min(1, Math.max(0, display.experience / display.required));
        const left = -PROGRESS_WIDTH / 2 + 11;
        const fillWidth = (PROGRESS_WIDTH - 22) * ratio;
        this.fill.clear();
        rounded(this.fill, left, -27, fillWidth, 54, 16, CYAN);
        rounded(this.fill, left + 5, -21, fillWidth - 10, 42, 12, BLUE);
    }

    private placePopup(popup: ExperiencePopup) {
        const renderCamera = popup.camera?.camera;
        if (renderCamera && renderCamera.width > 0 && renderCamera.height > 0) {
            // PlayerHUD uses a fixed 1080-unit height, so project from actual render pixels into that layout.
            popup.camera!.worldToScreen(popup.origin, this.projected);
            popup.node.active = this.projected.z >= 0 && this.projected.z <= 1;
            this.projected.x = (this.projected.x / renderCamera.width - .5) * this.width;
            this.projected.y = (this.projected.y / renderCamera.height - .5) * this.height;
        } else {
            this.projected.set(0, 0, 0);
        }
        const fraction = popup.elapsed / EXPERIENCE_LIFETIME;
        const lift = 155 * this.scale * easeOut(fraction);
        popup.node.setPosition(this.projected.x, this.projected.y + lift, 0);
        const scale = this.scale * (1 + .16 * Math.sin(Math.PI * Math.min(1, fraction * 3)));
        popup.node.setScale(scale, scale, 1);
        popup.opacity.opacity = 255 * Math.min(1, (1 - fraction) / .55);
    }
}
