import { assetManager, BlockInputEvents, Button, Color, director, Graphics, instantiate, Label, Node, Prefab, SceneAsset, Sprite, SpriteFrame, sys, UITransform, Vec3 } from 'cc';
import Banner from '../../../Scripts/Banner';
import { AudioManager, Audios } from '../../../Scripts/Framework/Managers/AudioManager';
import { ProjectEvent, ProjectEventManager } from '../../../Scripts/Framework/Managers/ProjectEventManager';
import { BZCW_PlayerController } from './BZCW_PlayerController';
import { BZCW_TrainingProgress } from './BZCW_TrainingProgress';
import { BZCW_AnimalWorld, CAPTURE_SECONDS } from './BZCW_AnimalWorld';
import { ANIMALS as animals, animalIncome, animalTraits, readAnimalProgress, rollAnimal, type AnimalVariant, type OwnedAnimal } from './BZCW_AnimalData';

import { BZCW_FOOD_SHOP as bait, BZCW_PROGRESSION } from './BZCW_Constant';
import { BZCW_AnimalIndex } from './BZCW_AnimalIndex';
import { BZCW_PetManager } from './BZCW_PetManager';
import { BZCW_FoodShop } from './BZCW_FoodShop';

const panelNames = ['BaitShop', 'CharacterSelect', 'AnimalIndex', 'PetManager', 'ThrowMeter', 'CaptureResult', 'TrainingUpgrade', 'Settings'] as const;
type Panel = (typeof panelNames)[number];
const CHARACTER_SAVE = '93_BZCW.characters.v1';
const HOME_SCENE_UUID = '71e88440-d68c-4f73-8b82-bfa75fb90d57';
const capacity = 3;
const pageSize = 4;
const finalDay = BZCW_PROGRESSION.playerLevelCaps.length;
const maxThrowPower = 20;
const throwMeterTravel = 640;

export class BZCW_GardenUI {
    private readonly nodes = new Map<string, Node>();
    private readonly sceneHUD: Node | null;
    private readonly progressWidths = new Map<string, number>();
    private readonly shade = new Node('GardenModalShade');
    private panel: Panel | null = null;
    private width = 0;
    private height = 0;
    private scale = 1;
    private readonly training: BZCW_TrainingProgress;
    private get coins() { return this.training.coins; }
    private set coins(value: number) { this.training.coins = value; }
    private readonly gripCenter = new Vec3();
    private readonly shop: BZCW_FoodShop;
    private readonly animalIndex: BZCW_AnimalIndex;
    private get equippedBait() { return Math.max(0, bait.findIndex(entry => entry.id === this.training.equippedFood)); }
    private readonly discovered: Set<number>;
    private readonly pets: Map<number, OwnedAnimal>;
    private readonly petManager: BZCW_PetManager;
    private nextPetId: number;
    private repeatedCaptures: number;
    private displayedDay: number;
    private readonly world: BZCW_AnimalWorld | null;
    private genericIcon: SpriteFrame | null = null;
    private trainingTime: number | null = null;
    private trainingDuration = 0;
    private throwTime = 0;
    private captureTime: number | null = null;
    private waitingForFlight = false;
    private toastTime = 0;
    private pendingAnimal: AnimalVariant | null = null;
    private throwDistance = 0;
    private elapsedIncome = 0;
    private alternateUnlocked = false;
    private destroyed = false;
    private readonly graphics: Graphics;
    private readonly panelLayer = new Node('GardenPanels');

