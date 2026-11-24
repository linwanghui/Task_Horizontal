export const BZCW_BASE_CAPTURE_ORDER: readonly number[] = [3, 2, 0, 1];

export const BZCW_PROGRESSION = {
    baseArmPower: 18,
    armPowerPerLevel: 5,
    levelsPerMapArea: 5,
    barUpgradeCosts: [100, 700, 1200, 2200, 3600, 5000, 7000, 9500, 12000, 15000, 19000],
} as const;

export const BZCW_FOOD_SHOP = [
    { id: 'pingguo3', name: '苹果', price: 0, bonus: 0, tier: '普通' },
    { id: 'guoluobo', name: '胡萝卜', price: 120, bonus: .02, tier: '普通' },
    { id: 'xiangjiao', name: '香蕉', price: 250, bonus: .04, tier: '普通' },
    { id: 'jvzi1', name: '橘子', price: 500, bonus: .05, tier: '罕见' },
    { id: 'li1', name: '梨', price: 800, bonus: .06, tier: '罕见' },
    { id: 'mianbao1', name: '面包', price: 1300, bonus: .08, tier: '稀有' },
    { id: 'nailao1', name: '奶酪', price: 2000, bonus: .09, tier: '稀有' },
    { id: 'xigua', name: '西瓜', price: 2800, bonus: .10, tier: '稀有' },
    { id: 'mogu', name: '蘑菇', price: 3700, bonus: .11, tier: '稀有' },
    { id: 'shousi1', name: '寿司', price: 4700, bonus: .13, tier: '稀有' },
    { id: 'niujiaomianbao', name: '牛角面包', price: 6000, bonus: .14, tier: '史诗' },
    { id: 'qiaokeli', name: '巧克力', price: 7400, bonus: .15, tier: '史诗' },
    { id: 'yu', name: '溪鱼', price: 9000, bonus: .17, tier: '史诗' },
    { id: 'peigen', name: '培根', price: 10700, bonus: .18, tier: '史诗' },
    { id: 'hanbao', name: '汉堡', price: 12600, bonus: .19, tier: '史诗' },
    { id: 'liegu', name: '肋排', price: 14600, bonus: .21, tier: '传说' },
    { id: 'niupai', name: '牛排', price: 16800, bonus: .23, tier: '传说' },
    { id: 'xigua2', name: '冰晶西瓜', price: 19300, bonus: .25, tier: '传说' },
    { id: 'jinpingguo', name: '金苹果', price: 22200, bonus: .27, tier: '传说' },
    { id: 'guangjianiupai', name: '光甲牛排', price: 25500, bonus: .30, tier: '传说' },
] as const;
