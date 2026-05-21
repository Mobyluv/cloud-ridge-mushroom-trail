/**
 * ============================================================================
 *  《云岭菌踪》核心游戏逻辑 - 第四阶段：效果引擎
 * ============================================================================
 *  新增功能：
 *    1. specialState - 特殊交互状态机
 *    2. activeEffects - 玩家终局效果数组
 *    3. resolveEffect - 效果结算引擎
 *    4. 即时/常驻/主动/终局效果完整实现
 * ============================================================================
 */

// ======================== 1. 全局游戏状态 ========================

const GameState = {
  deck: [],
  orderDeck: [],
  discardPile: [],

  publicMushrooms: [],
  publicOrders: [],

  playerA: {
    hand: [],
    unfinishedOrders: [],
    finishedOrders: [],
    score: 0,
    activeEffects: [] // 终局效果: ['end_cards_score', 'end_orders_score']
  },
  playerB: {
    hand: [],
    unfinishedOrders: [],
    finishedOrders: [],
    score: 0,
    activeEffects: []
  },

  currentPlayer: 'A',
  turnCount: 0,
  phase: 'playing',

  // Action 1 弹窗状态
  action1State: {
    active: false,
    revealedCards: [],
    pickerQueue: [],
    currentPickIndex: 0,
    drawCount: 3 // 默认抽3张，可被 perm_draw_plus 改为4
  },

  // 特殊交互状态机
  specialState: null, // 'take_public' | 'exchange_hand' | 'exchange_public' | null
  specialStateData: {} // 临时数据存储
};

// 长按标志位：防止长按松手后触发幽灵 click
let isLongPressAction = false;

// ======================== 2. 工具函数 ========================

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function deepClone(obj) { return JSON.parse(JSON.stringify(obj)); }
const $ = (sel) => document.querySelector(sel);

function getCurrentPlayerData() {
  return GameState.currentPlayer === 'A' ? GameState.playerA : GameState.playerB;
}

function getOpponentPlayerData() {
  return GameState.currentPlayer === 'A' ? GameState.playerB : GameState.playerA;
}

function getPlayerPrefix(player) {
  return player === 'A' ? 'player-a' : 'player-b';
}

function levelLabel(level) {
  return { low: '低级', medium: '中级', high: '高级' }[level] || '';
}

// ======================== 3. 特殊状态管理 ========================

/**
 * 设置特殊状态并显示提示
 */
function setSpecialState(state, message = '') {
  GameState.specialState = state;
  const toast = $('#special-state-toast');
  const text = $('#special-state-text');

  if (state) {
    text.textContent = message || getSpecialStateMessage(state);
    toast.classList.add('visible');
    // 3秒后自动隐藏提示（但状态保持）
    setTimeout(() => toast.classList.remove('visible'), 3000);
  } else {
    toast.classList.remove('visible');
  }

  renderAll();
}

function getSpecialStateMessage(state) {
  const messages = {
    'take_public': '🎯 请点击公共区拿一张牌',
    'exchange_hand': '🔄 请选择一张手牌丢弃',
    'exchange_public': '🔄 请从公共区选一张牌',
    'free_take_order': '📋 请从公共区免费接取1张新订单'
  };
  return messages[state] || '特殊状态';
}

// ======================== 4. 渲染函数 ========================

function renderPlayer(player) {
  const data = player === 'A' ? GameState.playerA : GameState.playerB;
  const prefix = getPlayerPrefix(player);
  const isCurrentPlayer = (player === GameState.currentPlayer);

  // 游戏结束时禁用所有交互
  if (GameState.phase === 'game_over') {
    // 仅渲染，不绑定点击
    const handEl = $(`#${prefix}-hand`);
    handEl.innerHTML = '';
    data.hand.forEach((card) => {
      const el = createMushroomCardEl(card, { clickable: false, source: 'hand' });
      handEl.appendChild(el);
    });

    const ordersEl = $(`#${prefix}-orders`);
    ordersEl.innerHTML = '';
    data.unfinishedOrders.forEach(order => {
      ordersEl.appendChild(createOrderCardEl(order, { clickable: false, source: 'unfinished' }));
    });

    const completedEl = $(`#${prefix}-completed`);
    completedEl.innerHTML = '';
    data.finishedOrders.forEach(order => {
      const el = createOrderCardEl(order, { clickable: false });
      el.style.opacity = '0.5';
      completedEl.appendChild(el);
    });

    $(`#${prefix}-score`).textContent = data.score;

    // 隐藏技能按钮
    const skillBtn = $(`#skill-exchange-${player.toLowerCase()}`);
    if (skillBtn) skillBtn.classList.remove('visible');
    return;
  }

  // 判断是否可以行动（考虑 specialState）
  let canAct = isCurrentPlayer && !GameState.action1State.active;
  // free_take_order 状态下只能点公共订单
  if (GameState.specialState === 'take_public' || GameState.specialState === 'free_take_order') {
    canAct = false;
  }

  // 手牌
  const handEl = $(`#${prefix}-hand`);
  handEl.innerHTML = '';
  data.hand.forEach((card, index) => {
    const clickable = (isCurrentPlayer && GameState.specialState === 'exchange_hand');
    const el = createMushroomCardEl(card, {
      clickable: clickable || (canAct && !GameState.specialState),
      source: 'hand',
      index: index
    });
    handEl.appendChild(el);
  });

  // 未完成订单
  const ordersEl = $(`#${prefix}-orders`);
  ordersEl.innerHTML = '';
  data.unfinishedOrders.forEach(order => {
    ordersEl.appendChild(createOrderCardEl(order, {
      clickable: canAct && !GameState.specialState,
      source: 'unfinished'
    }));
  });

  // 已完成订单
  const completedEl = $(`#${prefix}-completed`);
  completedEl.innerHTML = '';
  data.finishedOrders.forEach(order => {
    const el = createOrderCardEl(order, { clickable: false });
    el.style.opacity = '0.5';
    completedEl.appendChild(el);
  });

  // 分数
  $(`#${prefix}-score`).textContent = data.score;

  // 映月居技能按钮（每个玩家有独立按钮）
  const hasExchange = data.finishedOrders.some(o => o.effect_id === 'perm_exchange');
  const skillBtn = $(`#skill-exchange-${player.toLowerCase()}`);
  if (skillBtn) {
    if (isCurrentPlayer && hasExchange && !GameState.specialState && !GameState.action1State.active) {
      skillBtn.classList.add('visible');
      skillBtn.onclick = () => startExchangeSkill();
    } else {
      skillBtn.classList.remove('visible');
    }
  }
}

