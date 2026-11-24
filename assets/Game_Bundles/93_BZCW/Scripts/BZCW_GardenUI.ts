import { assetManager, BlockInputEvents, BoxCollider, Button, Color, director, Graphics, instantiate, Label, Node, Prefab, SceneAsset, Sprite, SpriteFrame, sys, Tween, tween, UIOpacity, UITransform, Vec3 } from 'cc';
import Banner from '../../../Scripts/Banner';
import { AudioManager, Audios } from '../../../Scripts/Framework/Managers/AudioManager';
import { ProjectEvent, ProjectEventManager } from '../../../Scripts/Framework/Managers/ProjectEventManager';
import { BZCW_PlayerController } from './BZCW_PlayerController';
import { BZCW_TrainingHUD } from './BZCW_TrainingHUD';
import { BZCW_TrainingProgress } from './BZCW_TrainingProgress';
import { BZCW_TrainingZones } from './BZCW_TrainingZones';
import { BZCW_AnimalWorld, CAPTURE_SECONDS } from './BZCW_AnimalWorld';
import { ANIMALS as animals, animalIncome, animalTraits, readAnimalProgress, rollAnimal, type AnimalVariant, type OwnedAnimal } from './BZCW_AnimalData';

import { BZCW_FOOD_SHOP as bait } from './BZCW_Constant';
import { BZCW_AnimalIndex } from './BZCW_AnimalIndex';
import { BZCW_PetManager } from './BZCW_PetManager';
import { BZCW_FoodShop } from './BZCW_FoodShop';
import { BZCW_ThrowPowerPanel } from './BZCW_ThrowPowerPanel';
import { BZCW_PastureSign } from './BZCW_PastureSign';
import { BZCW_PastureVisual } from './BZCW_PastureVisual';

const panelNames = ['BaitShop', 'CharacterSelect', 'AnimalIndex', 'PetManager', 'ThrowMeter', 'CaptureResult', 'TrainingUpgrade', 'Settings', 'ThrowPower', 'Cheats'] as const;
type Panel = (typeof panelNames)[number];
const CHARACTER_SAVE = '93_BZCW.characters.v1';
const HOME_SCENE_UUID = '71e88440-d68c-4f73-8b82-bfa75fb90d57';
const pageSize = 4;
const throwZoneReentryMargin = 0.25;
const throwMeterTravel = 640;
const maxThrowPower = 20;
const trainingZoneReentryMargin = 0.16;
const trainingSpeeds = [1, 2, 5, 10];

export class BZCW_GardenUI {
    private readonly nodes = new Map<string, Node>();
    private readonly sceneHUD: Node | null;
    private readonly progressWidths = new Map<string, number>();
    private readonly shade = new Node('GardenModalShade');
    private readonly throwFrame = new Node('ThrowCinematicFrame');
    private readonly throwFrameGraphics: Graphics;
    private throwFrameAmount = 0;
    private panel: Panel | null = null;
    private width = 0;
    private height = 0;
    private scale = 1;
    private readonly training: BZCW_TrainingProgress;
    private readonly trainingHUD: BZCW_TrainingHUD;
    private readonly trainingZones: BZCW_TrainingZones;
    private readonly throwPowerPanel: BZCW_ThrowPowerPanel;
    private get coins() { return this.training.coins; }
    private set coins(value: number) { this.training.coins = value; }
    private readonly gripCenter = new Vec3();
    private readonly shop: BZCW_FoodShop;
    private readonly animalIndex: BZCW_AnimalIndex;
    private get equippedBait() { return Math.max(0, bait.findIndex(entry => entry.id === this.training.equippedFood)); }
    private readonly discovered: Set<number>;
    private readonly pets: Map<number, OwnedAnimal>;
    private readonly petManager: BZCW_PetManager;
    private readonly pastureSign: BZCW_PastureSign;
    private readonly pastureVisual: BZCW_PastureVisual;
    private pasturePlaced = 0;
    private nextPetId: number;
    private repeatedCaptures: number;
    private readonly world: BZCW_AnimalWorld | null;
    private genericIcon: SpriteFrame | null = null;
    private trainingActive = false;
    private trainingZoneUsed = false;
    private upgradeZoneUsed = false;
    private readonly throwZone: BoxCollider | null;
    private readonly throwZonePoint = new Vec3();
    private throwZoneUsed = false;
    private throwTime = 0;
    private captureTime: number | null = null;
    private waitingForFlight = false;
    private readonly toastOpacity: UIOpacity;
    private pendingAnimal: AnimalVariant | null = null;
    private throwDistance = 0;
    private elapsedIncome = 0;
    private alternateUnlocked = false;
    private destroyed = false;
    private readonly graphics: Graphics;
    private readonly panelLayer = new Node('GardenPanels');