    constructor(private readonly hud: Node, prefabs: Prefab[], private readonly player: BZCW_PlayerController | null,
        trainingBar: Node | null, trainingRadius: number, animalPrefabs: Prefab[],
        private readonly animalIcons: (SpriteFrame | null)[], private readonly foodIcons: SpriteFrame[] = []) {
        this.training = new BZCW_TrainingProgress(trainingBar, trainingRadius);
        this.displayedDay = this.training.day;
        const saved = readAnimalProgress(this.training.savedGarden, capacity);
        this.discovered = saved.discovered;
        this.pets = saved.pets;
        this.nextPetId = saved.nextPetId;
        this.repeatedCaptures = saved.repeats;
        this.sceneHUD = hud.getChildByName('GardenHUD');
        if (this.sceneHUD) this.nodes.set('GardenHUD', this.sceneHUD);
        this.shade.layer = hud.layer;
        this.shade.addComponent(UITransform);
        this.shade.addComponent(BlockInputEvents);
        this.graphics = this.shade.addComponent(Graphics);
        hud.addChild(this.shade);
        this.panelLayer.layer = hud.layer;
        this.panelLayer.addComponent(UITransform);
        hud.addChild(this.panelLayer);
        for (const prefab of prefabs) {
            if (this.nodes.has(prefab.name)) continue;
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
        this.shop = new BZCW_FoodShop(this.get('BaitShop'), player?.throwFlight?.foods ?? [],
            this.get('GardenHUD', 'Coins'), index => this.buy(index));
        const pastureParent = player?.node.scene?.getChildByName('Lobby_Facilities') ?? player?.node.scene;
        this.world = pastureParent && player
            ? new BZCW_AnimalWorld(pastureParent, animalPrefabs, player.throwFlight, () => player.visualHeight) : null;
        this.restoreCharacter();
        this.unlockFinalDayCharacter();
        for (const pet of this.pets.values()) {
            if (pet.placed) this.world?.place(pet, true);
        }
        this.genericIcon = this.get('CaptureResult', 'TitleIcon').getComponent(Sprite)?.spriteFrame ?? null;
        this.animalIndex = new BZCW_AnimalIndex(this.get('AnimalIndex'), animalIcons, animalPrefabs, this.genericIcon);
        this.petManager = new BZCW_PetManager(this.get('PetManager'), capacity,
            species => this.animalIndex.getIcon(species), id => this.place(id), id => this.sellPet(id), () => this.equipBest());
        this.buildExtraControls();
        this.bind();
        this.setPanel(null);
        this.refreshEquippedFood();
        this.refreshStats();
        this.refreshTraining();
        if (player) player.gardenAction = this.handleAction;
    }

    destroy() {
        this.destroyed = true;
        if (this.player?.gardenAction === this.handleAction) this.player.gardenAction = null;
        this.world?.destroy();
        this.shop.destroy();
        this.animalIndex.destroy();
        if (this.sceneHUD) {
            for (const control of this.sceneHUD.children ?? []) control.targetOff(this);
        } else {
            this.nodes.get('GardenHUD')?.destroy();
        }
        this.shade.destroy();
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
            if (node !== this.sceneHUD) node.setScale(this.scale, this.scale, 1);
        }
        const throwScale = Math.min(this.scale, height / 1000);
        this.get('ThrowMeter').setScale(throwScale, throwScale, 1);
        this.get('ThrowMeter', 'Throw').getComponent(UITransform)!.setContentSize(width / throwScale, height / throwScale);
        this.shop.layout(width, height);
        this.animalIndex.layout(width, height);
        this.petManager.layout(width, height);
        this.get('Training').setPosition(0, -height / 2 + 170);
        this.get('CaptureProgress').setPosition(0, -height / 2 + 175);
        this.get('CaptureResult').setPosition(-width / 4, 0);
        this.get('GardenNotification').setPosition(0, height / 2 - 235);
        this.shade.getComponent(UITransform)!.setContentSize(width, height);
        this.drawShade();
    }

    private drawShade() {
        const { width, height } = this.shade.getComponent(UITransform)!.contentSize;
        this.graphics.clear();
        if (this.panel === 'ThrowMeter') return;
        this.graphics.fillColor = new Color(26, 27, 18, this.panel === 'CaptureResult' ? 55 : 158);
        this.graphics.rect(-width / 2, -height / 2, width, height);
        this.graphics.fill();
    }