function renderPublicMushrooms() {
  const container = $('#public-mushrooms');
  container.innerHTML = '';

  // 游戏结束时禁用交互
  if (GameState.phase === 'game_over') {
    GameState.publicMushrooms.forEach(card => {
      container.appendChild(createMushroomCardEl(card, { clickable: false, source: 'public' }));
    });
    if (GameState.publicMushrooms.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'mushroom-card bg-white/10 border-dashed border-white/30 opacity-40';
      empty.innerHTML = '<span class="text-white/30 text-base">空</span>';
      empty.style.marginLeft = '0';
      container.appendChild(empty);
    }
    return;
  }

  GameState.publicMushrooms = GameState.publicMushrooms.filter(c => c !== null);

  if (GameState.publicMushrooms.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'mushroom-card bg-white/10 border-dashed border-white/30 opacity-40';
    empty.innerHTML = '<span class="text-white/30 text-base">空</span>';
    empty.style.marginLeft = '0';
    container.appendChild(empty);
    return;
  }

  // specialState 状态下高亮可点击
  // free_take_order 状态下只能点公共订单，不能点公共菌子
  const canClick = (GameState.specialState === 'take_public' ||
                   GameState.specialState === 'exchange_public') ||
                   (!GameState.specialState && !GameState.action1State.active);

  GameState.publicMushrooms.forEach(card => {
    container.appendChild(createMushroomCardEl(card, {
      clickable: canClick,
      source: 'public'
    }));
  });
}

function renderPublicOrders() {
  const container = $('#public-orders');
  container.innerHTML = '';

  // 游戏结束时禁用交互
  if (GameState.phase === 'game_over') {
    container.classList.remove('highlight-orders');
    for (let i = 0; i < 3; i++) {
      if (GameState.publicOrders[i]) {
        container.appendChild(createOrderCardEl(GameState.publicOrders[i], { clickable: false, source: 'public-order' }));
      } else {
        const empty = document.createElement('div');
        empty.className = 'order-card bg-white/10 border-dashed border-white/30';
        empty.innerHTML = '<span class="text-white/30 text-base">空</span>';
        container.appendChild(empty);
      }
    }
    return;
  }

  // 甩碗店效果高亮
  const isFreeTakeOrder = GameState.specialState === 'free_take_order';
  if (isFreeTakeOrder) {
    container.classList.add('highlight-orders');
  } else {
    container.classList.remove('highlight-orders');
  }

  for (let i = 0; i < 3; i++) {
    if (GameState.publicOrders[i]) {
      container.appendChild(createOrderCardEl(
        GameState.publicOrders[i],
        { clickable: !GameState.action1State.active && (!GameState.specialState || isFreeTakeOrder), source: 'public-order' }
      ));
    } else {
      const empty = document.createElement('div');
      empty.className = 'order-card bg-white/10 border-dashed border-white/30';
      empty.innerHTML = '<span class="text-white/30 text-base">空</span>';
      container.appendChild(empty);
    }
  }
}

function renderDeckInfo() {
  $('#deck-count').textContent = GameState.deck.length;
  $('#discard-count').textContent = GameState.discardPile.length;
}

function renderTurnIndicator() {
  const indicator = $('#turn-indicator');
  if (GameState.action1State.active) {
    const picker = GameState.action1State.pickerQueue[GameState.action1State.currentPickIndex];
    indicator.textContent = `翻牌 - 玩家 ${picker} 选`;
    indicator.classList.add('animate-pulse');
  } else if (GameState.specialState) {
    indicator.textContent = '特殊行动';
    indicator.classList.add('animate-pulse');
  } else {
    indicator.textContent = `玩家 ${GameState.currentPlayer} 的回合`;
    indicator.classList.remove('animate-pulse');
  }
}

function renderDeckClickable() {
  const deckEl = $('#mushroom-deck');
  // 游戏结束时禁用
  if (GameState.phase === 'game_over' || GameState.action1State.active || GameState.specialState) {
    deckEl.style.opacity = '0.4';
    deckEl.style.pointerEvents = 'none';
  } else {
    deckEl.style.opacity = '1';
    deckEl.style.pointerEvents = 'auto';
  }
}

function updatePlayerHighlight() {
  const zoneA = $('#player-a-zone');
  const zoneB = $('#player-b-zone');
  zoneA.classList.remove('active-turn');
  zoneB.classList.remove('active-turn');

  if (GameState.action1State.active) {
    const picker = GameState.action1State.pickerQueue[GameState.action1State.currentPickIndex];
    if (picker === 'A') zoneA.classList.add('active-turn');
    else if (picker === 'B') zoneB.classList.add('active-turn');
  } else {
    if (GameState.currentPlayer === 'A') zoneA.classList.add('active-turn');
    else zoneB.classList.add('active-turn');
  }
}

function renderAll() {
  renderPlayer('A');
  renderPlayer('B');
  renderPublicMushrooms();
  renderPublicOrders();
  renderDeckInfo();
  renderTurnIndicator();
  renderDeckClickable();
  updatePlayerHighlight();
}

// ======================== 5. 卡牌创建函数 ========================

function createMushroomCardEl(cardData, options = {}) {
  const { clickable = true, source = '', index = -1 } = options;

  const el = document.createElement('div');
  el.className = `card mushroom-card level-${cardData.level}`;

  el.dataset.cardId = cardData.id;
  el.dataset.cardType = 'mushroom';
  el.dataset.source = source;
  if (index !== -1) el.dataset.index = index;

  el.innerHTML = `
    <span class="text-base leading-tight text-center font-bold">${cardData.name}</span>
    <span class="absolute bottom-1 right-1 text-[0.5rem] opacity-70">[${levelLabel(cardData.level)}]</span>
  `;

  if (clickable) {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      handleMushroomClick(cardData, source, index);
    });
    bindLongPress(el, cardData, 'mushroom');
  } else {
    el.style.cursor = 'default';
    el.style.opacity = '0.6';
  }

  return el;
}

function createOrderCardEl(cardData, options = {}) {
  const { clickable = true, source = '' } = options;

  const el = document.createElement('div');
  el.className = `card order-card tier-${cardData.tier}`;

  el.dataset.cardId = cardData.id;
  el.dataset.cardType = 'order';
  el.dataset.source = source;

  const costBadges = parseCostToBadges(cardData.cost);

  el.innerHTML = `
    <div class="order-header tier-${cardData.tier}">${cardData.name}</div>
    <div class="order-cost-area">${costBadges}</div>
    <div class="order-footer">
      <span class="points">+${cardData.points}分</span>
      <div class="desc">${cardData.desc || ''}</div>
    </div>
  `;

  if (clickable) {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      handleOrderClick(cardData, source);
    });
    bindLongPress(el, cardData, 'order');
  } else {
    el.style.cursor = 'default';
  }

  return el;
}