    constructor(private readonly hud: Node, prefabs: Prefab[], private readonly player: BZCW_PlayerController | null,
        trainingBar: Node | null, trainingZone: Node | null, upgradeZone: Node | null,
        trainingRadius: number, upgradeRadius: number, animalPrefabs: Prefab[],
        private readonly animalIcons: (SpriteFrame | null)[], private readonly foodIcons: SpriteFrame[] = []) {
        this.throwZone = player?.node.scene?.getChildByName('BZCW_ThrowZone')?.getComponent(BoxCollider) ?? null;
        this.training = new BZCW_TrainingProgress(trainingBar);
        const saved = readAnimalProgress(this.training.savedGarden, this.training.pastureTier.capacity);
        this.discovered = saved.discovered;
        this.pets = saved.pets;
        this.nextPetId = saved.nextPetId;
        this.repeatedCaptures = saved.repeats;
        this.sceneHUD = hud.getChildByName('GardenHUD');
        if (this.sceneHUD) this.nodes.set('GardenHUD', this.sceneHUD);
        this.shade.layer = hud.layer;
        this.shade.addComponent(UITransform);
        this.shade.addComponent(BlockInputEvents);
        this.shade.on(Node.EventType.TOUCH_END, () => {
            if (this.panel === 'ThrowMeter') this.confirmThrow();
            else if (this.panel === 'TrainingUpgrade' || this.panel === 'ThrowPower') this.setPanel(null);
        }, this);
        this.graphics = this.shade.addComponent(Graphics);
        this.throwFrame.layer = hud.layer;
        this.throwFrame.active = false;
        this.throwFrameGraphics = this.throwFrame.addComponent(Graphics);
        hud.addChild(this.throwFrame);
        hud.addChild(this.shade);
        this.panelLayer.layer = hud.layer;
        this.panelLayer.addComponent(UITransform);
        hud.addChild(this.panelLayer);
        for (const prefab of prefabs) {
            if (prefab.name === 'Training' || this.nodes.has(prefab.name)) continue;
            const node = instantiate(prefab);
            node.active = prefab.name === 'GardenHUD';
            this.nodes.set(prefab.name, node);
            const fill = node.getChildByPath('Progress/Fill')?.getComponent(UITransform);
            if (fill) this.progressWidths.set(prefab.name, fill.width);
            if (node.active) {
                hud.addChild(node);
                node.setSiblingIndex(this.shade.getSiblingIndex());
            } else {
                this.panelLayer.addChild(node);
            }
        }
        const toast = this.get('GardenNotification');
        this.toastOpacity = toast.getComponent(UIOpacity) ?? toast.addComponent(UIOpacity);
        const coinFrame = this.get('GardenHUD', 'Coins').getChildByName('Icon')?.getComponent(Sprite)?.spriteFrame ?? null;
        this.trainingHUD = new BZCW_TrainingHUD(hud, this.panelLayer, coinFrame,
            () => this.stopTraining(), () => this.upgradeTrainingBar());
        this.nodes.set('TrainingUpgrade', this.trainingHUD.upgradePanel);
        this.throwPowerPanel = new BZCW_ThrowPowerPanel(this.get('GardenHUD', 'Power'), this.panelLayer,
            () => this.open('ThrowPower'), () => this.setPanel(null), value => {
                this.training.setThrowPower(value);
                this.refreshStats();
            });
        this.nodes.set('ThrowPower', this.throwPowerPanel.panel);
        this.trainingZones = new BZCW_TrainingZones(hud, trainingBar, player?.camera ?? null,
            trainingZone, upgradeZone, trainingRadius, upgradeRadius, coinFrame);
        this.shop = new BZCW_FoodShop(this.get('BaitShop'), player?.throwFlight?.foods ?? [],
            this.get('GardenHUD', 'Coins'), index => this.buy(index));
        const pastureParent = player?.node.scene?.getChildByName('Lobby_Facilities') ?? player?.node.scene;
        const pastureRoot = player?.node.scene?.getChildByPath('BZCW_ObstacleBoxes/Fences/BZCW_Pasture') ?? null;
        this.pastureVisual = new BZCW_PastureVisual(pastureRoot);
        const pasture = this.training.pastureTier;
        this.pastureVisual.apply(pasture.scale, pasture.crystal);
        const pawFrame = this.get('GardenHUD').getChildByPath('OpenPets/Icon')?.getComponent(Sprite)?.spriteFrame ?? null;
        this.pastureSign = new BZCW_PastureSign(hud, player?.camera ?? null,
            pastureRoot?.getChildByName('BZCW_PastureSign') ?? null, coinFrame, () => this.upgradePasture(), pawFrame);
        this.world = pastureParent && player
            ? new BZCW_AnimalWorld(pastureParent, animalPrefabs, player.throwFlight, () => player.visualHeight, pastureRoot) : null;
        this.restoreCharacter();
        for (const pet of this.pets.values()) {
            if (!pet.placed) continue;
            this.pasturePlaced++;
            this.world?.place(pet, true);
        }
        this.genericIcon = this.get('CaptureResult', 'TitleIcon').getComponent(Sprite)?.spriteFrame ?? null;
        this.animalIndex = new BZCW_AnimalIndex(this.get('AnimalIndex'), animalIcons, animalPrefabs, this.genericIcon);
        this.petManager = new BZCW_PetManager(this.get('PetManager'),
            species => this.animalIndex.getIcon(species), id => this.place(id), id => this.sellPet(id), () => this.equipBest());
        this.get('GardenHUD', 'OpenThrow').active = false;
        this.get('ThrowMeter', 'Throw').getComponent(Button)!.enabled = false;
        this.get('ThrowMeter', 'Close').active = false;
        this.text('ThrowMeter', 'Throw/Text', '点击屏幕任意位置投掷');
        this.buildSettings();
        this.buildCheats();
        this.bind();
        this.setPanel(null);
        this.refreshEquippedFood();
        this.refreshStats();
        if (player) player.gardenAction = this.handleAction;
    }

