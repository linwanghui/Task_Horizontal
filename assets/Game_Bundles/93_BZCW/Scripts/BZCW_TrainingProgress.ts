import { Node, sys, Vec3 } from 'cc';
import { BZCW_FOOD_SHOP, BZCW_PROGRESSION } from './BZCW_Constant';

const SAVE_KEY = '93_BZCW.training.v1';
const STARTING_REPS_PER_LEVEL = 4;
const EXTRA_REPS_PER_TIER = 2;
const PLAYER_LEVELS_PER_TIER = 30;
const STARTING_COINS = 150;
const PASTURE_TIERS = [
    { capacity: 3, scale: 1, crystal: false, cost: 0 },
    { capacity: 5, scale: 1.12, crystal: true, cost: 300 },
    { capacity: 8, scale: 1.26, crystal: true, cost: 1200 },
] as const;
const { barUpgradeCosts, baseArmPower, armPowerPerLevel } = BZCW_PROGRESSION;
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
    private pastureLevel = 1;
    private balance = STARTING_COINS;
    private gardenState: unknown = null;
    private throwPower: number | null = null;
    private readonly purchasedFoods = new Set<string>();
    equippedFood: string | null = null;
    private readonly variants: Node[];

    constructor(bar: Node | null) {
        this.variants = (bar?.children ?? []).filter(node => /^dangang\d+$/.test(node.name));
        this.variants.sort((a, b) => Number(a.name.slice(7)) - Number(b.name.slice(7)));
        try {
            const saved = JSON.parse(sys.localStorage.getItem(SAVE_KEY) ?? 'null');
            if (Number.isSafeInteger(saved?.level) && saved.level >= 1) {
                this.level = saved.level;
                // The original save used one level for both the player and the bar.
                const savedBarLevel = saved.barLevel ?? saved.level;
                if (Number.isSafeInteger(savedBarLevel) && savedBarLevel >= 1) {
                    this.barLevel = Math.min(this.maxBarLevel, savedBarLevel);
                }
                if (Number.isSafeInteger(saved.experience) && saved.experience >= 0) {
                    this.experience = saved.experience;
                }
            }
            if (Number.isSafeInteger(saved?.coins) && saved.coins >= 0) {
                this.balance = saved.coins;
            }
            if (Number.isSafeInteger(saved?.pastureLevel) && saved.pastureLevel >= 1) {
                this.pastureLevel = Math.min(PASTURE_TIERS.length, saved.pastureLevel);
            }
            if (Number.isSafeInteger(saved?.throwPower) && saved.throwPower > 0) {
                this.throwPower = saved.throwPower;
            }
            if (Array.isArray(saved?.purchasedFoods)) {
                for (const food of BZCW_FOOD_SHOP) {
                    if (saved.purchasedFoods.includes(food.id)) this.purchasedFoods.add(food.id);
                }
            }
            const equipped = BZCW_FOOD_SHOP.find(food => food.id === saved?.equippedFood);
            if (equipped && this.ownsFood(equipped.id, equipped.price)) this.equippedFood = equipped.id;
            this.gardenState = saved?.garden ?? null;
        } catch {
            // Training is still available if local storage is unavailable.
        }
        this.applyExperience();
        if (this.throwPower !== null && this.throwPower >= this.armPower) this.throwPower = null;
        this.save();
        this.updateBar();
    }

    get armPower() { return baseArmPower + (this.level - 1) * armPowerPerLevel; }
    get selectedArmPower() { return Math.min(this.throwPower ?? this.armPower, this.armPower); }
    private get experienceTier() {
        return Math.min(Math.floor((this.level - 1) / PLAYER_LEVELS_PER_TIER), barUpgradeCosts.length);
    }
    get requiredExperience() {
        const tier = this.experienceTier;
        return (STARTING_REPS_PER_LEVEL + EXTRA_REPS_PER_TIER * tier) * 2 ** tier + this.level - 1;
    }
    get experiencePerRep() { return 2 ** (this.barLevel - 1); }
    get nextExperiencePerRep() {
        return this.barLevel < this.maxBarLevel ? this.experiencePerRep * 2 : null;
    }
    get maxBarLevel() { return Math.max(1, Math.min(this.variants.length, barUpgradeCosts.length + 1)); }
    get barUpgradeCost() { return barUpgradeCosts[this.barLevel - 1] ?? 0; }
    get canUpgradeBar() {
        return this.barLevel < this.maxBarLevel && this.balance >= this.barUpgradeCost;
    }
    get currentBar() { return this.variants[this.barLevel - 1] ?? null; }
    get coins() { return this.balance; }
    set coins(value: number) {
        this.balance = Math.min(Number.MAX_SAFE_INTEGER, value);
        this.save();
    }
    get savedGarden() { return this.gardenState; }
    get pastureTier() { return PASTURE_TIERS[this.pastureLevel - 1]; }
    get nextPastureTier() { return PASTURE_TIERS[this.pastureLevel] ?? null; }
    get canUpgradePasture() {
        const next = this.nextPastureTier;
        return next !== null && this.balance >= next.cost;
    }

    upgradePasture(): boolean {
        const next = this.nextPastureTier;
        if (!next || this.balance < next.cost) return false;
        this.balance -= next.cost;
        this.pastureLevel++;
        this.save();
        return true;
    }

    setThrowPower(value: number) {
        if (!Number.isFinite(value)) return;
        const power = Math.max(1, Math.min(this.armPower, Math.round(value)));
        // Selecting maximum lets the setting follow future arm power increases.
        const preference = power === this.armPower ? null : power;
        if (preference === this.throwPower) return;
        this.throwPower = preference;
        this.save();
    }

    saveGarden(state: unknown, coins = this.balance) {
        this.gardenState = state;
        this.coins = coins;
    }

    ownsFood(id: string, price: number): boolean {
        return price === 0 || this.purchasedFoods.has(id);
    }

    equipFood(id: string, price: number): boolean {
        const food = BZCW_FOOD_SHOP.find(entry => entry.id === id);
        if (!food || price !== food.price) return false;
        if (!this.ownsFood(id, price)) {
            if (this.balance < price) return false;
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

    completeRep(): number {
        const award = this.experiencePerRep;
        this.experience += award;
        this.applyExperience();
        this.save();
        return award;
    }

    private applyExperience() {
        // Settle all affordable levels in each tier at once, including XP carried by older saves.
        while (this.experience >= this.requiredExperience) {
            const required = this.requiredExperience;
            const tier = this.experienceTier;
            const levelsLeft = tier === barUpgradeCosts.length ? Infinity
                : (tier + 1) * PLAYER_LEVELS_PER_TIER - this.level + 1;
            // Within a tier, successive levels cost required, required + 1, and so on.
            const cost = (count: number) => count * (required + (count - 1) / 2);
            let levels = 1;
            let upper = Math.min(levelsLeft, Math.floor(this.experience / required));
            while (levels < upper) {
                const middle = levels + Math.ceil((upper - levels) / 2);
                if (cost(middle) <= this.experience) levels = middle;
                else upper = middle - 1;
            }
            this.experience -= cost(levels);
            this.level += levels;
        }
    }

    upgradeBar(): boolean {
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
                purchasedFoods: [...this.purchasedFoods], equippedFood: this.equippedFood, throwPower: this.throwPower,
                pastureLevel: this.pastureLevel,
                garden: this.gardenState,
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