function parseCostToBadges(cost) {
  if (!cost || cost === '无消耗' || cost === '无') {
    return '<span class="text-xs text-slate-500">无消耗</span>';
  }

  const badges = [];
  const lowMushrooms = ['青头菌', '大蒜', '喇叭菌', '毛头鬼伞'];
  const mediumMushrooms = ['竹荪', '干巴菌', '牛肝菌', '鸡枞'];
  const highMushrooms = ['松茸', '黑松露', '羊肚菌'];

  // 任意低级
  const anyLowMatch = cost.match(/任意低级[×x](\d+)/i);
  if (anyLowMatch) {
    const count = parseInt(anyLowMatch[1]);
    for (let i = 0; i < count; i++) badges.push('<span class="cost-badge level-low">低级</span>');
  }

  // 任意中级
  const anyMediumMatch = cost.match(/任意中级[×x](\d+)/i);
  if (anyMediumMatch) {
    const count = parseInt(anyMediumMatch[1]);
    for (let i = 0; i < count; i++) badges.push('<span class="cost-badge level-medium">中级</span>');
  }

  // 任意高级
  const anyHighMatch = cost.match(/任意高级[×x](\d+)/i);
  if (anyHighMatch) {
    const count = parseInt(anyHighMatch[1]);
    for (let i = 0; i < count; i++) badges.push('<span class="cost-badge level-high">高级</span>');
  }

  // 指定菌种
  const specificMatches = [...cost.matchAll(/([^+×x\s]+)[×x](\d+)/gi)];
  for (const match of specificMatches) {
    const name = match[1].trim();
    const count = parseInt(match[2]);
    if (name.startsWith('任意')) continue;

    let badgeClass = 'cost-badge';
    if (lowMushrooms.includes(name)) badgeClass += ' level-low';
    else if (mediumMushrooms.includes(name)) badgeClass += ' level-medium';
    else if (highMushrooms.includes(name)) badgeClass += ' level-high';

    for (let i = 0; i < count; i++) badges.push(`<span class="${badgeClass}">${name}</span>`);
  }

  return badges.length > 0 ? badges.join('') : `<span class="text-xs text-slate-600">${cost}</span>`;
}

// ======================== 6. 点击路由 ========================

function handleMushroomClick(cardData, source, index) {
  // 幽灵点击拦截：长按放大后松手不触发选择
  if (isLongPressAction) {
    isLongPressAction = false;
    return;
  }

  // specialState 处理
  if (GameState.specialState === 'take_public' && source === 'public') {
    executeTakePublic(cardData);
    return;
  }
  if (GameState.specialState === 'exchange_hand' && source === 'hand') {
    executeExchangeHand(index);
    return;
  }
  if (GameState.specialState === 'exchange_public' && source === 'public') {
    executeExchangePublic(cardData);
    return;
  }

  // Action 1 弹窗选牌
  if (GameState.action1State.active) {
    handleAction1Pick(cardData);
    return;
  }

  // 正常 Action 2
  if (source === 'public') {
    executeAction2(cardData);
  }
}

function handleOrderClick(cardData, source) {
  // 幽灵点击拦截：长按放大后松手不触发选择
  if (isLongPressAction) {
    isLongPressAction = false;
    return;
  }

  // 甩碗店效果拦截：free_take_order 状态下点击公共订单
  if (GameState.specialState === 'free_take_order' && source === 'public-order') {
    executeFreeTakeOrder(cardData);
    return;
  }

  if (GameState.specialState || GameState.action1State.active) return;

  if (source === 'public-order') {
    executeAction3(cardData);
  } else if (source === 'unfinished') {
    executeAction4(cardData);
  }
}

// ======================== 7. Action 1: 翻牌弹窗 ========================

function executeAction1() {
  if (GameState.action1State.active || GameState.specialState) return;

  // 检查 perm_draw_plus 效果
  const currentData = getCurrentPlayerData();
  const hasDrawPlus = currentData.finishedOrders.some(o => o.effect_id === 'perm_draw_plus');
  const maxDraw = hasDrawPlus ? 4 : 3;

  // 牌库枯竭检查
  const availableCount = Math.min(maxDraw, GameState.deck.length);
  if (availableCount === 0) {
    alert('🍄 野生菌牌堆已耗尽！');
    return;
  }

  const opponent = GameState.currentPlayer === 'A' ? 'B' : 'A';

  // 翻出实际可用的卡牌
  const revealed = [];
  for (let i = 0; i < availableCount; i++) {
    revealed.push(GameState.deck.pop());
  }

  // 根据抽出数量动态构建 pickerQueue
  // 3张: [当前, 对手, auto] -> 当前选1, 对手选1, 剩1进公共区
  // 4张: [当前, 对手, auto, auto] -> 当前选1, 对手选1, 剩2进公共区
  // 2张: [当前, opponent_auto] -> 当前选1, 剩1自动给对手
  // 1张: [当前] -> 当前选1, 结束
  let pickerQueue;
  if (availableCount >= 3) {
    pickerQueue = [GameState.currentPlayer, opponent];
    for (let i = 2; i < availableCount; i++) pickerQueue.push('auto');
  } else if (availableCount === 2) {
    pickerQueue = [GameState.currentPlayer, 'opponent_auto'];
  } else {
    pickerQueue = [GameState.currentPlayer];
  }

  GameState.action1State = {
    active: true,
    revealedCards: revealed,
    pickerQueue: pickerQueue,
    currentPickIndex: 0,
    drawCount: availableCount
  };

  console.log(`[Action 1] 玩家 ${GameState.currentPlayer} 翻${availableCount}张牌`);

  renderDrawModal();
  $('#draw-modal').classList.add('visible');
  renderAll();
}