    destroy() {
        this.destroyed = true;
        if (this.player?.gardenAction === this.handleAction) {
            this.player.gardenAction = null;
            this.player.trainingUpgradeOpen = false;
            this.player.throwPanelOpen = false;
            this.player.stopPullUp();
            this.player.setTrainingSpeed(1);
        }
        this.trainingHUD.destroy();
        this.throwPowerPanel.destroy();
        this.trainingZones.destroy();
        this.pastureSign.destroy();
        this.pastureVisual.destroy();
        Tween.stopAllByTarget(this.get('GardenNotification'));
        Tween.stopAllByTarget(this.toastOpacity);
        this.world?.destroy();
        this.shop.destroy();
        this.animalIndex.destroy();
        if (this.sceneHUD) {
            for (const control of this.sceneHUD.children ?? []) control.targetOff(this);
        } else {
            this.nodes.get('GardenHUD')?.destroy();
        }
        this.shade.destroy();
        this.throwFrame.destroy();
        this.panelLayer.destroy();
    }

    layout(width: number, height: number) {
        if (this.width === width && this.height === height) return;
        this.width = width;
        this.height = height;
        this.scale = Math.min(1, width / 1050);
        if (!this.sceneHUD) {
            const shortcut = this.get('GardenHUD');
            shortcut.setPosition(-width / 2 + 28 + 190 * this.scale, height / 2 - 116 - 71 * this.scale);
            const fromScreenY = (y: number) => (y - shortcut.position.y) / this.scale;
            this.get('GardenHUD', 'Coins').setPosition(-100, fromScreenY(-height / 2 + 218 * this.scale));
            this.get('GardenHUD', 'Power').setPosition(-100, fromScreenY(-height / 2 + 282 * this.scale));
            this.get('GardenHUD', 'OpenThrow').setPosition(
                -shortcut.position.x / this.scale, fromScreenY(-height / 2 + 115 * this.scale));
        }
        for (const node of this.nodes.values()) {
            if (node === this.sceneHUD || node === this.trainingHUD.upgradePanel || node === this.throwPowerPanel.panel) continue;
            node.setScale(this.scale, this.scale, 1);
        }
        this.shop.layout(width, height);
        this.animalIndex.layout(width, height);
        this.petManager.layout(width, height);
        this.trainingHUD.layout(width, height);
        this.throwPowerPanel.layout(width, height);
        const throwScale = Math.min(this.scale, height / 1000);
        this.get('ThrowMeter').setScale(throwScale, throwScale, 1);
        this.get('CaptureProgress').setPosition(0, -height / 2 + 175);
        this.get('CaptureResult').setPosition(-width / 4, 0);
        this.get('GardenNotification').setPosition(0, height / 2 - 235);
        this.shade.getComponent(UITransform)!.setContentSize(width, height);
        this.drawShade();
        this.drawThrowFrame();
    }

    private drawShade() {
        const { width, height } = this.shade.getComponent(UITransform)!.contentSize;
        this.graphics.clear();
        this.graphics.fillColor = new Color(26, 27, 18, this.panel === 'CaptureResult' ? 55 : 158);
        this.graphics.rect(-width / 2, -height / 2, width, height);
        this.graphics.fill();
    }

    private drawThrowFrame() {
        const graphics = this.throwFrameGraphics;
        this.throwFrame.active = this.throwFrameAmount > 0;
        if (!this.throwFrame.active) return;
        graphics.clear();
        graphics.fillColor = Color.BLACK;
        const barHeight = this.height * .065 * this.throwFrameAmount;
        graphics.rect(-this.width / 2, -this.height / 2, this.width, barHeight);
        graphics.rect(-this.width / 2, this.height / 2 - barHeight, this.width, barHeight);
        graphics.fill();
    }

