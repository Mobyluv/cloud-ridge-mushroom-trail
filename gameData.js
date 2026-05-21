/**
 * ============================================================================
 *  《云岭菌踪》游戏静态数据库  gameData.js
 * ============================================================================
 *  本文件仅负责定义游戏中的所有静态数据，不包含任何逻辑代码。
 *  数据与逻辑分离 —— 修改数值平衡时只需编辑此文件。
 * ============================================================================
 */

// ======================== 野生菌牌库 (共 54 张) ========================
const MUSHROOM_CARDS = (() => {
  const cards = [];
  let id = 1;

  // ---------- 低级菌 (4 种 × 8 张 = 32 张) ----------
  const lowMushrooms = [
    { name: "青头菌", level: "low" },
    { name: "大蒜", level: "low" },
    { name: "喇叭菌", level: "low" },
    { name: "毛头鬼伞",   level: "low" },
  ];
  lowMushrooms.forEach(m => {
    for (let i = 0; i < 8; i++) {
      cards.push({ id: id++, name: m.name, level: m.level, img: "" });
    }
  });

  // ---------- 中级菌 (4 种 × 4 张 = 16 张) ----------
  const mediumMushrooms = [
    { name: "竹荪", level: "medium" },
    { name: "干巴菌", level: "medium" },
    { name: "牛肝菌", level: "medium" },
    { name: "鸡枞", level: "medium" },
  ];
  mediumMushrooms.forEach(m => {
    for (let i = 0; i < 4; i++) {
      cards.push({ id: id++, name: m.name, level: m.level, img: "" });
    }
  });

  // ---------- 高级菌 (3 种 × 2 张 = 6 张) ----------
  const highMushrooms = [
    { name: "松茸",   level: "high" },
    { name: "黑松露", level: "high" },
    { name: "羊肚菌", level: "high" },
  ];
  highMushrooms.forEach(m => {
    for (let i = 0; i < 2; i++) {
      cards.push({ id: id++, name: m.name, level: m.level, img: "" });
    }
  });

  return cards; // 共 54 张
})();


// ======================== 订单牌库 (共 18 张) ========================
const ORDER_CARDS = (() => {
  const cards = [];
  let id = 1;

  /**
   * 订单牌属性说明:
   *  - id        : 唯一标识
   *  - name      : 餐厅名称
   *  - tier      : 档次 ("street"=市井·摊 / "bistro"=地道·馆 / "palace"=顶级·府)
   *  - points    : 完成订单可获得的基础分值
   *  - cost      : 消耗描述
   *  - desc      : 功能描述（UI显示用）
   *  - effect_id : 绑定的功能效果 ID
   *  - count     : 该订单在牌库中的数量
   *  - img       : 卡牌图片路径（预留）
   */

  // ---------- 【低档】(4种×2张 + 菜市场×1张 = 9张) ----------
  const streetOrders = [
    { name: "山货摊", points: 3, cost: "无消耗", desc: "无功能", effect_id: "none", count: 2 },
    { name: "街边铺", points: 4, cost: "任意低级×1", desc: "立刻从公共牌区拿取1张牌", effect_id: "instant_take_public", count: 2 },
    { name: "截货肆", points: 5, cost: "任意低级×3", desc: "随机抽取对手1张手牌", effect_id: "instant_steal", count: 2 },
    { name: "甩碗店", points: 4, cost: "任意低级×1", desc: "获取一张新订单", effect_id: "instant_new_order", count: 2 },
    { name: "菜市场", points: 0, cost: "无消耗", desc: "游戏结束时，手牌中每有1张菌子+1分", effect_id: "end_cards_score", count: 1 },
  ];
  streetOrders.forEach(o => {
    for (let i = 0; i < o.count; i++) {
      cards.push({
        id: id++, name: o.name, tier: "street", points: o.points,
        cost: o.cost, desc: o.desc, effect_id: o.effect_id, img: ""
      });
    }
  });

  // ---------- 【中档】(4种 × 1张 = 4张) ----------
  const bistroOrders = [
    { name: "阿婆馆", points: 9, cost: "任意低级×2+鸡枞×1", desc: "常驻：完成订单时，任意2张菌子可替代1张所需菌子", effect_id: "perm_substitute" },
    { name: "云味记", points: 10, cost: "任意低级×2+牛肝菌×1", desc: "常驻：每次可以从抽牌堆翻四张牌", effect_id: "perm_draw_plus" },
    { name: "后厨堂", points: 9, cost: "任意低级×2+干巴菌×1", desc: "常驻：每完成1张订单，可从公共区拿1张牌", effect_id: "perm_bonus_take" },
    { name: "映月居", points: 11, cost: "任意低级×2+竹荪×1", desc: "常驻：每回合可使用1张手牌换取公共区1张牌", effect_id: "perm_exchange" },
  ];
  bistroOrders.forEach(o => {
    cards.push({
      id: id++, name: o.name, tier: "bistro", points: o.points,
      cost: o.cost, desc: o.desc, effect_id: o.effect_id, img: ""
    });
  });

  // ---------- 【高档】(4种，菌王府×2 + 其余各×1 = 5张) ----------
  const palaceOrders = [
    { name: "松茸阁", points: 16, cost: "任意中级×2+松茸×1", desc: "立刻额外进行一个回合", effect_id: "instant_extra_turn", count: 1 },
    { name: "菌王府", points: 21, cost: "任意中级×2+黑松露×1", desc: "无功能", effect_id: "none", count: 2 },
    { name: "锦绣斋", points: 18, cost: "任意中级×2+羊肚菌×1", desc: "游戏结束时，手牌中每有1张菌子+1分", effect_id: "end_cards_score", count: 1 },
    { name: "官邸宴", points: 16, cost: "任意中级×2+松茸×1", desc: "游戏结束时，每完成1张订单+2分", effect_id: "end_orders_score", count: 1 },
  ];
  palaceOrders.forEach(o => {
    for (let i = 0; i < o.count; i++) {
      cards.push({
        id: id++, name: o.name, tier: "palace", points: o.points,
        cost: o.cost, desc: o.desc, effect_id: o.effect_id, img: ""
      });
    }
  });

  return cards; // 共 18 张
})();