function renderDrawModal() {
  const state = GameState.action1State;
  const picker = state.pickerQueue[state.currentPickIndex];

  // 动态标题
  if (picker === 'auto') {
    $('#draw-modal-title').textContent = '剩余卡牌进入公共区';
  } else if (picker === 'opponent_auto') {
    $('#draw-modal-title').textContent = `剩余卡牌将自动进入对手手牌`;
  } else {
    $('#draw-modal-title').textContent = `请 玩家 ${picker} 选取一张`;
  }

  const container = $('#draw-modal-cards');
  container.innerHTML = '';

  state.revealedCards.forEach((card) => {
    if (!card) return;

    const el = document.createElement('div');
    el.className = `card mushroom-card level-${card.level} modal-card`;
    el.style.position = 'relative';
    el.style.width = '7rem';
    el.style.height = '9rem';
    el.innerHTML = `
      <span class="text-xl leading-tight text-center font-bold">${card.name}</span>
      <span class="absolute bottom-1 right-1 text-xs opacity-70">[${levelLabel(card.level)}]</span>
    `;

    const canClick = picker !== 'auto' && picker !== 'opponent_auto';
    if (canClick) {
      el.style.cursor = 'pointer';
      el.addEventListener('click', () => handleAction1Pick(card));
    } else {
      el.style.cursor = 'default';
      el.style.opacity = '0.6';
    }

    container.appendChild(el);
  });
}

function handleAction1Pick(cardData) {
  const state = GameState.action1State;
  if (!state.active) return;

  const picker = state.pickerQueue[state.currentPickIndex];
  if (picker === 'auto' || picker === 'opponent_auto') return;

  const cardIndex = state.revealedCards.findIndex(c => c && c.id === cardData.id);
  if (cardIndex === -1) return;

  const pickedCard = state.revealedCards[cardIndex];

  // 当前玩家拿牌
  if (picker === 'A') GameState.playerA.hand.push(pickedCard);
  else if (picker === 'B') GameState.playerB.hand.push(pickedCard);

  console.log(`[Action 1] 玩家 ${picker} 选取了 ${pickedCard.name}`);

  state.revealedCards[cardIndex] = null;
  state.currentPickIndex++;

  // 检查后续处理
  const nextPicker = state.pickerQueue[state.currentPickIndex];

  if (nextPicker === 'opponent_auto') {
    // 2张情况：剩余1张自动给对手
    const opponent = GameState.currentPlayer === 'A' ? 'B' : 'A';
    const remainingCard = state.revealedCards.find(c => c !== null);
    if (remainingCard) {
      if (opponent === 'A') GameState.playerA.hand.push(remainingCard);
      else GameState.playerB.hand.push(remainingCard);
      console.log(`[Action 1] ${remainingCard.name} 自动进入玩家 ${opponent} 手牌`);
    }
    // 关闭弹窗并结束回合
    GameState.action1State = { active: false, revealedCards: [], pickerQueue: [], currentPickIndex: 0, drawCount: 3 };
    $('#draw-modal').classList.remove('visible');
    renderAll();
    endTurn();
    return;
  }

  // 检查是否还有真人要选
  const remainingPickers = state.pickerQueue.slice(state.currentPickIndex);
  const hasHumanPicker = remainingPickers.some(p => p !== 'auto' && p !== 'opponent_auto');

  if (!hasHumanPicker) {
    // 剩余全部进公共区
    state.revealedCards.forEach(card => {
      if (card) {
        GameState.publicMushrooms.push(card);
        console.log(`[Action 1] ${card.name} 进入公共区`);
      }
    });

    // 关闭弹窗
    GameState.action1State = { active: false, revealedCards: [], pickerQueue: [], currentPickIndex: 0, drawCount: 3 };
    $('#draw-modal').classList.remove('visible');

    renderAll();
    endTurn();
  } else {
    renderDrawModal();
    renderAll();
  }
}

// ======================== 8. Action 2: 捡公共牌 ========================

function executeAction2(cardData) {
  const currentData = getCurrentPlayerData();

  const index = GameState.publicMushrooms.findIndex(c => c && c.id === cardData.id);
  if (index === -1) return;

  GameState.publicMushrooms.splice(index, 1);
  currentData.hand.push(cardData);

  console.log(`[Action 2] 玩家 ${GameState.currentPlayer} 捡走了 ${cardData.name}`);

  renderPublicMushrooms();
  renderPlayer(GameState.currentPlayer);
  endTurn();
}

// ======================== 9. Action 3: 接取订单 ========================

function executeAction3(orderData) {
  const currentData = getCurrentPlayerData();

  if (currentData.unfinishedOrders.length >= 2) {
    alert('未完成订单已达上限（2张）！');
    return;
  }

  const index = GameState.publicOrders.findIndex(o => o && o.id === orderData.id);
  if (index === -1) return;

  GameState.publicOrders[index] = null;
  currentData.unfinishedOrders.push(orderData);

  console.log(`[Action 3] 玩家 ${GameState.currentPlayer} 接取了 ${orderData.name}`);

  // 补充新订单
  if (GameState.orderDeck.length > 0) {
    const emptySlot = GameState.publicOrders.findIndex(o => !o);
    if (emptySlot !== -1) {
      GameState.publicOrders[emptySlot] = GameState.orderDeck.pop();
    }
  }

  renderAll();
  endTurn();
}

// ======================== 10. Action 4: 交付订单 + 效果结算 ========================

function executeAction4(orderData) {
  const currentData = getCurrentPlayerData();

  if (!checkCost(currentData.hand, orderData, currentData)) {
    alert('素材不足！');
    return;
  }

  deductCost(currentData.hand, orderData, currentData);

  const index = currentData.unfinishedOrders.findIndex(o => o.id === orderData.id);
  if (index === -1) return;

  currentData.unfinishedOrders.splice(index, 1);
  currentData.finishedOrders.push(orderData);
  currentData.score += orderData.points;

  console.log(`[Action 4] 玩家 ${GameState.currentPlayer} 完成了 ${orderData.name} (+${orderData.points}分)`);

  // 结算效果
  resolveEffect(GameState.currentPlayer, orderData.effect_id);
}

/**
 * 效果结算引擎
 */