    update(dt: number) {
        this.world?.update(dt);
        this.shop.update(dt);
        const frameTarget = this.player?.throwFlight?.windingUp ? 1 : 0;
        if (this.throwFrameAmount !== frameTarget) {
            const step = dt * (frameTarget ? 8 : 6);
            this.throwFrameAmount = frameTarget ? Math.min(1, this.throwFrameAmount + step) : Math.max(0, this.throwFrameAmount - step);
            this.drawThrowFrame();
        }
        this.elapsedIncome += dt;
        if (this.elapsedIncome >= 1) {
            const seconds = Math.floor(this.elapsedIncome);
            this.elapsedIncome -= seconds;
            let income = 0;
            for (const pet of this.pets.values()) {
                if (pet.placed) income += animalIncome(pet) * seconds;
            }
            if (income > 0) {
                this.coins += income;
                this.refreshStats();
            }
        }
        this.updateTraining();
        if (this.throwZoneUsed && !this.isInThrowZone(throwZoneReentryMargin)) this.throwZoneUsed = false;
        if (this.panel === 'ThrowMeter') {
            if (!this.isInThrowZone()) this.setPanel(null);
            else {
                this.throwTime += dt;
                this.updateThrowMeter();
            }
        } else if (!this.throwZoneUsed) {
            this.openThrowMeter();
        }
        if (this.waitingForFlight && !this.player?.throwFlight?.busy) {
            this.waitingForFlight = false;
            const flight = this.player?.throwFlight;
            if (flight?.completed) this.startCapture(flight.landedDistance);
        }
        if (this.captureTime !== null) {
            if (!this.player?.throwFlight?.completed) {
                this.captureTime = null;
                this.pendingAnimal = null;
                this.world?.endCapture();
                this.get('CaptureProgress').active = false;
                return;
            }
            this.captureTime += dt;
            this.world?.updateCapture(this.captureTime);
            this.progress('CaptureProgress', this.captureTime / CAPTURE_SECONDS);
            if (this.captureTime >= CAPTURE_SECONDS) this.showResult();
        }
    }

    lateUpdate(dt: number) {
        this.trainingHUD.update(dt);
        this.trainingZones.updatePrice(this.training.barUpgradeCost, this.training.barLevel >= this.training.maxBarLevel,
            !this.trainingActive && !this.panel && !this.waitingForFlight && this.captureTime === null);
        const pasture = this.training.pastureTier;
        const nextPasture = this.training.nextPastureTier;
        this.pastureSign.update({
            placed: this.pasturePlaced,
            capacity: pasture.capacity,
            nextCapacity: nextPasture?.capacity ?? null,
            cost: nextPasture?.cost ?? 0,
            canUpgrade: this.training.canUpgradePasture,
            crystal: pasture.crystal,
        }, !this.panel && !this.trainingActive && !this.waitingForFlight && this.captureTime === null);
    }

    private readonly handleAction = (action: string) => {
        if (action === 'Throw') this.openThrowMeter();
        if (action === 'Cheats') {
            if (this.panel === 'Cheats') this.setPanel(null);
            else if (!this.panel && !this.waitingForFlight && this.captureTime === null && !this.player?.throwFlight?.busy) {
                this.setPanel('Cheats');
            }
        }
    };

    private bind() {
        this.click('GardenHUD', 'OpenShop', () => this.open('BaitShop'));
        this.click('GardenHUD', 'OpenIndex', () => this.open('AnimalIndex'));
        this.click('GardenHUD', 'OpenPets', () => this.open('PetManager'));
        this.click('GardenHUD', 'OpenCharacters', () => this.open('CharacterSelect'));
        this.get('GardenHUD').getChildByName('OpenSettings')?.on(Button.EventType.CLICK, () => {
            this.playSettingsClick();
            this.open('Settings');
        }, this);
        this.click('Settings', 'Music', () => {
            AudioManager.IsMusicOn = !AudioManager.IsMusicOn;
            this.playSettingsClick();
            this.refreshSettings();
        });
        this.click('Settings', 'Sound', () => {
            AudioManager.IsSoundOn = !AudioManager.IsSoundOn;
            this.playSettingsClick();
            this.refreshSettings();
        });
        this.click('Settings', 'Home', () => this.returnHome());
        this.click('CharacterSelect', 'Character0/Use', () => this.chooseCharacter(0));
        this.click('CharacterSelect', 'Character1/Use', () => this.chooseCharacter(1));
        this.click('CharacterSelect', 'Character1/Get_Video', () => this.unlockCharacter());
        for (const name of panelNames) {
            if (name === 'TrainingUpgrade' || name === 'ThrowPower' || name === 'ThrowMeter') continue;
            this.click(name, 'Close', () => {
                if (name === 'CaptureResult') this.acceptResult();
                else this.setPanel(null);
            });
        }
        this.click('CaptureResult', 'Accept', () => this.acceptResult());
    }

    private click(view: string, target: string, callback: () => void) {
        this.get(view, target).on(Button.EventType.CLICK, callback, this);
    }

    private get(view: string, path?: string): Node {
        const root = this.nodes.get(view)!;
        return path ? root.getChildByPath(path)! : root;
    }

    private text(view: string, path: string, value: string) {
        this.get(view, path).getComponent(Label)!.string = value;
    }

    private button(parent: Node, source: Node, name: string, title: string, x: number, y: number, width: number) {
        const button = instantiate(source);
        button.name = name;
        parent.addChild(button);
        button.setPosition(x, y);
        button.getComponent(UITransform)!.width = width;
        const label = button.getChildByName('Text')!.getComponent(Label)!;
        label.string = title;
        label.getComponent(UITransform)!.width = width;
        return button;
    }

