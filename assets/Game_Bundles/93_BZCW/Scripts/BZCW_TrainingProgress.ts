import { Node, sys, Vec3 } from 'cc';
import { BZCW_FOOD_SHOP, BZCW_PROGRESSION } from './BZCW_Constant';

const SAVE_KEY = '93_BZCW.training.v1';
const BASE_ARM_POWER = 278;
const ARM_POWER_PER_LEVEL = 20;
const EXPERIENCE_PER_REP = 20;
const STARTING_COINS = 150;
const { dayMilliseconds, playerLevelCaps, barLevelCaps, barUpgradeCosts } = BZCW_PROGRESSION;
// Centers of the horizontal rails, in each imported mesh's local units.
const railCenters = [
    [152.5, 9], [159.5, 7], [157.5, .5], [157.5, 3.5],
    [157.5, -2], [157.5, -5], [157.5, 1], [157.5, 14.5],
    [157.5, 1.5], [157.5, 1.5], [157.5, -.5], [157.5, 7.5],
];

export class BZCW_TrainingProgress {
    level = 1;
    experience = 0;
    barLevel = 1;
    private balance = STARTING_COINS;
    private startedAt = Date.now();
    private unlockedDay = 1;
    private gardenState: unknown = null;
    private readonly purchasedFoods = new Set<string>();
    equippedFood: string | null = null;
    private readonly variants: Node[];

    constructor(private readonly bar: Node | null, private readonly radius: number) {
        this.variants = (bar?.children ?? []).filter(node => /^dangang\d+$/.test(node.name));
        this.variants.sort((a, b) => Number(a.name.slice(7)) - Number(b.name.slice(7)));
        try {
            const saved = JSON.parse(sys.localStorage.getItem(SAVE_KEY) ?? 'null');
            if (Number.isSafeInteger(saved?.level) && saved.level >= 1) {
                this.level = Math.min(this.maxLevel, saved.level);
                // The original save used one level for both the player and the bar.
                const savedBarLevel = saved.barLevel ?? saved.level;
                if (Number.isSafeInteger(savedBarLevel) && savedBarLevel >= 1) {
                    this.barLevel = Math.min(this.maxBarLevel, savedBarLevel);
                }
                if (this.level < this.maxLevel && Number.isSafeInteger(saved.experience) && saved.experience >= 0) {
                    this.experience = Math.min(this.requiredExperience - 1, saved.experience);
                }
            }
            if (Number.isSafeInteger(saved?.coins) && saved.coins >= 0) {
                this.balance = saved.coins;
            }
            if (Array.isArray(saved?.purchasedFoods)) {
                for (const food of BZCW_FOOD_SHOP) {
                    if (saved.purchasedFoods.includes(food.id)) this.purchasedFoods.add(food.id);
                }
            }
            const equipped = BZCW_FOOD_SHOP.find(food => food.id === saved?.equippedFood);
            if (equipped && this.ownsFood(equipped.id, equipped.price)) this.equippedFood = equipped.id;
            if (Number.isSafeInteger(saved?.startedAt) && saved.startedAt >= 0) this.startedAt = saved.startedAt;
            if (Number.isSafeInteger(saved?.day) && saved.day > 0) this.unlockedDay = Math.min(playerLevelCaps.length, saved.day);
            this.gardenState = saved?.garden ?? null;
        } catch {
            // Training is still available if local storage is unavailable.
        }
        if (!this.advanceDay()) this.save();
        this.updateBar();
    }