function resolveEffect(player, effectId) {
  const playerData = player === 'A' ? GameState.playerA : GameState.playerB;
  const opponentData = player === 'A' ? GameState.playerB : GameState.playerA;

  switch (effectId) {
    // ========== 即时效果 ==========
    case 'none':
      // 无效果，直接结束回合
      endTurn();
      break;

    case 'instant_take_public':
    case 'perm_bonus_take': // 后厨堂的常驻效果也走同样的逻辑
      setSpecialState('take_public', '🎯 请点击公共区拿一张牌');
      // 不结束回合，等待玩家点击
      break;

    case 'instant_steal':
      if (opponentData.hand.length > 0) {
        const stolenIndex = Math.floor(Math.random() * opponentData.hand.length);
        const stolenCard = opponentData.hand.splice(stolenIndex, 1)[0];
        playerData.hand.push(stolenCard);
        alert(`🎭 截货成功！从对手处夺取了 ${stolenCard.name}`);
        console.log(`[Effect] 玩家 ${player} 夺取了 ${stolenCard.name}`);
      } else {
        alert('对手没有手牌可夺取');
      }
      renderAll();
      endTurn();
      break;

    case 'instant_new_order':
      // 甩碗店：从公共区免费接取1张新订单（无视上限）
      if (GameState.publicOrders.some(o => o !== null)) {
        setSpecialState('free_take_order', '📋 甩碗店效果：请从公共区免费接取1张新订单');
        console.log(`[Effect] 玩家 ${player} 触发甩碗店效果`);
        // 不结束回合，等待玩家点击公共订单
      } else {
        alert('公共区没有可接取的订单');
        renderAll();
        endTurn();
      }
      break;

    case 'instant_extra_turn':
      alert('⚡ 额外回合！');
      console.log(`[Effect] 玩家 ${player} 获得额外回合`);
      // 不切换玩家，直接继续
      renderAll();
      break;

    // ========== 终局效果 ==========
    case 'end_cards_score':
    case 'end_orders_score':
      playerData.activeEffects.push(effectId);
      console.log(`[Effect] 玩家 ${player} 获得终局效果 ${effectId}`);
      endTurn();
      break;

    // ========== 常驻效果（被动，无需即时处理）==========
    case 'perm_substitute':
    case 'perm_draw_plus':
    case 'perm_exchange':
      console.log(`[Effect] 玩家 ${player} 获得常驻效果 ${effectId}`);
      endTurn();
      break;

    default:
      console.log(`[Effect] 未知效果 ${effectId}`);
      endTurn();
  }
}

// ======================== 11. 特殊状态执行函数 ========================

function executeTakePublic(cardData) {
  const currentData = getCurrentPlayerData();

  const index = GameState.publicMushrooms.findIndex(c => c && c.id === cardData.id);
  if (index === -1) return;

  GameState.publicMushrooms.splice(index, 1);
  currentData.hand.push(cardData);

  console.log(`[Special] 玩家 ${GameState.currentPlayer} 从公共区拿取了 ${cardData.name}`);

  setSpecialState(null);
  renderAll();
  endTurn();
}

// 甩碗店效果：免费接取公共订单（无视上限）
function executeFreeTakeOrder(orderData) {
  const currentData = getCurrentPlayerData();

  const index = GameState.publicOrders.findIndex(o => o && o.id === orderData.id);
  if (index === -1) return;

  // 无视上限接取订单
  GameState.publicOrders[index] = null;
  currentData.unfinishedOrders.push(orderData);

  console.log(`[Effect] 甩碗店：玩家 ${GameState.currentPlayer} 免费接取了 ${orderData.name}`);

  // 补充新订单到公共区
  if (GameState.orderDeck.length > 0) {
    const emptySlot = GameState.publicOrders.findIndex(o => !o);
    if (emptySlot !== -1) {
      GameState.publicOrders[emptySlot] = GameState.orderDeck.pop();
    }
  }

  // 清空状态，不切换回合（这是额外送的动作）
  setSpecialState(null);
  renderAll();
}

// ======================== 12. 映月居主动技能 ========================

function startExchangeSkill() {
  setSpecialState('exchange_hand', '🔄 请选择一张手牌丢弃到公共区');
}

function executeExchangeHand(handIndex) {
  const currentData = getCurrentPlayerData();

  if (handIndex < 0 || handIndex >= currentData.hand.length) return;

  const discardedCard = currentData.hand.splice(handIndex, 1)[0];
  GameState.publicMushrooms.push(discardedCard);

  console.log(`[Skill] 玩家 ${GameState.currentPlayer} 丢弃 ${discardedCard.name} 到公共区`);

  setSpecialState('exchange_public', '🔄 请从公共区选择一张牌');
  renderAll();
}

function executeExchangePublic(cardData) {
  const currentData = getCurrentPlayerData();

  const index = GameState.publicMushrooms.findIndex(c => c && c.id === cardData.id);
  if (index === -1) return;

  GameState.publicMushrooms.splice(index, 1);
  currentData.hand.push(cardData);

  console.log(`[Skill] 玩家 ${GameState.currentPlayer} 从公共区拿取了 ${cardData.name}`);

  setSpecialState(null);
  renderAll();
  // 映月居是 Free Action，不结束回合
}

// ======================== 13. 消耗检查与扣除（支持 perm_substitute 2换1） ========================

/**
 * 解析订单的 cost 字符串，返回结构化的需求对象
 * @returns {{ anyLow: number, anyMedium: number, anyHigh: number, specifics: [{name, count}] }}
 */
function parseOrderCost(cost) {
  const result = { anyLow: 0, anyMedium: 0, anyHigh: 0, specifics: [] };

  if (!cost || cost === '无消耗' || cost === '无') return result;

  // 解析任意等级需求
  const anyLowMatch = cost.match(/任意低级[×x](\d+)/i);
  const anyMediumMatch = cost.match(/任意中级[×x](\d+)/i);
  const anyHighMatch = cost.match(/任意高级[×x](\d+)/i);
  result.anyLow = anyLowMatch ? parseInt(anyLowMatch[1]) : 0;
  result.anyMedium = anyMediumMatch ? parseInt(anyMediumMatch[1]) : 0;
  result.anyHigh = anyHighMatch ? parseInt(anyHighMatch[1]) : 0;

  // 解析指定菌种需求
  const specificMatches = [...cost.matchAll(/([^+×x\s]+)[×x](\d+)/gi)];
  for (const match of specificMatches) {
    const name = match[1].trim();
    const count = parseInt(match[2]);
    if (name.startsWith('任意')) continue;
    result.specifics.push({ name, count });
  }

  return result;
}

/**
 * 检查玩家手牌是否能支付订单消耗
 * 算法：
 *   1. 统计手牌中低/中/高级数量
 *   2. 读取订单需求
 *   3. 计算 missing（缺少的总卡数）和 leftover（溢出的可用卡数）
 *   4. 若 missing > 0 且拥有阿婆馆效果，检查 leftover >= missing * 2
 */