    private buildGardenPanel(name: 'Settings' | 'Cheats', title: string) {
        const result = this.get('CaptureResult');
        const panel = new Node(name);
        panel.layer = this.hud.layer;
        panel.addComponent(UITransform).setContentSize(542, 337);
        this.panelLayer.addChild(panel);
        this.nodes.set(name, panel);
        for (const child of ['PanelBackground', 'Title', 'Close']) panel.addChild(instantiate(result.getChildByName(child)!));
        this.text(name, 'Title', title);
        return panel;
    }

    private buildSettings() {
        const settings = this.buildGardenPanel('Settings', '设置');
        const pageButton = this.get('CaptureResult', 'Accept');
        this.button(settings, pageButton, 'Music', '', 0, 48, 300);
        this.button(settings, pageButton, 'Sound', '', 0, -18, 300);
        this.button(settings, pageButton, 'Home', '返回主页', 0, -108, 230);
    }

    private buildCheats() {
        const panel = this.buildGardenPanel('Cheats', '作弊面板');
        const source = this.get('CaptureResult', 'Accept');
        const speedLabel = instantiate(this.get('Cheats', 'Title'));
        speedLabel.name = 'TrainingSpeed';
        panel.addChild(speedLabel);
        speedLabel.setPosition(0, 59);
        const label = speedLabel.getComponent(Label)!;
        label.fontSize = 28;
        label.lineHeight = 34;
        label.string = '锻炼速度 ×1';
        trainingSpeeds.forEach((speed, index) => {
            const node = this.button(panel, source, 'Speed' + speed, '×' + speed, (index - 1.5) * 104, 0, 94);
            node.on(Button.EventType.CLICK, () => {
                this.player?.setTrainingSpeed(speed);
                label.string = '锻炼速度 ×' + speed;
            });
        });
        const coins = this.button(panel, source, 'AddCoins', '增加 10,000 金币', 0, -89, 300);
        coins.on(Button.EventType.CLICK, () => {
            this.coins += 10000;
            this.refreshStats();
            this.notify('金币 +10,000');
        });
    }

    private playSettingsClick() {
        AudioManager.Instance?.PlayCommonSFX(Audios.ButtonClick);
    }

    private returnHome() {
        const button = this.get('Settings', 'Home').getComponent(Button)!;
        if (!button.interactable) return;
        this.playSettingsClick();
        const goHome = () => {
            if (this.destroyed || !button.interactable) return;
            button.interactable = false;
            this.saveAnimals();
            ProjectEventManager.emit(ProjectEvent.返回主页, 'BZCW_Game');
            director.getScene()?.emit('退出游戏');
            this.loadHomeScene(button);
        };
        const events = ProjectEventManager.Instance.node;
        if (events?.hasEventListener(ProjectEvent.返回主页按钮事件)) {
            events.emit(ProjectEvent.返回主页按钮事件, goHome, goHome);
        } else {
            goHome();
        }
    }

    private loadHomeScene(button: Button) {
        const loadByUuid = () => {
            if (this.destroyed) return;
            assetManager.loadAny({ uuid: HOME_SCENE_UUID }, (error, scene: SceneAsset) => {
                if (this.destroyed) return;
                if (error || !scene?.scene) {
                    button.interactable = true;
                    this.notify('暂时无法返回主页');
                    return;
                }
                director.runScene(scene);
            });
        };
        const registered = assetManager.bundles.find(bundle => !!bundle.getSceneInfo('Start'));
        if (registered && director.loadScene('Start', error => {
            if (error) loadByUuid();
        })) return;
        loadByUuid();
    }

    private refreshSettings() {
        for (const [key, name, enabled] of [
            ['Music', '音乐', AudioManager.IsMusicOn],
            ['Sound', '音效', AudioManager.IsSoundOn],
        ] as const) {
            this.text('Settings', key + '/Text', name + (enabled ? '  开启' : '  关闭'));
            this.get('Settings', key).getComponent(Sprite)!.grayscale = !enabled;
        }
    }

    private setIcon(view: string, path: string, index: number) {
        const sprite = this.get(view, path).getComponent(Sprite)!;
        sprite.spriteFrame = this.animalIcons[index] ?? this.genericIcon;
        const size = sprite.spriteFrame?.originalSize;
        if (!size) return;
        const transform = sprite.getComponent(UITransform)!;
        const fit = Math.max(transform.width, transform.height) / Math.max(size.width, size.height);
        transform.setContentSize(size.width * fit, size.height * fit);
    }

    private open(panel: Panel) {
        if (this.waitingForFlight || this.captureTime !== null) return;
        this.stopTraining();
        if (panel === 'BaitShop') this.refreshShop();
        if (panel === 'CharacterSelect') this.refreshCharacters();
        if (panel === 'AnimalIndex') this.animalIndex.refresh(this.discovered);
        if (panel === 'PetManager') this.refreshPets();
        if (panel === 'TrainingUpgrade') this.trainingHUD.refreshUpgrade(this.training);
        if (panel === 'ThrowPower') {
            this.throwPowerPanel.layout(this.width, this.height);
            this.refreshThrowPower();
        }
        if (panel === 'Settings') this.refreshSettings();
        this.setPanel(panel);
    }