    get armPower() { return BASE_ARM_POWER + (this.level - 1) * ARM_POWER_PER_LEVEL; }
    get throwMultiplier() { return this.armPower / BASE_ARM_POWER; }
    get requiredExperience() { return 60 + (this.level - 1) * 20; }
    get experiencePerRep() { return EXPERIENCE_PER_REP + (this.barLevel - 1) * 5; }
    get day() { return this.unlockedDay; }
    get maxLevel() { return playerLevelCaps[playerLevelCaps.length - 1]; }
    get maxBarLevel() { return Math.max(1, Math.min(this.variants.length, barUpgradeCosts.length + 1)); }
    get nextPlayerLevelDay() { return this.level < this.maxLevel ? playerLevelCaps.findIndex(cap => cap > this.level) + 1 : null; }
    get nextBarLevelDay() { return this.barLevel < this.maxBarLevel ? barLevelCaps.findIndex(cap => cap > this.barLevel) + 1 : null; }
    get canTrain() { return this.level < playerLevelCaps[this.day - 1]; }
    get barUpgradeCost() { return barUpgradeCosts[this.barLevel - 1] ?? 0; }
    get canUpgradeBar() {
        const day = this.nextBarLevelDay;
        return day !== null && this.day >= day && this.balance >= this.barUpgradeCost;
    }
    get currentBar() { return this.variants[this.barLevel - 1] ?? null; }
    get coins() { return this.balance; }
    set coins(value: number) {
        this.balance = Math.min(Number.MAX_SAFE_INTEGER, value);
        this.save();
    }
    get savedGarden() { return this.gardenState; }

    saveGarden(state: unknown, coins = this.balance) {
        this.gardenState = state;
        this.coins = coins;
    }

    advanceDay(): boolean {
        const elapsedDay = Math.min(playerLevelCaps.length, 1 + Math.floor((Date.now() - this.startedAt) / dayMilliseconds));
        if (elapsedDay <= this.unlockedDay) return false;
        this.unlockedDay = elapsedDay;
        this.save();
        return true;
    }

    ownsFood(id: string, price: number): boolean {
        return price === 0 || this.purchasedFoods.has(id);
    }

    equipFood(id: string, price: number): boolean {
        this.advanceDay();
        const food = BZCW_FOOD_SHOP.find(entry => entry.id === id);
        if (!food || price !== food.price) return false;
        if (!this.ownsFood(id, price)) {
            if (this.day < food.unlockDay || this.balance < price) return false;
            this.balance -= price;
            this.purchasedFoods.add(id);
        }
        this.equippedFood = id;
        this.save();
        return true;
    }

    getGripCenter(out: Vec3): boolean {
        const bar = this.currentBar;
        if (!bar) return false;
        const rail = railCenters[Number(bar.name.slice(7)) - 1];
        if (!rail) return false;
        Vec3.transformMat4(out, out.set(0, rail[0], rail[1]), bar.worldMatrix);
        return true;
    }

    contains(player: Node | null): boolean {
        if (!this.bar?.activeInHierarchy || !player) return false;
        const a = this.bar.worldPosition;
        const p = player.worldPosition;
        return (a.x - p.x) ** 2 + (a.z - p.z) ** 2 <= this.radius ** 2 && Math.abs(a.y - p.y) <= 1.25;
    }

    completeRep(): boolean {
        this.advanceDay();
        if (!this.canTrain) return false;
        const previousLevel = this.level;
        this.experience += this.experiencePerRep;
        while (this.canTrain && this.experience >= this.requiredExperience) {
            this.experience -= this.requiredExperience;
            this.level++;
        }
        if (!this.canTrain) this.experience = 0;
        this.save();
        return this.level > previousLevel;
    }

    upgradeBar(): boolean {
        this.advanceDay();
        if (!this.canUpgradeBar) return false;
        this.balance -= this.barUpgradeCost;
        this.barLevel++;
        this.updateBar();
        this.save();
        return true;
    }

    private save() {
        try {
            sys.localStorage.setItem(SAVE_KEY, JSON.stringify({
                level: this.level, experience: this.experience, barLevel: this.barLevel, coins: this.balance,
                purchasedFoods: [...this.purchasedFoods], equippedFood: this.equippedFood,
                startedAt: this.startedAt, day: this.day, garden: this.gardenState,
            }));
        } catch {
            // The current session retains its progress even if saving fails.
        }
    }

    private updateBar() {
        const visible = this.currentBar;
        for (const variant of this.variants) variant.active = variant === visible;
    }
}