function checkCost(hand, order, playerData) {
  const costReq = parseOrderCost(order.cost);

  // 步骤 1：统计手牌
  const playerLow = hand.filter(c => c.level === 'low').length;
  const playerMid = hand.filter(c => c.level === 'medium').length;
  const playerHigh = hand.filter(c => c.level === 'high').length;

  // 步骤 2：计算总需求和已满足数量
  let totalCostLow = costReq.anyLow;
  let totalCostMid = costReq.anyMedium;
  let totalCostHigh = costReq.anyHigh;

  // 指定菌种也消耗对应等级的手牌
  for (const spec of costReq.specifics) {
    const haveCount = hand.filter(c => c.name === spec.name).length;
    const shortage = Math.max(0, spec.count - haveCount);
    const usedFromLevel = Math.min(haveCount, spec.count);

    // 确定该菌种的等级
    const specCard = hand.find(c => c.name === spec.name);
    if (specCard) {
      if (specCard.level === 'low') totalCostLow += shortage;
      else if (specCard.level === 'medium') totalCostMid += shortage;
      else if (specCard.level === 'high') totalCostHigh += shortage;
    } else {
      // 手中没有该菌种，全部算作缺失（需要用任意牌替代）
      // 尝试从 gameData 推断等级
      const allCards = MUSHROOM_CARDS.filter(c => c.name === spec.name);
      if (allCards.length > 0) {
        if (allCards[0].level === 'low') totalCostLow += spec.count;
        else if (allCards[0].level === 'medium') totalCostMid += spec.count;
        else totalCostHigh += spec.count;
      }
    }
  }

  // 步骤 3：计算 missing 和 leftover
  let missing = 0;
  let leftover = 0;

  // 低级
  if (playerLow < totalCostLow) {
    missing += (totalCostLow - playerLow);
  } else {
    leftover += (playerLow - totalCostLow);
  }

  // 中级
  if (playerMid < totalCostMid) {
    missing += (totalCostMid - playerMid);
  } else {
    leftover += (playerMid - totalCostMid);
  }

  // 高级
  if (playerHigh < totalCostHigh) {
    missing += (totalCostHigh - playerHigh);
  } else {
    leftover += (playerHigh - totalCostHigh);
  }

  // 步骤 4：结算判定
  if (missing === 0) return true;

  // 检查阿婆馆效果
  const hasSubstitute = playerData.finishedOrders.some(o => o.effect_id === 'perm_substitute');
  if (hasSubstitute && leftover >= missing * 2) {
    return true;
  }

  return false;
}

/**
 * 扣除玩家手牌来支付订单消耗
 * 逻辑：先扣除指定菌种 → 再扣除任意等级 → 最后用剩余牌 2换1 替代
 */
function deductCost(hand, order, playerData) {
  const costReq = parseOrderCost(order.cost);
  const toRemove = new Set();
  const hasSubstitute = playerData.finishedOrders.some(o => o.effect_id === 'perm_substitute');

  // 1. 先扣除指定菌种
  for (const spec of costReq.specifics) {
    let removed = 0;
    for (let i = 0; i < hand.length && removed < spec.count; i++) {
      if (!toRemove.has(i) && hand[i].name === spec.name) {
        toRemove.add(i);
        removed++;
      }
    }
    // 如果不足且拥有 perm_substitute，用 2 张任意替代
    if (removed < spec.count && hasSubstitute) {
      const needSubstitute = (spec.count - removed) * 2;
      let substituted = 0;
      // 优先扣除低级牌
      for (let i = 0; i < hand.length && substituted < needSubstitute; i++) {
        if (!toRemove.has(i) && hand[i].level === 'low') {
          toRemove.add(i);
          substituted++;
        }
      }
      // 再扣中级
      for (let i = 0; i < hand.length && substituted < needSubstitute; i++) {
        if (!toRemove.has(i) && hand[i].level === 'medium') {
          toRemove.add(i);
          substituted++;
        }
      }
      // 最后扣高级
      for (let i = 0; i < hand.length && substituted < needSubstitute; i++) {
        if (!toRemove.has(i) && hand[i].level === 'high') {
          toRemove.add(i);
          substituted++;
        }
      }
    }
  }

  // 2. 扣除任意低级
  if (costReq.anyLow > 0) {
    let removed = 0;
    for (let i = 0; i < hand.length && removed < costReq.anyLow; i++) {
      if (!toRemove.has(i) && hand[i].level === 'low') {
        toRemove.add(i);
        removed++;
      }
    }
    // 不足且拥有 perm_substitute，用其他等级替代（2换1）
    if (removed < costReq.anyLow && hasSubstitute) {
      const needSubstitute = (costReq.anyLow - removed) * 2;
      let substituted = 0;
      for (let i = 0; i < hand.length && substituted < needSubstitute; i++) {
        if (!toRemove.has(i) && hand[i].level === 'medium') {
          toRemove.add(i);
          substituted++;
        }
      }
      for (let i = 0; i < hand.length && substituted < needSubstitute; i++) {
        if (!toRemove.has(i) && hand[i].level === 'high') {
          toRemove.add(i);
          substituted++;
        }
      }
    }
  }

  // 3. 扣除任意中级
  if (costReq.anyMedium > 0) {
    let removed = 0;
    for (let i = 0; i < hand.length && removed < costReq.anyMedium; i++) {
      if (!toRemove.has(i) && hand[i].level === 'medium') {
        toRemove.add(i);
        removed++;
      }
    }
  }

  // 4. 扣除任意高级
  if (costReq.anyHigh > 0) {
    let removed = 0;
    for (let i = 0; i < hand.length && removed < costReq.anyHigh; i++) {
      if (!toRemove.has(i) && hand[i].level === 'high') {
        toRemove.add(i);
        removed++;
      }
    }
  }

  // 从后往前删除（避免索引偏移）
  const sortedIndices = [...toRemove].sort((a, b) => b - a);
  sortedIndices.forEach(idx => {
    GameState.discardPile.push(hand.splice(idx, 1)[0]);
  });

  console.log(`[Cost] 扣除了 ${sortedIndices.length} 张牌`);
}

// ======================== 14. 回合管理 ========================

function endTurn() {
  // 游戏已结束则不再执行
  if (GameState.phase === 'game_over') return;

  GameState.turnCount++;
  GameState.currentPlayer = GameState.currentPlayer === 'A' ? 'B' : 'A';
  console.log(`[Turn] 回合 ${GameState.turnCount} → 玩家 ${GameState.currentPlayer}`);
  renderAll();

  // 回合结束时检查游戏是否结束
  checkGameEnd();
}

// ======================== 15. 长按放大 ========================