    private setPanel(panel: Panel | null) {
        this.panel = panel;
        if (this.player) {
            this.player.trainingUpgradeOpen = panel === 'TrainingUpgrade' || panel === 'Cheats';
            this.player.throwPanelOpen = panel === 'ThrowMeter';
        }
        this.shade.active = panel !== null;
        if (panel) this.drawShade();
        this.get('GardenHUD').active = panel === null || panel === 'ThrowPower' || panel === 'Cheats';
        for (const name of panelNames) this.get(name).active = name === panel;
        this.shop.setOpen(panel === 'BaitShop');
        this.animalIndex.setOpen(panel === 'AnimalIndex' || panel === 'PetManager');
    }

    private restoreCharacter() {
        try {
            const saved = JSON.parse(sys.localStorage.getItem(CHARACTER_SAVE) ?? 'null');
            this.alternateUnlocked = saved?.alternateUnlocked === true;
            if (this.alternateUnlocked && saved?.selected === 1) this.player?.equipCharacter(1);
        } catch {
            // A damaged or unavailable save starts with the default character.
        }
    }

    private saveCharacter() {
        try {
            sys.localStorage.setItem(CHARACTER_SAVE, JSON.stringify({
                alternateUnlocked: this.alternateUnlocked,
                selected: this.player?.characterIndex ?? 0,
            }));
        } catch {
            // The current session still retains its unlock and selection.
        }
    }

    private refreshCharacters() {
        const video = this.get('CharacterSelect', 'Character1/Get_Video');
        video.active = !this.alternateUnlocked;
        for (let index = 0; index < 2; index++) {
            const path = 'Character' + index;
            const selected = index === (this.player?.characterIndex ?? 0);
            const locked = index === 1 && !this.alternateUnlocked;
            const use = this.get('CharacterSelect', path + '/Use');
            use.active = !locked && !selected;
            this.get('CharacterSelect', path + '/Checked').active = selected && !locked;
        }
    }

    private chooseCharacter(index: number) {
        if (this.panel !== 'CharacterSelect' || (index === 1 && !this.alternateUnlocked)) return;
        if (this.player?.equipCharacter(index)) {
            this.saveCharacter();
        } else {
            this.notify('当前无法切换角色');
        }
        this.refreshCharacters();
    }

    private unlockCharacter() {
        if (this.panel !== 'CharacterSelect' || this.alternateUnlocked) return;
        try {
            Banner.Instance.ShowVideoAd(() => {
                if (this.destroyed || this.alternateUnlocked) return;
                this.alternateUnlocked = true;
                this.saveCharacter();
                this.notify('角色已解锁');
                this.refreshCharacters();
            });
        } catch {
            this.notify('当前无法播放激励视频');
        }
    }

    private refreshShop() {
        this.shop.refresh(this.coins, this.equippedBait, index => {
            const food = bait[index];
            return this.training.ownsFood(food.id, food.price);
        });
    }

    private buy(index: number) {
        const entry = bait[index];
        if (!entry) return;
        if (!this.training.equipFood(entry.id, entry.price)) {
            this.notify('金币不足');
            return;
        }
        this.refreshEquippedFood();
        this.refreshStats();
        this.notify('已装备 ' + entry.name);
    }

    private refreshEquippedFood() {
        const icon = this.foodIcons[this.equippedBait];
        if (icon) this.get('GardenHUD', 'OpenThrow/Icon').getComponent(Sprite)!.spriteFrame = icon;
    }

    private refreshPets() {
        this.petManager.refresh(this.pets.values(), this.training.pastureTier.capacity);
    }

    private saveAnimals(coins = this.coins) {
        this.training.saveGarden({
            discovered: [...this.discovered], pets: [...this.pets.values()],
            nextPetId: this.nextPetId, repeats: this.repeatedCaptures,
        }, coins);
    }

    private setPlaced(pet: OwnedAnimal, placed: boolean) {
        if (pet.placed === placed) return true;
        if (placed && this.pasturePlaced >= this.training.pastureTier.capacity) return false;
        if (!this.world?.place(pet, placed)) return false;
        pet.placed = placed;
        this.pasturePlaced += placed ? 1 : -1;
        return true;
    }

    private place(id: number) {
        const pet = this.pets.get(id);
        if (!pet) return;
        if (!pet.placed && this.pasturePlaced >= this.training.pastureTier.capacity) {
            this.notify('围栏已满，请先收回一只动物');
            return;
        }
        if (!this.setPlaced(pet, !pet.placed)) {
            this.notify('动物暂时无法放入围栏');
            return;
        }
        this.saveAnimals();
        this.refreshPets();
    }