    update(dt: number) {
        this.world?.update(dt);
        this.shop.update(dt);
        if (this.toastTime > 0) {
            this.toastTime -= dt;
            if (this.toastTime <= 0) this.get('GardenNotification').active = false;
        }
        this.elapsedIncome += dt;
        if (this.elapsedIncome >= 1) {
            const seconds = Math.floor(this.elapsedIncome);
            this.elapsedIncome -= seconds;
            this.training.advanceDay();
            const nextDay = this.training.day !== this.displayedDay;
            this.displayedDay = this.training.day;
            let income = 0;
            for (const pet of this.pets.values()) {
                if (pet.placed) income += animalIncome(pet) * seconds;
            }
            if (income > 0) this.coins += income;
            if (nextDay) {
                this.unlockFinalDayCharacter();
                if (this.panel === 'CharacterSelect') this.refreshCharacters();
                this.refreshTraining();
            }
            if (income > 0 || nextDay) this.refreshStats();
        }
        this.updateTraining(dt);
        const atThrowEdge = this.player?.atThrowEdge === true;
        this.get('GardenHUD', 'OpenThrow').active = atThrowEdge && !this.waitingForFlight && this.captureTime === null;
        if (this.panel === 'ThrowMeter' && !atThrowEdge) this.setPanel(null);
        if (this.panel === 'ThrowMeter') {
            this.throwTime += dt;
            this.updateThrowMeter();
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

    private readonly handleAction = (action: string) => {
        if (this.panel || this.waitingForFlight || this.captureTime !== null) return;
        if (action === 'Throw') {
            if (!this.player?.atThrowEdge) return;
            this.stopTraining();
            this.throwTime = 0;
            this.updateThrowMeter();
            this.setPanel('ThrowMeter');
        } else if (action === 'PullUp') this.toggleTraining();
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
        this.click('GardenHUD', 'OpenThrow', () => this.handleAction('Throw'));
        for (const name of panelNames) this.click(name, 'Close', () => {
            if (name === 'CaptureResult') this.acceptResult();
            else this.setPanel(null);
        });
        this.click('Training', 'Stop', () => this.toggleTraining());
        this.click('Training', 'Upgrade', () => {
            if (this.nearTrainingBar) this.open('TrainingUpgrade');
        });
        this.click('TrainingUpgrade', 'Upgrade', () => {
            if (!this.nearTrainingBar || !this.training.upgradeBar()) return;
            this.refreshStats();
            this.notify('单杠已升至 Lv.' + this.training.barLevel);
        });
        this.click('ThrowMeter', 'Throw', () => this.throwBait());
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

    private buildExtraControls() {
        const training = this.get('Training'), stop = this.get('Training', 'Stop');
        this.button(training, stop, 'Upgrade', '升级', 163, 28, 94);
        const result = this.get('CaptureResult');
        const upgrade = new Node('TrainingUpgrade');
        upgrade.layer = this.hud.layer;
        upgrade.addComponent(UITransform).setContentSize(542, 337);
        this.panelLayer.addChild(upgrade);
        this.nodes.set(upgrade.name, upgrade);
        for (const name of ['PanelBackground', 'Title', 'Close']) upgrade.addChild(instantiate(result.getChildByName(name)!));
        this.text('TrainingUpgrade', 'Title', '单杠升级');
        const detail = new Node('Details');
        detail.layer = this.hud.layer;
        upgrade.addChild(detail);
        detail.addComponent(UITransform).setContentSize(460, 152);
        detail.setPosition(0, 5);
        const label = detail.addComponent(Label);
        label.fontSize = 25; label.lineHeight = 34;
        label.color = new Color(70, 52, 33, 255);
        this.button(upgrade, this.get('CaptureResult', 'Accept'), 'Upgrade', '升级单杠', 0, -111, 230);
        const pageButton = this.get('CaptureResult', 'Accept');
        const settings = new Node('Settings');
        settings.layer = this.hud.layer;
        settings.addComponent(UITransform).setContentSize(542, 337);
        this.panelLayer.addChild(settings);
        this.nodes.set(settings.name, settings);
        for (const name of ['PanelBackground', 'Title', 'Close']) settings.addChild(instantiate(result.getChildByName(name)!));
        this.text('Settings', 'Title', '设置');
        this.button(settings, pageButton, 'Music', '', 0, 48, 300);
        this.button(settings, pageButton, 'Sound', '', 0, -18, 300);
        this.button(settings, stop, 'Home', '返回主页', 0, -108, 230);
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
        if (panel === 'TrainingUpgrade') this.refreshTraining();
        if (panel === 'Settings') this.refreshSettings();
        this.setPanel(panel);
    }

    private setPanel(panel: Panel | null) {
        this.panel = panel;
        this.shade.active = panel !== null;
        if (panel) this.drawShade();
        this.get('GardenHUD').active = panel === null;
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

    private unlockFinalDayCharacter() {
        if (this.alternateUnlocked || this.training.day < finalDay) return;
        this.alternateUnlocked = true;
        this.saveCharacter();
    }

    private refreshShop() {
        this.shop.refresh(this.coins, this.equippedBait, index => {
            const food = bait[index];
            return this.training.ownsFood(food.id, food.price);
        }, this.training.day);
    }

    private buy(index: number) {
        const entry = bait[index];
        if (!entry) return;
        if (!this.training.equipFood(entry.id, entry.price)) {
            this.notify(this.training.day < entry.unlockDay ? '第 ' + entry.unlockDay + ' 天解锁' : '金币不足');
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
        this.petManager.refresh(this.pets.values());
    }

    private saveAnimals(coins = this.coins) {
        this.training.saveGarden({
            discovered: [...this.discovered], pets: [...this.pets.values()],
            nextPetId: this.nextPetId, repeats: this.repeatedCaptures,
        }, coins);
    }

    private setPlaced(pet: OwnedAnimal, placed: boolean) {
        if (pet.placed === placed) return true;
        if (!this.world?.place(pet, placed)) return false;
        pet.placed = placed;
        return true;
    }

    private place(id: number) {
        const pet = this.pets.get(id);
        if (!pet) return;
        if (!pet.placed && [...this.pets.values()].filter(entry => entry.placed).length >= capacity) {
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
        const ranked = [...this.pets.values()].sort((a, b) => animalIncome(b) - animalIncome(a) || a.id - b.id);
        const best = ranked.slice(0, capacity);
        for (const pet of ranked.slice(capacity)) this.setPlaced(pet, false);
        for (const pet of best) this.setPlaced(pet, true);
        this.saveAnimals();
        this.refreshPets();
    }

    private stopTraining() {
        if (this.trainingTime === null) return;
        this.trainingTime = null;
        this.player?.stopPullUp();
        this.refreshTraining();
    }

    private get nearTrainingBar() { return this.training.contains(this.player?.node ?? null); }

    private toggleTraining() {
        if (this.trainingTime !== null) {
            this.stopTraining();
        } else if (!this.nearTrainingBar) {
            this.notify('靠近单杠后可以锻炼');
        } else if (!this.training.canTrain) {
            const day = this.training.nextPlayerLevelDay;
            this.notify(day === null ? '玩家已满级' : '第 ' + day + ' 天可继续升级');
        } else if (!this.startTrainingRep()) {
            this.notify('站稳后开始锻炼');
        } else {
            this.refreshTraining();
        }
    }

    private startTrainingRep(): boolean {
        const duration = this.player?.pullUpDuration ?? 0;
        const bar = this.training.currentBar;
        if (!this.training.canTrain || !bar || !this.player?.canTrain || !Number.isFinite(duration) || duration <= 0) return false;
        if (!this.training.getGripCenter(this.gripCenter) || !this.player.gripBar(this.gripCenter, bar.worldRotation)) return false;
        this.trainingDuration = duration;
        this.trainingTime = 0;
        return true;
    }

    private updateTraining(dt: number) {
        if (this.panel === 'TrainingUpgrade' && !this.nearTrainingBar) this.setPanel(null);
        const available = this.nearTrainingBar && !this.panel && !this.waitingForFlight && this.captureTime === null;
        this.get('Training').active = available;
        if (this.trainingTime === null) return;
        if (!available || !this.player?.canTrain) {
            this.stopTraining();
            return;
        }
        this.trainingTime += Math.min(dt, 0.05);
        if (this.trainingTime < this.trainingDuration) return;
        if (this.training.completeRep()) {
            this.refreshStats();
            this.notify('玩家已升至 Lv.' + this.training.level);
        }
        if (!this.startTrainingRep()) this.stopTraining();
        this.refreshTraining();
    }

    private refreshTraining() {
        const training = this.training;
        const playerMaxed = training.level >= training.maxLevel;
        const nextLevelDay = training.nextPlayerLevelDay;
        this.text('Training', 'Title', '玩家 Lv.' + training.level);
        this.text('Training', 'Level', '+' + training.experiencePerRep + ' 经验 / 次');
        this.text('Training', 'Progress/Experience', playerMaxed ? '已满级' : !training.canTrain ? '第 ' + nextLevelDay + ' 天开放下一等级' :
            '经验 ' + training.experience + '/' + training.requiredExperience);
        this.text('Training', 'Stop/Text', this.trainingTime === null ? '锻炼' : '停止');
        this.progress('Training', playerMaxed ? 1 : training.experience / training.requiredExperience);
        const maxed = training.barLevel >= training.maxBarLevel;
        const nextBarDay = training.nextBarLevelDay;
        const barLocked = nextBarDay !== null && nextBarDay > training.day;
        const cost = training.barUpgradeCost.toLocaleString('zh-CN');
        this.text('TrainingUpgrade', 'Details', '第 ' + training.day + ' / ' + finalDay + ' 天 · 单杠 Lv.' + training.barLevel + '\n每次锻炼 +' + training.experiencePerRep + ' 经验\n' +
            (maxed ? '已达最高等级' : barLocked ? '第 ' + nextBarDay + ' 天开放下一等级' :
                '升级费用 ' + cost + ' 金币\n当前金币 ' + this.coins.toLocaleString('zh-CN')));
        this.text('TrainingUpgrade', 'Upgrade/Text', maxed ? '已满级' : barLocked ? '未到解锁日' : training.canUpgradeBar ? '升级单杠' : '金币不足');
        this.get('TrainingUpgrade', 'Upgrade').getComponent(Button)!.interactable = training.canUpgradeBar;
    }

    private get throwMeterPosition() { return 1 - Math.abs(this.throwTime % 1.8 - 0.9) / 0.9; }

    private get throwPower() { return Math.round(maxThrowPower * this.throwMeterPosition); }

    private updateThrowMeter() {
        const meter = this.get('ThrowMeter', 'Meter');
        const pointer = this.get('ThrowMeter', 'Pointer');
        pointer.setPosition(meter.position.x, meter.position.y + throwMeterTravel * (this.throwMeterPosition - 0.5));
        this.text('ThrowMeter', 'Pointer/Value', '+' + this.throwPower);
    }

    private throwBait() {
        const player = this.player;
        if (this.panel !== 'ThrowMeter' || !player?.atThrowEdge || !player.throwFlight) return;
        const force = this.throwPower / maxThrowPower;
        const index = this.equippedBait;
        const food = bait[index];
        const rangeMultiplier = this.training.throwMultiplier * (1 + food.bonus);
        if (!player.playAction('Throw', force, rangeMultiplier, index)) {
            this.notify('落地后再投掷');
            return;
        }
        this.setPanel(null);
        this.waitingForFlight = true;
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
        this.text('GardenHUD', 'Power/Value', this.training.armPower.toLocaleString('zh-CN'));
        this.text('GardenHUD', 'Coins/Value', this.coins.toLocaleString('zh-CN'));
        if (this.panel === 'BaitShop') this.refreshShop();
        if (this.panel === 'TrainingUpgrade') this.refreshTraining();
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
        toast.active = true;
        toast.setSiblingIndex(this.panelLayer.children.length - 1);
        this.toastTime = 2.5;
    }
}