function bindLongPress(el, cardData, type) {
  let timer = null;
  let touchStartTime = 0;
  let isLongPress = false;
  const LONG_PRESS_THRESHOLD = 500; // 长按阈值 500ms
  const SHORT_PRESS_THRESHOLD = 200; // 短按阈值 200ms

  const showZoom = () => {
    isLongPress = true;
    isLongPressAction = true; // 设置全局标志位，拦截后续 click
    const content = $('#card-zoom-content');

    if (type === 'mushroom') {
      content.className = `card-zoom-content mushroom-card level-${cardData.level}`;
      content.style.width = '16rem';
      content.style.height = '22rem';
      content.style.position = 'relative';

      content.innerHTML = `
        <span style="font-size:2.5rem;font-weight:800;">${cardData.name}</span>
        <span style="position:absolute;bottom:0.5rem;right:0.5rem;font-size:1rem;opacity:0.7;">[${levelLabel(cardData.level)}]</span>
      `;
    } else {
      // 订单牌三段式放大
      content.className = `card-zoom-content order-card tier-${cardData.tier}`;
      content.style.width = '18rem';
      content.style.height = '26rem';
      content.style.padding = '0';
      content.style.overflow = 'hidden';
      content.style.display = 'flex';
      content.style.flexDirection = 'column';

      const headerBg = cardData.tier === 'street' ? '#10b981'
                     : cardData.tier === 'bistro' ? '#2563eb'
                     : '#be123c';
      const headerColor = cardData.tier === 'palace' ? '#fef3c7' : '#fff';

      const costBadges = parseCostToBadgesZoom(cardData.cost);

      content.innerHTML = `
        <!-- 卡头 -->
        <div style="padding:1rem;text-align:center;font-weight:800;letter-spacing:0.05em;background:${headerBg};color:${headerColor};font-size:1.8rem;">
          ${cardData.name}
        </div>
        <!-- 中部：需求区 -->
        <div style="flex:1;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:0.5rem;padding:1rem;background:#e2e8f0;">
          ${costBadges}
        </div>
        <!-- 底部：分数 + 描述 -->
        <div style="padding:1rem;text-align:center;background:#cbd5e1;">
          <span style="font-weight:900;font-size:2rem;color:#dc2626;">+${cardData.points}分</span>
          <div style="font-size:1rem;color:#475569;margin-top:0.5rem;line-height:1.4;">${cardData.desc || ''}</div>
        </div>
      `;
    }

    $('#card-zoom-overlay').classList.add('visible');
  };

  const hideZoom = () => $('#card-zoom-overlay').classList.remove('visible');
  const clear = () => { if (timer) { clearTimeout(timer); timer = null; } };

  // Touch events with time tracking
  el.addEventListener('touchstart', (e) => {
    touchStartTime = Date.now();
    isLongPress = false;
    timer = setTimeout(showZoom, LONG_PRESS_THRESHOLD);
  }, { passive: true });

  el.addEventListener('touchend', (e) => {
    const touchDuration = Date.now() - touchStartTime;
    clear();
    hideZoom();

    // 短按（< 200ms）：触发点击选择
    if (!isLongPress && touchDuration < SHORT_PRESS_THRESHOLD) {
      // 手动触发点击事件
      el.click();
    }
    // 长按（> 500ms）：仅放大，不触发选择
  });

  el.addEventListener('touchcancel', () => { clear(); hideZoom(); });

  // Mouse events for desktop
  el.addEventListener('mousedown', (e) => {
    touchStartTime = Date.now();
    isLongPress = false;
    timer = setTimeout(showZoom, LONG_PRESS_THRESHOLD);
  });

  el.addEventListener('mouseup', (e) => {
    const touchDuration = Date.now() - touchStartTime;
    clear();
    hideZoom();

    // 短按触发点击
    if (!isLongPress && touchDuration < SHORT_PRESS_THRESHOLD) {
      // 让原生 click 事件处理
    }
  });

  el.addEventListener('mouseleave', () => { clear(); hideZoom(); });
}

function parseCostToBadgesZoom(cost) {
  if (!cost || cost === '无消耗' || cost === '无') {
    return '<span style="font-size:1.2rem;color:#64748b;">无消耗</span>';
  }

  const badges = [];
  const lowMushrooms = ['青头菌', '大蒜', '喇叭菌', '毛头鬼伞'];
  const mediumMushrooms = ['竹荪', '干巴菌', '牛肝菌', '鸡枞'];
  const highMushrooms = ['松茸', '黑松露', '羊肚菌'];

  // 任意低级
  const anyLowMatch = cost.match(/任意低级[×x](\d+)/i);
  if (anyLowMatch) {
    const count = parseInt(anyLowMatch[1]);
    for (let i = 0; i < count; i++) {
      badges.push('<span style="background:#065f46;color:#d1fae5;font-size:1.1rem;padding:0.3rem 0.8rem;border-radius:0.5rem;font-weight:700;">低级</span>');
    }
  }

  // 任意中级
  const anyMediumMatch = cost.match(/任意中级[×x](\d+)/i);
  if (anyMediumMatch) {
    const count = parseInt(anyMediumMatch[1]);
    for (let i = 0; i < count; i++) {
      badges.push('<span style="background:#312e81;color:#e0e7ff;font-size:1.1rem;padding:0.3rem 0.8rem;border-radius:0.5rem;font-weight:700;">中级</span>');
    }
  }

  // 任意高级
  const anyHighMatch = cost.match(/任意高级[×x](\d+)/i);
  if (anyHighMatch) {
    const count = parseInt(anyHighMatch[1]);
    for (let i = 0; i < count; i++) {
      badges.push('<span style="background:#d97706;color:#451a03;font-size:1.1rem;padding:0.3rem 0.8rem;border-radius:0.5rem;font-weight:800;">高级</span>');
    }
  }

  // 指定菌种
  const specificMatches = [...cost.matchAll(/([^+×x\s]+)[×x](\d+)/gi)];
  for (const match of specificMatches) {
    const name = match[1].trim();
    const count = parseInt(match[2]);
    if (name.startsWith('任意')) continue;

    let bg = '#64748b', color = '#fff';
    if (lowMushrooms.includes(name)) { bg = '#065f46'; color = '#d1fae5'; }
    else if (mediumMushrooms.includes(name)) { bg = '#312e81'; color = '#e0e7ff'; }
    else if (highMushrooms.includes(name)) { bg = '#d97706'; color = '#451a03'; }

    for (let i = 0; i < count; i++) {
      badges.push(`<span style="background:${bg};color:${color};font-size:1.1rem;padding:0.3rem 0.8rem;border-radius:0.5rem;font-weight:700;">${name}</span>`);
    }
  }

  return badges.length > 0 ? badges.join(' ') : `<span style="font-size:1.2rem;color:#475569;">${cost}</span>`;
}