    private sellPet(id: number) {
        const pet = this.pets.get(id);
        if (!pet || !this.setPlaced(pet, false)) return;
        this.pets.delete(id);
        const animal = animals[pet.species];
        this.saveAnimals(this.coins + animalIncome(pet) * 3);
        this.refreshStats();
        this.refreshPets();
        this.notify('已出售 ' + animal.name);
    }

    private equipBest() {
        const capacity = this.training.pastureTier.capacity;
        const ranked = [...this.pets.values()].sort((a, b) => animalIncome(b) - animalIncome(a) || a.id - b.id);
        const best = ranked.slice(0, capacity);
        for (const pet of ranked.slice(capacity)) this.setPlaced(pet, false);
        for (const pet of best) this.setPlaced(pet, true);
        this.saveAnimals();
        this.refreshPets();
    }

    private upgradePasture() {
        if (this.panel || this.trainingActive || this.waitingForFlight || this.captureTime !== null || !this.training.nextPastureTier) return;
        if (!this.training.upgradePasture()) {
            this.notify('金币不足');
            return;
        }
        const pasture = this.training.pastureTier;
        this.pastureVisual.apply(pasture.scale, pasture.crystal);
        this.refreshStats();
        this.refreshPets();
        this.notify('围栏容量已提升至 ' + pasture.capacity);
    }

    private stopTraining() {
        this.trainingActive = false;
        this.player?.stopPullUp();
        this.trainingHUD.hideTraining();
    }

    private upgradeTrainingBar() {
        if (this.panel !== 'TrainingUpgrade' || !this.trainingZones.containsUpgrade(this.player?.node ?? null) ||
            !this.training.upgradeBar()) return;
        this.refreshStats();
        this.notify('单杠已升至 Lv.' + this.training.barLevel);
    }

    private startTraining() {
        const bar = this.training.currentBar;
        if (!bar || !this.player || !this.training.getGripCenter(this.gripCenter) ||
            !this.player.gripBar(this.gripCenter, bar.worldRotation, this.awardTrainingRep)) return;
        this.trainingActive = true;
        this.trainingHUD.showTraining(this.training);
    }

    private updateTraining() {
        const player = this.player;
        if (!player) return;
        if (this.trainingActive) {
            if (!player.isPullingUp || (this.panel && this.panel !== 'Cheats') || this.waitingForFlight ||
                this.captureTime !== null) this.stopTraining();
            return;
        }
        if (!this.trainingZones.containsTraining(player.node, trainingZoneReentryMargin)) this.trainingZoneUsed = false;
        if (!this.trainingZones.containsUpgrade(player.node, trainingZoneReentryMargin)) this.upgradeZoneUsed = false;
        const insideUpgrade = this.trainingZones.containsUpgrade(player.node);
        if (this.panel === 'TrainingUpgrade' && !insideUpgrade) this.setPanel(null);
        if (this.panel || this.waitingForFlight || this.captureTime !== null || !player.canTrain) return;

        if (insideUpgrade && !this.upgradeZoneUsed) {
            this.upgradeZoneUsed = true;
            this.open('TrainingUpgrade');
            return;
        }
        if (this.trainingZoneUsed || !this.trainingZones.containsTraining(player.node)) return;
        this.trainingZoneUsed = true;
        this.startTraining();
    }

    private readonly awardTrainingRep = () => {
        if (!this.trainingActive || !this.player?.isPullingUp) return;
        const previousLevel = this.training.level;
        const gain = this.training.completeRep();
        this.trainingHUD.showRep(gain, this.player.node, this.player.camera, this.training);
        if (this.training.level !== previousLevel) this.refreshStats();
    };

    private isInThrowZone(margin = 0) {
        const player = this.player;
        if (!player) return false;
        const zone = this.throwZone;
        if (!zone) return player.atThrowEdge;
        return zone.enabledInHierarchy && player.overlapsTrigger(zone, margin);
    }

    private openThrowMeter() {
        const player = this.player;
        if (this.panel || this.waitingForFlight || this.captureTime !== null || this.throwZoneUsed ||
            !player?.canTrain || player.isPullingUp || !player.throwFlight?.route ||
            !player.throwFlight.foods[this.equippedBait] || !this.isInThrowZone()) return;
        this.throwZoneUsed = true;
        this.throwTime = 0;
        this.updateThrowMeter();
        this.setPanel('ThrowMeter');
    }

    private get throwMeterPosition() { return 1 - Math.abs(this.throwTime % 1.8 - .9) / .9; }

    private get throwPower() { return Math.round(maxThrowPower * this.throwMeterPosition); }

    private updateThrowMeter() {
        const meter = this.get('ThrowMeter', 'Meter');
        this.get('ThrowMeter', 'Pointer').setPosition(meter.position.x, meter.position.y + throwMeterTravel * (this.throwMeterPosition - .5));
        this.text('ThrowMeter', 'Pointer/Value', '+' + this.throwPower);
        const pulse = 1 + .09 * Math.sin(this.throwTime * Math.PI * 2 / 1.1);
        this.get('ThrowMeter', 'Throw/Text').setScale(pulse, pulse, 1);
    }

