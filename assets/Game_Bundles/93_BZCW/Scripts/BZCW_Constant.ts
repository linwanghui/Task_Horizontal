export const BZCW_BASE_CAPTURE_ORDER: readonly number[] = [3, 2, 0, 1];

export const BZCW_PROGRESSION = {
    dayMilliseconds: 24 * 60 * 60 * 1000,
    playerLevelCaps: [5, 9, 13, 17, 21, 25, 30],
    barLevelCaps: [2, 4, 6, 8, 9, 11, 12],
    barUpgradeCosts: [100, 700, 1200, 2200, 3600, 5000, 7000, 9500, 12000, 15000, 19000],
} as const;

export const BZCW_FOOD_SHOP = [
    { id: 'pingguo3', name: '苹果', price: 0, bonus: 0, tier: '普通', unlockDay: 1 },
    { id: 'guoluobo', name: '胡萝卜', price: 120, bonus: .02, tier: '普通', unlockDay: 1 },
    { id: 'xiangjiao', name: '香蕉', price: 250, bonus: .04, tier: '普通', unlockDay: 1 },
    { id: 'jvzi1', name: '橘子', price: 500, bonus: .05, tier: '罕见', unlockDay: 2 },
    { id: 'li1', name: '梨', price: 800, bonus: .06, tier: '罕见', unlockDay: 2 },
    { id: 'mianbao1', name: '面包', price: 1300, bonus: .08, tier: '稀有', unlockDay: 2 },
    { id: 'nailao1', name: '奶酪', price: 2000, bonus: .09, tier: '稀有', unlockDay: 3 },
    { id: 'xigua', name: '西瓜', price: 2800, bonus: .10, tier: '稀有', unlockDay: 3 },
    { id: 'mogu', name: '蘑菇', price: 3700, bonus: .11, tier: '稀有', unlockDay: 3 },
    { id: 'shousi1', name: '寿司', price: 4700, bonus: .13, tier: '稀有', unlockDay: 4 },
    { id: 'niujiaomianbao', name: '牛角面包', price: 6000, bonus: .14, tier: '史诗', unlockDay: 4 },
    { id: 'qiaokeli', name: '巧克力', price: 7400, bonus: .15, tier: '史诗', unlockDay: 4 },
    { id: 'yu', name: '溪鱼', price: 9000, bonus: .17, tier: '史诗', unlockDay: 5 },
    { id: 'peigen', name: '培根', price: 10700, bonus: .18, tier: '史诗', unlockDay: 5 },
    { id: 'hanbao', name: '汉堡', price: 12600, bonus: .19, tier: '史诗', unlockDay: 5 },
    { id: 'liegu', name: '肋排', price: 14600, bonus: .21, tier: '传说', unlockDay: 6 },
    { id: 'niupai', name: '牛排', price: 16800, bonus: .23, tier: '传说', unlockDay: 6 },
    { id: 'xigua2', name: '冰晶西瓜', price: 19300, bonus: .25, tier: '传说', unlockDay: 6 },
    { id: 'jinpingguo', name: '金苹果', price: 22200, bonus: .27, tier: '传说', unlockDay: 7 },
    { id: 'guangjianiupai', name: '光甲牛排', price: 25500, bonus: .30, tier: '传说', unlockDay: 7 },
] as const;
