export const ANIMALS = [
    { name: '花斑虎', rate: 85, size: 2.7 }, { name: '棕熊', rate: 120, size: 2.25 },
    { name: '角背龙', rate: 42, size: 3.4 }, { name: '溪鲨', rate: 25, size: 1.55 },
    { name: '乌龟', rate: 32, size: .45 }, { name: '天鹅', rate: 46, size: 1.3 },
    { name: '小鸡', rate: 22, size: .27 }, { name: '骆驼', rate: 70, size: 2.9 },
    { name: '辣椒人', rate: 96, size: .85 }, { name: '雪人', rate: 105, size: 1.8 },
    { name: '猩猩', rate: 135, size: 1.45 }, { name: '大象', rate: 150, size: 5.2 },
    { name: '地狱犬', rate: 180, size: 1.75 }, { name: '剑鱼', rate: 65, size: 2.05 },
    { name: '海马', rate: 45, size: .23 },
] as const;

export const BZCW_ANIMAL_SIZES = [
    { label: '正常', scale: 1, multiplier: 1, near: .935, far: .56 },
    { label: '大型', scale: 1.32, multiplier: 2.25, near: .06, far: .31 },
    { label: '巨大', scale: 1.68, multiplier: 4.5, near: .005, far: .13 },
] as const;

export const BZCW_ANIMAL_QUALITIES = [
    { label: '正常', multiplier: 1, near: .94, far: .52 },
    { label: '黄金', multiplier: 1.7, near: .053, far: .28 },
    { label: '琉璃', multiplier: 2.8, near: .0063, far: .15 },
    { label: '炫彩', multiplier: 4.2, near: .0007, far: .05 },
] as const;

export type AnimalVariant = { species: number; size: number; quality: number };
export type OwnedAnimal = AnimalVariant & { id: number; placed: boolean };

const DISCOVERY_INTERVAL = 5;
const DISTANCE_BIAS_METERS = 350;
const NEAR_SPECIES_FALLOFF = .72;
const FAR_SPECIES_FALLOFF = .9;
const speciesByValue = ANIMALS.map((animal, id) => ({ rate: animal.rate, id })).sort((a, b) => a.rate - b.rate);
const nearTotal = speciesByValue.reduce((sum, _, rank) => sum + NEAR_SPECIES_FALLOFF ** rank, 0);
const farTotal = speciesByValue.reduce((sum, _, rank) => sum + FAR_SPECIES_FALLOFF ** rank, 0);
const speciesOdds = speciesByValue.map(({ id }, rank) => ({
    id,
    near: NEAR_SPECIES_FALLOFF ** rank / nearTotal,
    far: FAR_SPECIES_FALLOFF ** (ANIMALS.length - 1 - rank) / farTotal,
}));

export function animalIncome(animal: AnimalVariant) {
    return Math.round(ANIMALS[animal.species].rate * BZCW_ANIMAL_SIZES[animal.size].multiplier *
        BZCW_ANIMAL_QUALITIES[animal.quality].multiplier);
}

export function animalTraits(animal: AnimalVariant) {
    return '体型 ' + BZCW_ANIMAL_SIZES[animal.size].label + ' · 品质 ' + BZCW_ANIMAL_QUALITIES[animal.quality].label;
}

export function readAnimalProgress(saved: unknown, capacity: number) {
    const data = record(saved);
    const discovered = new Set<number>();
    const pets = new Map<number, OwnedAnimal>();
    let placedCount = 0;
    let nextPetId = 1;
    if (Array.isArray(data.discovered)) {
        for (const species of data.discovered) {
            if (isIntegerInRange(species, 0, ANIMALS.length - 1)) discovered.add(species);
        }
    }
    if (Array.isArray(data.pets)) {
        for (const value of data.pets) {
            const { id, species, size, quality, placed } = record(value);
            if (!isIntegerInRange(id, 1, Number.MAX_SAFE_INTEGER - 1) || pets.has(id) ||
                !isIntegerInRange(species, 0, ANIMALS.length - 1)) continue;
            const inPasture = placed === true && placedCount < capacity;
            if (inPasture) placedCount++;
            pets.set(id, {
                id, species, placed: inPasture,
                size: isIntegerInRange(size, 0, BZCW_ANIMAL_SIZES.length - 1) ? size : 0,
                quality: isIntegerInRange(quality, 0, BZCW_ANIMAL_QUALITIES.length - 1) ? quality : 0,
            });
            discovered.add(species);
            nextPetId = Math.max(nextPetId, id + 1);
        }
    }
    if (isIntegerInRange(data.nextPetId, nextPetId, Number.MAX_SAFE_INTEGER)) nextPetId = data.nextPetId;
    const repeats = isIntegerInRange(data.repeats, 0, DISCOVERY_INTERVAL - 1) ? data.repeats : 0;
    return { discovered, pets, nextPetId, repeats };
}

function record(value: unknown): Record<string, unknown> {
    return value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
}

function isIntegerInRange(value: unknown, min: number, max: number): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
}

export function rollAnimal(distance: number, discovered: ReadonlySet<number>, repeats: number,
    random = Math.random): AnimalVariant {
    const meters = Number.isFinite(distance) ? Math.max(0, distance) : 0;
    const bias = meters / Math.hypot(meters, DISTANCE_BIAS_METERS);
    const blend = bias * bias;
    const eligible = repeats >= DISCOVERY_INTERVAL - 1 && discovered.size < ANIMALS.length
        ? speciesOdds.filter(entry => !discovered.has(entry.id)) : speciesOdds;
    return {
        species: eligible[weightedIndex(eligible, blend, random)].id,
        size: weightedIndex(BZCW_ANIMAL_SIZES, blend, random),
        quality: weightedIndex(BZCW_ANIMAL_QUALITIES, blend, random),
    };
}

function weightedIndex(odds: readonly { near: number; far: number }[], blend: number, random: () => number) {
    const weights = odds.map(entry => entry.near * (1 - blend) + entry.far * blend);
    let draw = random() * weights.reduce((total, weight) => total + weight, 0);
    for (let index = 0; index < weights.length; index++) {
        draw -= weights[index];
        if (draw < 0) return index;
    }
    return weights.length - 1;
}