    private confirmThrow() {
        if (this.panel !== 'ThrowMeter' || !this.isInThrowZone()) return;
        if (!this.player?.playAction('Throw', this.throwPower / maxThrowPower, this.training.selectedArmPower, this.equippedBait)) return;
        this.waitingForFlight = true;
        this.setPanel(null);
    }

    private refreshThrowPower() {
        const player = this.player;
        const flight = player?.throwFlight;
        const route = flight?.route;
        let landing = '暂无路线';
        const target = flight?.getThrowTarget(1, this.training.selectedArmPower, this.equippedBait);
        if (player && route && target) {
            const zone = this.throwZone;
            const startZ = zone ? Vec3.transformMat4(this.throwZonePoint, zone.center, zone.node.worldMatrix).z
                : player.node.worldPosition.z;
            const endZ = route.worldZ(target.logicalZ);
            const distance = Math.abs(endZ - startZ);
            const area = route.getAreaName(endZ);
            const meters = `${Math.round(distance).toLocaleString('zh-CN')} 米`;
            landing = `${area ?? ''}${target.area + 1} 区 · ${meters}`;
        }
        this.throwPowerPanel.refresh(this.training.selectedArmPower, this.training.armPower, landing);
    }

    private startCapture(distance: number) {
        this.throwDistance = distance;
        const variant = this.pendingAnimal = rollAnimal(distance, this.discovered, this.repeatedCaptures);
        if (!this.world?.startCapture(variant)) {
            this.player?.throwFlight?.hideFood();
            this.showResult();
            return;
        }
        this.captureTime = 0;
        this.progress('CaptureProgress', 0);
        this.get('CaptureProgress').active = true;
    }

    private showResult() {
        this.captureTime = null;
        this.get('CaptureProgress').active = false;
        const variant = this.pendingAnimal;
        if (!variant) return;
        this.pendingAnimal = null;
        const isNew = !this.discovered.has(variant.species);
        this.repeatedCaptures = isNew || this.discovered.size === animals.length ? 0 : this.repeatedCaptures + 1;
        this.discovered.add(variant.species);
        const id = this.nextPetId++;
        this.pets.set(id, { ...variant, id, placed: false });
        this.saveAnimals();
        for (let i = 0; i < pageSize; i++) this.get('CaptureResult', 'Animal' + i).active = i === 0;
        this.setIcon('CaptureResult', 'Animal0', variant.species);
        this.text('CaptureResult', 'Title', (isNew ? '新发现' : '捕获成功') + ' · ' + Math.round(this.throwDistance) + ' 米');
        this.text('CaptureResult', 'PetName', animals[variant.species].name);
        this.text('CaptureResult', 'PetRate', '+' + animalIncome(variant).toLocaleString('zh-CN') + ' 金币 / 秒');
        this.text('CaptureResult', 'PetStatus', animalTraits(variant));
        this.setPanel('CaptureResult');
    }

    private acceptResult() {
        if (this.panel !== 'CaptureResult') return;
        this.world?.endCapture();
        this.notify('已收入背包，可在动物面板放入围栏');
        this.setPanel(null);
    }

    private refreshStats() {
        this.text('GardenHUD', 'Power/Value', this.training.selectedArmPower.toLocaleString('zh-CN'));
        this.text('GardenHUD', 'Coins/Value', this.coins.toLocaleString('zh-CN'));
        if (this.panel === 'BaitShop') this.refreshShop();
        if (this.panel === 'TrainingUpgrade') this.trainingHUD.refreshUpgrade(this.training);
        if (this.panel === 'ThrowPower') this.refreshThrowPower();
    }

    private progress(view: string, value: number) {
        const fill = this.get(view, 'Progress/Fill');
        const transform = fill.getComponent(UITransform)!;
        const fullWidth = this.progressWidths.get(view);
        if (fullWidth === undefined) return;
        const width = fullWidth * Math.max(0, Math.min(1, value));
        transform.setContentSize(width, transform.height);
        fill.setPosition((width - fullWidth) / 2, fill.position.y, fill.position.z);
        fill.active = width > 0;
    }

    private notify(message: string) {
        this.text('GardenNotification', 'Message', message);
        const toast = this.get('GardenNotification');
        Tween.stopAllByTarget(toast);
        Tween.stopAllByTarget(this.toastOpacity);
        const y = this.height / 2 - 235;
        toast.setPosition(0, y);
        this.toastOpacity.opacity = 0;
        toast.active = true;
        toast.setSiblingIndex(this.panelLayer.children.length - 1);
        tween(toast)
            .to(.2, { position: new Vec3(0, y + 32, 0) }, { easing: 'backOut' })
            .delay(1)
            .to(.3, { position: new Vec3(0, y + 55, 0) })
            .start();
        tween(this.toastOpacity)
            .to(.2, { opacity: 255 })
            .delay(1)
            .to(.3, { opacity: 0 })
            .call(() => { toast.active = false; })
            .start();
    }
}