// ======================== 16. 初始化 ========================

function initGame() {
  console.log('🍄 云岭菌踪 · 初始化（效果引擎版）');

  GameState.deck = shuffle(deepClone(MUSHROOM_CARDS));
  GameState.orderDeck = shuffle(deepClone(ORDER_CARDS));
  GameState.discardPile = [];
  GameState.publicMushrooms = [];
  GameState.publicOrders = [];

  GameState.playerA = { hand: [], unfinishedOrders: [], finishedOrders: [], score: 0, activeEffects: [] };
  GameState.playerB = { hand: [], unfinishedOrders: [], finishedOrders: [], score: 0, activeEffects: [] };

  GameState.currentPlayer = Math.random() < 0.5 ? 'A' : 'B';
  GameState.turnCount = 0;
  GameState.phase = 'playing';
  GameState.specialState = null;

  // 初始公共订单 3 张
  for (let i = 0; i < 3; i++) {
    if (GameState.orderDeck.length > 0) {
      GameState.publicOrders.push(GameState.orderDeck.pop());
    }
  }

  // 绑定牌堆点击 → Action 1
  $('#mushroom-deck').addEventListener('click', () => {
    if (!GameState.action1State.active && !GameState.specialState) {
      executeAction1();
    }
  });

  // 关闭放大悬浮层
  $('#card-zoom-overlay').addEventListener('click', (e) => {
    if (e.target === $('#card-zoom-overlay')) {
      $('#card-zoom-overlay').classList.remove('visible');
    }
  });

  // 绑定重启按钮
  $('#restart-btn').addEventListener('click', () => {
    resetGame();
  });

  console.log(`🎲 玩家 ${GameState.currentPlayer} 先手`);
  renderAll();
}

document.addEventListener('DOMContentLoaded', initGame);

// ======================== 17. 终局结算系统 ========================

/**
 * 检查游戏是否结束
 * 触发条件：野生菌牌堆耗尽
 */
function checkGameEnd() {
  // 已经结束则不再触发
  if (GameState.phase === 'game_over') return false;

  // 牌堆未耗尽则继续游戏
  if (GameState.deck.length > 0) return false;

  // 牌堆耗尽，触发终局
  console.log('[Endgame] 野生菌牌堆耗尽，游戏结束！');
  GameState.phase = 'game_over';

  // 显示结算提示
  $('#turn-indicator').textContent = '🎮 游戏结束，正在结算...';
  $('#turn-indicator').classList.add('animate-pulse');

  // 禁用所有交互
  renderAll();

  // 延迟显示结算面板（让玩家看到结算提示）
  setTimeout(() => {
    showVictoryModal();
  }, 800);

  return true;
}

/**
 * 计算最终分数
 * @returns {Object} { playerA: {base, cardsBonus, ordersBonus, total}, playerB: {...} }
 */
function calculateFinalScores() {
  const result = {};

  ['A', 'B'].forEach(player => {
    const data = player === 'A' ? GameState.playerA : GameState.playerB;

    // 基础分
    const base = data.score;

    // 附加分：手牌剩余得分 (end_cards_score)
    let cardsBonus = 0;
    if (data.activeEffects.includes('end_cards_score')) {
      cardsBonus = data.hand.length; // 每张手牌 +1 分
    }

    // 附加分：订单数量加成 (end_orders_score)
    let ordersBonus = 0;
    if (data.activeEffects.includes('end_orders_score')) {
      ordersBonus = data.finishedOrders.length * 2; // 每张已完成订单 +2 分
    }

    // 最终总分
    const total = base + cardsBonus + ordersBonus;

    result[player] = { base, cardsBonus, ordersBonus, total };
  });

  return result;
}

/**
 * 显示终局结算面板
 */
function showVictoryModal() {
  const scores = calculateFinalScores();

  // 玩家 A 数据
  $('#victory-a-base').textContent = scores.A.base;
  $('#victory-a-cards').textContent = `+${scores.A.cardsBonus}`;
  $('#victory-a-orders').textContent = `+${scores.A.ordersBonus}`;
  $('#victory-a-total').textContent = scores.A.total;

  // 玩家 B 数据
  $('#victory-b-base').textContent = scores.B.base;
  $('#victory-b-cards').textContent = `+${scores.B.cardsBonus}`;
  $('#victory-b-orders').textContent = `+${scores.B.ordersBonus}`;
  $('#victory-b-total').textContent = scores.B.total;

  // 判断胜负
  const title = $('#victory-title');
  if (scores.A.total > scores.B.total) {
    title.textContent = '🏆 玩家 A 获胜！';
    title.className = 'text-4xl font-black text-center mb-8 text-emerald-400 tracking-wider';
  } else if (scores.B.total > scores.A.total) {
    title.textContent = '🏆 玩家 B 获胜！';
    title.className = 'text-4xl font-black text-center mb-8 text-rose-400 tracking-wider';
  } else {
    title.textContent = '🤝 平局！';
    title.className = 'text-4xl font-black text-center mb-8 text-yellow-400 tracking-wider';
  }

  // 显示面板
  const modal = $('#victory-modal');
  modal.style.display = 'flex';
}

/**
 * 重新开局
 */
function resetGame() {
  console.log('🔄 重新开局...');

  // 隐藏结算面板
  const modal = $('#victory-modal');
  modal.style.display = 'none';

  // 重置所有状态
  GameState.deck = shuffle(deepClone(MUSHROOM_CARDS));
  GameState.orderDeck = shuffle(deepClone(ORDER_CARDS));
  GameState.discardPile = [];
  GameState.publicMushrooms = [];
  GameState.publicOrders = [];

  GameState.playerA = { hand: [], unfinishedOrders: [], finishedOrders: [], score: 0, activeEffects: [] };
  GameState.playerB = { hand: [], unfinishedOrders: [], finishedOrders: [], score: 0, activeEffects: [] };

  GameState.currentPlayer = Math.random() < 0.5 ? 'A' : 'B';
  GameState.turnCount = 0;
  GameState.phase = 'playing';
  GameState.specialState = null;
  GameState.specialStateData = {};

  GameState.action1State = {
    active: false,
    revealedCards: [],
    pickerQueue: [],
    currentPickIndex: 0,
    drawCount: 3
  };

  // 初始公共订单 3 张
  for (let i = 0; i < 3; i++) {
    if (GameState.orderDeck.length > 0) {
      GameState.publicOrders.push(GameState.orderDeck.pop());
    }
  }

  console.log(`🎲 玩家 ${GameState.currentPlayer} 先手`);
  renderAll();
}
