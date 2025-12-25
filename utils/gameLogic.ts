
import { Card, CardType, Meld, MeldType, Player, Action } from '../types';
import { RED_VALUES, DEFAULT_MIN_HU } from '../constants';

// --- 类型定义 ---

export interface TingResult {
    card: Card;
    huxi: number;
    huType?: string;
    meldName?: string; // Completed meld description
    handMelds?: Meld[]; // 胡牌时的手牌组合，用于理牌提示
}

interface CoreMeld {
    type: string;
    cards: number[];
    huxi: number;
    name?: string;
}

interface SolverResult {
    success: boolean;
    melds: CoreMeld[];
}

export interface HuDetails {
    totalHuxi: number;
    handMelds: Meld[];
    tableMelds: Meld[];
    description: string;
}

interface HuResult {
    canHu: boolean;
    totalHuxi: number;
    handMelds: CoreMeld[];
    tableMelds: CoreMeld[];
    description: string;
}

// --- 基础转换与辅助 ---

const ActionType = {
    SelfDraw: 'SelfDraw',
    OpponentDiscard: 'OpponentDiscard'
};

const cardToNum = (c: Card): number => c.value + (c.type === CardType.BIG ? 10 : 0);

// 获取卡牌唯一标识 (用于臭牌检查)
export const getCardKey = (c: Card): string => `${c.value}-${c.type}`;

// 生成临时卡牌用于计算
const numToCard = (n: number): Card => ({
    id: `temp-${n}-${Math.random().toString(36).substr(2, 9)}`,
    value: n > 10 ? n - 10 : n,
    type: n > 10 ? CardType.BIG : CardType.SMALL,
    isRed: [2, 7, 10].includes(n > 10 ? n - 10 : n)
});

export const shuffleDeck = (deck: Card[]): Card[] => {
  const newDeck = [...deck];
  for (let i = newDeck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newDeck[i], newDeck[j]] = [newDeck[j], newDeck[i]];
  }
  return newDeck;
};

export const sortHand = (hand: Card[]): Card[] => {
  return [...hand].sort((a, b) => {
    if (a.value !== b.value) return a.value - b.value;
    if (a.type !== b.type) return a.type === CardType.BIG ? -1 : 1;
    return 0;
  });
};

export const getCardLabel = (card: Card): string => {
  if (card.type === CardType.SMALL) {
    const labels = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
    return labels[card.value - 1];
  } else {
    const labels = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾'];
    return labels[card.value - 1];
  }
};

export const getMeldScore = (meld: Meld): number => {
  const isBig = meld.cards[0].type === CardType.BIG;
  switch (meld.type) {
    case MeldType.PENG: return isBig ? 3 : 1;
    case MeldType.KAN:
    case MeldType.SAO:
    case MeldType.GUO_SAO: return isBig ? 6 : 3;
    case MeldType.KAI_DUO: return isBig ? 9 : 6;
    case MeldType.SAO_CHUAN: return isBig ? 12 : 9;
    case MeldType.SPECIAL_SHUN: return isBig ? 6 : 3;
    default: return 0;
  }
};

export const calculateTotalHu = (melds: Meld[]): number => {
  return melds.reduce((acc, meld) => acc + getMeldScore(meld), 0);
};

export const getActionPriority = (type: string): number => {
  switch (type) {
    case 'HU': return 100;
    case 'SAOCHUAN': return 90;
    case 'KAIDUO': return 85;
    case 'GUO_SAO': return 82; // 优先于扫
    case 'SAO': return 80;
    case 'PENG': return 60;
    case 'CHI': return 40;
    default: return 0;
  }
};

// --- 核心胡牌算法 (Backtracking Solver) ---

const getVal = (c: number) => c > 10 ? c - 10 : c;
const isBig = (c: number) => c > 10;

const getCounts = (cards: number[]) => {
    const counts = new Array(21).fill(0);
    cards.forEach(c => counts[c]++);
    return counts;
};

// 计算胡息 - 桌面牌
const calculateTableMeldHuxi = (type: string, cards: number[]) => {
    const c = cards[0];
    const isBigCard = isBig(c);

    switch (type) {
        case 'Ti': return isBigCard ? 12 : 9;
        case 'Pao': return isBigCard ? 9 : 6;
        case 'Wei': return isBigCard ? 6 : 3;
        case 'Peng': return isBigCard ? 3 : 1;
        case 'Chi':
            const sorted = [...cards].sort((a, b) => a - b);
            const [c1, c2, c3] = sorted;
            const v1 = getVal(c1);
            const v2 = getVal(c2);
            const v3 = getVal(c3);
            const allSameSize = (isBig(c1) === isBig(c2)) && (isBig(c2) === isBig(c3));

            if (allSameSize) {
                // 1-2-3 或 2-7-10
                if (v1 === 1 && v2 === 2 && v3 === 3) return isBig(c1) ? 6 : 3;
                if (v1 === 2 && v2 === 7 && v3 === 10) return isBig(c1) ? 6 : 3;
            }
            return 0;
        default: return 0;
    }
};

// 计算胡息 - 手牌组合
const calculateHandMeldHuxi = (meldType: string, cards: number[], action: string, isIncomingMeld: boolean) => {
    const c = cards[0];
    const isBigCard = isBig(c);

    if (meldType === 'Eye') return 0;

    if (meldType === 'Quad') {
        if (isIncomingMeld) {
            if (action === ActionType.SelfDraw) return isBigCard ? 12 : 9; // 提
            return isBigCard ? 9 : 6; // 跑
        }
        return isBigCard ? 12 : 9; // 手牌提
    }

    if (meldType === 'Triplet') {
        if (isIncomingMeld) {
            if (action === ActionType.SelfDraw) return isBigCard ? 6 : 3; // 偎
            return isBigCard ? 3 : 1; // 碰
        }
        return isBigCard ? 6 : 3; // 手牌坎(算偎)
    }

    if (meldType === 'Sequence') {
        const sorted = [...cards].sort((a, b) => a - b);
        const [c1, c2, c3] = sorted;
        const v1 = getVal(c1);
        const v2 = getVal(c2);
        const v3 = getVal(c3);
        const allSameSize = (isBig(c1) === isBig(c2)) && (isBig(c2) === isBig(c3));

        if (allSameSize) {
            if (v1 === 1 && v2 === 2 && v3 === 3) return isBig(c1) ? 6 : 3;
            if (v1 === 2 && v2 === 7 && v3 === 10) return isBig(c1) ? 6 : 3;
        }
        return 0;
    }
    return 0;
};

// 严格牌检测 (手中的坎/提不能拆)
const getStrictMap = (hand: number[], actionCard: number, action: string) => {
    const strictMap = new Array(21).fill(false);
    const handCounts = getCounts(hand);

    for (let i = 1; i <= 20; i++) {
        if (handCounts[i] === 4) {
            strictMap[i] = true;
        } else if (handCounts[i] === 3) {
            strictMap[i] = true;
        } else if (handCounts[i] === 2 && actionCard === i && action === ActionType.SelfDraw) {
            strictMap[i] = true; // 扫/偎 视为严格牌，不可拆
        }
    }
    return strictMap;
};

// 递归求解
function solveHand(
    counts: number[], 
    currentMelds: CoreMeld[], 
    foundEye: boolean, 
    needEye: boolean, 
    incomingCard: number | null, 
    action: string, 
    strictMap: boolean[]
): SolverResult {
    let first = -1;
    for (let i = 1; i <= 20; i++) {
        if (counts[i] > 0) {
            first = i;
            break;
        }
    }

    // 基准情况：所有牌都分配完毕
    if (first === -1) {
        if (needEye && !foundEye) return { success: false, melds: [] };
        return { success: true, melds: currentMelds };
    }

    const v = getVal(first);
    const isBigFirst = isBig(first);
    const usesIncoming = (cards: number[]) => incomingCard !== null && cards.includes(incomingCard);
    const isForbiddenInSequence = (c: number) => strictMap[c];

    // 1. 强制提/跑
    if (counts[first] === 4) {
        counts[first] -= 4;
        const cards = [first, first, first, first];
        const isIncoming = usesIncoming(cards);
        let name = '提';
        if (isIncoming) name = action === ActionType.SelfDraw ? '提' : '跑';
        
        const meld = { type: 'Quad', cards, huxi: calculateHandMeldHuxi('Quad', cards, action, isIncoming), name };
        const res = solveHand(counts, [...currentMelds, meld], foundEye, needEye, incomingCard, action, strictMap);
        
        if (res.success) {
            counts[first] += 4;
            return res;
        }

        // FALLBACK: 拆跑
        if (isIncoming && action === ActionType.OpponentDiscard) {
            counts[first] += 4; 
            counts[first] -= 3; 
            
            const tripletMeld = { 
                type: 'Triplet', 
                cards: [first, first, first], 
                huxi: calculateHandMeldHuxi('Triplet', [first, first, first], action, false), 
                name: '坎' 
            };
            
            const newStrictMap = [...strictMap];
            newStrictMap[first] = false;

            const resSplit = solveHand(counts, [...currentMelds, tripletMeld], foundEye, needEye, incomingCard, action, newStrictMap);
            
            counts[first] += 3;
            if (resSplit.success) return resSplit;
        }
        
        if (!isIncoming) counts[first] += 4;
        return { success: false, melds: [] };
    }

    // 2. 坎/碰/偎
    if (counts[first] === 3) {
        const isStrict = strictMap[first];
        counts[first] -= 3;
        const cards = [first, first, first];
        const isIncoming = usesIncoming(cards);
        let name = '坎';
        if (isIncoming) name = action === ActionType.SelfDraw ? '偎' : '碰';

        const meld = { type: 'Triplet', cards, huxi: calculateHandMeldHuxi('Triplet', cards, action, isIncoming), name };
        const res = solveHand(counts, [...currentMelds, meld], foundEye, needEye, incomingCard, action, strictMap);
        counts[first] += 3;

        if (isStrict) return res; 
        if (res.success) return res;
    }

    // 3. 顺子 (1-2-3 或 普通连续)
    if (first <= 8 || (first >= 11 && first <= 18)) {
        const c1 = first;
        const c2 = first + 1;
        const c3 = first + 2;
        if (!isForbiddenInSequence(c2) && !isForbiddenInSequence(c3)) {
            if (counts[c2] > 0 && counts[c3] > 0) {
                counts[c1]--; counts[c2]--; counts[c3]--;
                const cards = [c1, c2, c3];
                const isIncoming = usesIncoming(cards);
                const meld = { type: 'Sequence', cards, huxi: calculateHandMeldHuxi('Sequence', cards, action, isIncoming), name: isIncoming ? '吃' : '顺' };
                const res = solveHand(counts, [...currentMelds, meld], foundEye, needEye, incomingCard, action, strictMap);
                if (res.success) return res;
                counts[c1]++; counts[c2]++; counts[c3]++;
            }
        }
    }

    // 3b. 二七十
    if (v === 2) {
        const c2 = first;
        const c7 = isBigFirst ? 17 : 7;
        const c10 = isBigFirst ? 20 : 10;
        if (!isForbiddenInSequence(c7) && !isForbiddenInSequence(c10)) {
            if (counts[c7] > 0 && counts[c10] > 0) {
                counts[c2]--; counts[c7]--; counts[c10]--;
                const cards = [c2, c7, c10];
                const isIncoming = usesIncoming(cards);
                const meld = { type: 'Sequence', cards, huxi: calculateHandMeldHuxi('Sequence', cards, action, isIncoming), name: isIncoming ? '吃' : '二七十' };
                const res = solveHand(counts, [...currentMelds, meld], foundEye, needEye, incomingCard, action, strictMap);
                if (res.success) return res;
                counts[c2]++; counts[c7]++; counts[c10]++;
            }
        }
    }

    // 3c. 大小搭配 (绞牌)
    const otherVersion = isBigFirst ? first - 10 : first + 10;
    // 2同 + 1异
    if (counts[first] >= 2 && counts[otherVersion] >= 1 && !isForbiddenInSequence(otherVersion)) {
        counts[first] -= 2; counts[otherVersion] -= 1;
        const cards = [first, first, otherVersion];
        const isIncoming = usesIncoming(cards);
        const meld = { type: 'Sequence', cards, huxi: 0, name: isIncoming ? '吃' : '大小' };
        const res = solveHand(counts, [...currentMelds, meld], foundEye, needEye, incomingCard, action, strictMap);
        if (res.success) return res;
        counts[first] += 2; counts[otherVersion] += 1;
    }
    // 1同 + 2异
    if (counts[first] >= 1 && counts[otherVersion] >= 2 && !isForbiddenInSequence(otherVersion)) {
        counts[first] -= 1; counts[otherVersion] -= 2;
        const cards = [first, otherVersion, otherVersion];
        const isIncoming = usesIncoming(cards);
        const meld = { type: 'Sequence', cards, huxi: 0, name: isIncoming ? '吃' : '大小' };
        const res = solveHand(counts, [...currentMelds, meld], foundEye, needEye, incomingCard, action, strictMap);
        if (res.success) return res;
        counts[first] += 1; counts[otherVersion] += 2;
    }

    // 4. 将牌 (Eye) - Only if needEye is true
    if (needEye && !foundEye && counts[first] >= 2) {
        counts[first] -= 2;
        const cards = [first, first];
        const meld = { type: 'Eye', cards, huxi: 0, name: '将' };
        const res = solveHand(counts, [...currentMelds, meld], true, needEye, incomingCard, action, strictMap);
        if (res.success) return res;
        counts[first] += 2;
    }

    return { success: false, melds: [] };
}

const checkHuCore = (hand: number[], tableMelds: CoreMeld[], actionCard: number, action: string, isFromDeck: boolean): HuResult => {
    let currentTableMelds = tableMelds.map(m => ({ ...m, cards: [...m.cards] }));
    let promoted = false;
    let effectiveHand = [...hand]; 
    
    // Check Wei -> Ti/Pao
    const weiIndex = currentTableMelds.findIndex(m => m.type === 'Wei' && m.cards[0] === actionCard);
    if (weiIndex !== -1) {
        promoted = true;
        const meld = currentTableMelds[weiIndex];
        meld.cards.push(actionCard);
        if (action === ActionType.SelfDraw) {
            meld.type = 'Ti'; meld.name = '提';
        } else {
            meld.type = 'Pao'; meld.name = '跑';
        }
        meld.huxi = calculateTableMeldHuxi(meld.type, meld.cards);
    }

    // Check Peng -> Pao (SelfDraw OR Any card from Deck)
    if (!promoted) {
        const pengIndex = currentTableMelds.findIndex(m => m.type === 'Peng' && m.cards[0] === actionCard);
        if (pengIndex !== -1) {
             if (action === ActionType.SelfDraw || isFromDeck) {
                 promoted = true;
                 const meld = currentTableMelds[pengIndex];
                 meld.cards.push(actionCard);
                 meld.type = 'Pao';
                 meld.name = '跑';
                 meld.huxi = calculateTableMeldHuxi('Pao', meld.cards);
             }
        }
    }

    let incomingCardForSolver: number | null = null;
    if (!promoted) {
        effectiveHand.push(actionCard);
        incomingCardForSolver = actionCard;
    }

    const strictMap = getStrictMap(hand, promoted ? -1 : actionCard, action);
    const handCounts = getCounts(effectiveHand);
    const totalCards = effectiveHand.length + currentTableMelds.reduce((sum, m) => sum + m.cards.length, 0);

    const handTiCount = handCounts.filter(c => c === 4).length;
    const tableTiCount = currentTableMelds.filter(m => m.type === 'Ti' || m.type === 'Pao').length;
    const totalTi = handTiCount + tableTiCount;

    let needEye = true;
    let ruleDescription = "";
    
    const remainder = totalCards % 3;
    const targetRemainderWithEye = (totalTi + 2) % 3;
    const targetRemainderNoEye = (totalTi) % 3;

    if (remainder === targetRemainderWithEye) {
         needEye = true;
         ruleDescription = `胡牌 (Ti:${totalTi})`;
    } else if (remainder === targetRemainderNoEye) {
         needEye = false;
         ruleDescription = `胡牌 (无将, Ti:${totalTi})`;
    } else {
         return { canHu: false, totalHuxi: 0, handMelds: [], tableMelds: [], description: `牌数不符 (Ti:${totalTi} Cards:${totalCards})` };
    }

    const tableHuxi = currentTableMelds.reduce((sum, m) => sum + m.huxi, 0);
    const result = solveHand(handCounts, [], false, needEye, incomingCardForSolver, action, strictMap);

    if (result.success) {
        const handHuxi = result.melds.reduce((sum, m) => sum + m.huxi, 0);
        return {
            canHu: true,
            totalHuxi: tableHuxi + handHuxi,
            handMelds: result.melds,
            tableMelds: currentTableMelds,
            description: ruleDescription
        };
    }

    return { canHu: false, totalHuxi: 0, handMelds: [], tableMelds: [], description: "无法胡牌" };
};

// --- 数据转换辅助 ---

const mapMeldToCore = (meld: Meld): CoreMeld => {
    let type = 'Chi';
    switch (meld.type) {
        case MeldType.PENG: type = 'Peng'; break;
        case MeldType.SAO: type = 'Wei'; break;
        case MeldType.KAN: type = 'Wei'; break; 
        case MeldType.SAO_CHUAN: type = 'Ti'; break;
        case MeldType.KAI_DUO: type = 'Pao'; break;
        case MeldType.SHUN: 
        case MeldType.SPECIAL_SHUN: 
        case MeldType.THREE_MIXED: type = 'Chi'; break;
        default: type = 'Chi';
    }
    return {
        type,
        cards: meld.cards.map(cardToNum),
        huxi: getMeldScore(meld)
    };
};

const coreMeldToMeld = (core: CoreMeld): Meld => {
    const cards = core.cards.map(numToCard);
    let type = MeldType.SHUN;
    switch(core.type) {
        case 'Ti': type = MeldType.SAO_CHUAN; break; 
        case 'Pao': type = MeldType.KAI_DUO; break;
        case 'Wei': type = MeldType.SAO; break;
        case 'Peng': type = MeldType.PENG; break;
        case 'Chi': type = MeldType.SHUN; break; 
        case 'Quad': type = MeldType.SAO_CHUAN; break; 
        case 'Triplet': type = MeldType.KAN; break;
        case 'Sequence': type = MeldType.SHUN; break; 
        case 'Eye': type = MeldType.PAIR; break;
    }
    return { type, cards, score: core.huxi };
};

// --- 下比逻辑辅助 ---

const isStrictCard = (card: Card, strictMap: boolean[]): boolean => {
    const idx = cardToNum(card);
    return strictMap[idx];
};

const findBiOptions = (pool: Card[], card: Card, strictMap: boolean[]): { cards: Card[], desc: string }[] => {
    const { type, value } = card;
    const options: { cards: Card[], desc: string }[] = [];

    const find = (t: CardType, v: number) => 
        pool.find(c => c.type === t && c.value === v && !isStrictCard(c, strictMap));

    // 1. Sequence
    const seqs = [
        [value - 2, value - 1],
        [value - 1, value + 1],
        [value + 1, value + 2]
    ];
    for (const [v1, v2] of seqs) {
        if (v1 >= 1 && v1 <= 10 && v2 >= 1 && v2 <= 10) {
            const c1 = find(type, v1);
            const c2 = find(type, v2);
            if (c1 && c2) {
                options.push({ cards: [c1, c2], desc: `${v1}-${v2}` });
            }
        }
    }

    // 2. 2-7-10
    if ([2, 7, 10].includes(value)) {
        const others = [2, 7, 10].filter(v => v !== value);
        const c1 = find(type, others[0]);
        const c2 = find(type, others[1]);
        if (c1 && c2) {
             options.push({ cards: [c1, c2], desc: "2-7-10" });
        }
    }

    // 3. Mixed (Size) - Need 2 of other type
    const otherType = type === CardType.SMALL ? CardType.BIG : CardType.SMALL;
    const otherMatches = pool.filter(c => c.type === otherType && c.value === value && !isStrictCard(c, strictMap));
    
    if (otherMatches.length >= 2) {
        options.push({ cards: [otherMatches[0], otherMatches[1]], desc: `大小${value}` });
    }

    return options;
};

// Find ALL possible solutions, not just the first valid one.
const findAllBiSolutions = (
    copiesToMatch: Card[],
    pool: Card[],
    strictMap: boolean[]
): Card[][] => {
    
    if (copiesToMatch.length === 0) {
        return [[]]; // Base case
    }

    const currentCopy = copiesToMatch[0];
    const remainingCopies = copiesToMatch.slice(1);
    const options = findBiOptions(pool, currentCopy, strictMap);
    
    const allSolutions: Card[][] = [];

    for (const option of options) {
        const optionCardIds = new Set(option.cards.map(c => c.id));
        const newPool = pool.filter(c => !optionCardIds.has(c.id));

        const subSolutions = findAllBiSolutions(remainingCopies, newPool, strictMap);
        
        for (const subSol of subSolutions) {
            allSolutions.push([...option.cards, ...subSol]);
        }
    }

    return allSolutions;
};

// --- 外部接口 ---

// 1. 理牌逻辑：智能理牌
export const organizeHand = (hand: Card[]): Card[][] => {
    const pool = sortHand([...hand]);
    const columns: Card[][] = [];

    const findAndRemove = (predicate: (c: Card) => boolean, count: number): Card[] => {
        const found: Card[] = [];
        let i = 0;
        while(i < pool.length && found.length < count) {
            if(predicate(pool[i])) {
                found.push(pool[i]);
                pool.splice(i, 1);
            } else {
                i++;
            }
        }
        if (found.length < count) {
            pool.push(...found);
            pool.sort((a, b) => {
                if (a.value !== b.value) return a.value - b.value;
                return a.type === CardType.BIG ? -1 : 1;
            });
            return [];
        }
        return found;
    };

    const has = (val: number, type: CardType, count: number = 1): boolean => {
         return pool.filter(c => c.value === val && c.type === type).length >= count;
    };

    // 1. 提/四张
    for (let i = 1; i <= 10; i++) {
        [CardType.BIG, CardType.SMALL].forEach(type => {
            const quads = findAndRemove(c => c.value === i && c.type === type, 4);
            if (quads.length > 0) columns.push(quads);
        });
    }

    // 2. 坎 (3张)
    for (let i = 1; i <= 10; i++) {
        [CardType.BIG, CardType.SMALL].forEach(type => {
            const trips = findAndRemove(c => c.value === i && c.type === type, 3);
            if (trips.length > 0) columns.push(trips);
        });
    }

    // 3. 特殊顺子 (2-7-10)
    [CardType.BIG, CardType.SMALL].forEach(type => {
        while (has(2, type) && has(7, type) && has(10, type)) {
             const c2 = findAndRemove(c => c.value === 2 && c.type === type, 1);
             const c7 = findAndRemove(c => c.value === 7 && c.type === type, 1);
             const c10 = findAndRemove(c => c.value === 10 && c.type === type, 1);
             columns.push([...c2, ...c7, ...c10]);
        }
    });

    // 4. 特殊顺子 (1-2-3)
    [CardType.BIG, CardType.SMALL].forEach(type => {
        while (has(1, type) && has(2, type) && has(3, type)) {
             const c1 = findAndRemove(c => c.value === 1 && c.type === type, 1);
             const c2 = findAndRemove(c => c.value === 2 && c.type === type, 1);
             const c3 = findAndRemove(c => c.value === 3 && c.type === type, 1);
             columns.push([...c1, ...c2, ...c3]);
        }
    });
    
    // 5. 普通顺子
    for (let v = 1; v <= 8; v++) {
        [CardType.BIG, CardType.SMALL].forEach(type => {
            while (has(v, type) && has(v+1, type) && has(v+2, type)) {
                 const c1 = findAndRemove(c => c.value === v && c.type === type, 1);
                 const c2 = findAndRemove(c => c.value === v+1 && c.type === type, 1);
                 const c3 = findAndRemove(c => c.value === v+2 && c.type === type, 1);
                 columns.push([...c1, ...c2, ...c3]);
            }
        });
    }

    // 6. 对子
    for (let i = 1; i <= 10; i++) {
        [CardType.BIG, CardType.SMALL].forEach(type => {
            const pairs = findAndRemove(c => c.value === i && c.type === type, 2);
            if (pairs.length > 0) columns.push(pairs);
        });
    }
    
    // 7. 剩余牌
    while (pool.length > 0) {
        const c = pool[0];
        const same = findAndRemove(x => x.value === c.value && x.type === c.type, 4); 
        if (same.length > 0) {
            columns.push(same);
        } else {
             columns.push([pool.shift()!]);
        }
    }
    
    columns.sort((colA, colB) => {
        const a = colA[0];
        const b = colB[0];
        if (a.value !== b.value) return a.value - b.value;
        return a.type === CardType.BIG ? -1 : 1;
    });

    return columns;
};

// 2. 胡牌详情
export const getHuDetails = (player: Player, activeCard: Card | null, isSelfDraw: boolean, isFromDeck: boolean = false): HuDetails | null => {
    const handNums = player.hand.map(cardToNum);
    const tableMelds = player.ground.map(mapMeldToCore);

    let coreResult: HuResult = { canHu: false, totalHuxi: 0, handMelds: [], tableMelds: [], description: '' };

    if (!activeCard) {
        const strictMap = getStrictMap(handNums, -1, 'None');
        const handCounts = getCounts(handNums);
        const totalCards = handNums.length + tableMelds.reduce((sum, m) => sum + m.cards.length, 0);
        
        const handTiCount = handCounts.filter(c => c === 4).length;
        const tableTiCount = tableMelds.filter(m => m.type === 'Ti' || m.type === 'Pao').length;
        const totalTi = handTiCount + tableTiCount;
        
        const remainder = totalCards % 3;
        const targetWithEye = (totalTi + 2) % 3;
        const targetNoEye = totalTi % 3;

        let needEye = true;
        let desc = '胡牌';
        if (remainder === targetWithEye) needEye = true;
        else if (remainder === targetNoEye) { needEye = false; desc = '胡牌 (无将)'; }
        else return null;
        
        const res = solveHand(handCounts, [], false, needEye, null, 'None', strictMap);
        if (res.success) {
            const handHuxi = res.melds.reduce((sum, m) => sum + m.huxi, 0);
            const tableHuxi = tableMelds.reduce((sum, m) => sum + m.huxi, 0);
            coreResult = {
                canHu: true,
                totalHuxi: handHuxi + tableHuxi,
                handMelds: res.melds,
                tableMelds: tableMelds,
                description: desc 
            };
        }
    } else {
        const actionCardNum = cardToNum(activeCard);
        const actionStr = isSelfDraw ? ActionType.SelfDraw : ActionType.OpponentDiscard;
        coreResult = checkHuCore(handNums, tableMelds, actionCardNum, actionStr, isFromDeck);
    }

    if (coreResult.canHu) {
        return {
            totalHuxi: coreResult.totalHuxi,
            handMelds: coreResult.handMelds.map(coreMeldToMeld),
            tableMelds: coreResult.tableMelds.map(coreMeldToMeld),
            description: coreResult.description
        };
    }
    return null;
};

// 3. 胡牌分数
export const checkHu = (player: Player, activeCard: Card | null, isSelfDraw: boolean, isFromDeck: boolean = false, minHu: number = DEFAULT_MIN_HU): number => {
    const details = getHuDetails(player, activeCard, isSelfDraw, isFromDeck);
    if (details && details.totalHuxi >= minHu) { 
        return details.totalHuxi;
    }
    return 0;
};

// 4. 听牌列表 (带胡数和面子列表)
export const getTingCards = (player: Player, minHu: number = DEFAULT_MIN_HU): TingResult[] => {
    const results: TingResult[] = [];
    const handNums = player.hand.map(cardToNum);
    const tableMelds = player.ground.map(mapMeldToCore);

    for (let i = 1; i <= 20; i++) {
        const res = checkHuCore(handNums, tableMelds, i, ActionType.SelfDraw, true);
        
        if (res.canHu && res.totalHuxi >= minHu) {
            let winningMeldName = "未知组合";
            const promotedTableMeld = res.tableMelds.find(m => m.cards.includes(i) && (m.type === 'Ti' || m.type === 'Pao'));
            if (promotedTableMeld) {
                winningMeldName = promotedTableMeld.name || promotedTableMeld.type;
            } else {
                const matchingMeld = res.handMelds.find(m => m.cards.includes(i));
                if (matchingMeld) {
                    const cardLabel = getCardLabel(numToCard(i));
                    if (matchingMeld.type === 'Eye') winningMeldName = `作将 ${cardLabel}`;
                    else if (matchingMeld.type === 'Quad') winningMeldName = `${matchingMeld.name || '提'} ${cardLabel}`;
                    else if (matchingMeld.type === 'Triplet') winningMeldName = `${matchingMeld.name || '碰'} ${cardLabel}`;
                    else if (matchingMeld.type === 'Sequence') {
                        const sorted = [...matchingMeld.cards].sort((a,b) => a-b);
                        const labels = sorted.map(n => getCardLabel(numToCard(n)));
                        winningMeldName = `${matchingMeld.name || '吃'} ${labels.join('-')}`;
                    } else {
                        winningMeldName = matchingMeld.name || matchingMeld.type;
                    }
                }
            }

            results.push({
                card: numToCard(i),
                huxi: res.totalHuxi,
                huType: res.description,
                meldName: winningMeldName,
                handMelds: res.handMelds.map(coreMeldToMeld)
            });
        }
    }

    results.sort((a, b) => {
        const valA = cardToNum(a.card);
        const valB = cardToNum(b.card);
        return valA - valB;
    });

    return results;
};

// 5. 潜在听牌 (打出某张后的听牌)
export const getPotentialTingCards = (player: Player, discardCard: Card, minHu: number = DEFAULT_MIN_HU): TingResult[] => {
    const remainingHand = player.hand.filter(c => c.id !== discardCard.id);
    const tempPlayer = { ...player, hand: remainingHand };
    return getTingCards(tempPlayer, minHu);
};

// 6. 听牌建议
export const getTingSuggestions = (player: Player, minHu: number = DEFAULT_MIN_HU): Map<string, TingResult[]> => {
    const suggestions = new Map<string, TingResult[]>();
    const processedTypes = new Set<string>();

    for (const card of player.hand) {
        const typeKey = `${card.value}-${card.type}`;
        if (processedTypes.has(typeKey)) continue;

        const winningCards = getPotentialTingCards(player, card, minHu);
        
        if (winningCards.length > 0) {
             player.hand.forEach(c => {
                 if (c.value === card.value && c.type === card.type) {
                     suggestions.set(c.id, winningCards);
                 }
             });
        }
        processedTypes.add(typeKey);
    }
    return suggestions;
};

// 7. 重舵判断
export const isChongDuo = (player: Player): boolean => {
    const handNums = player.hand.map(cardToNum);
    const handCounts = getCounts(handNums);
    const handTiCount = handCounts.filter(c => c === 4).length;
    
    const tableTiCount = player.ground.filter(m => 
        m.type === MeldType.SAO_CHUAN || 
        m.type === MeldType.KAI_DUO
    ).length;

    return (handTiCount + tableTiCount) >= 2;
};

// 8. 识别面子类型
export const identifyMeldType = (cards: Card[]): MeldType => {
    if (cards.length !== 3) return MeldType.SHUN;
    const s = sortHand(cards);
    const c1 = s[0], c2 = s[1], c3 = s[2];
    
    if (c1.value === c2.value && c2.value === c3.value && c1.type === c2.type && c2.type === c3.type) {
        return MeldType.KAN; 
    }
    if (c1.value === c2.value && c2.value === c3.value) {
        return MeldType.THREE_MIXED;
    }
    if (c1.value === 1 && c2.value === 2 && c3.value === 3 && c1.type === c2.type && c2.type === c3.type) {
        return MeldType.SPECIAL_SHUN;
    }
    if (c1.value === 2 && c2.value === 7 && c3.value === 10 && c1.type === c2.type && c2.type === c3.type) {
        return MeldType.SPECIAL_SHUN;
    }
    return MeldType.SHUN;
};

// 9. 计算醒牌
export const calculateXing = (card: Card) => {
    const val = card.value;
    const type = card.type;
    const isBig = type === CardType.BIG;
    
    let prevVal = val - 1;
    if (prevVal < 1) prevVal = 10;
    
    let nextVal = val + 1;
    if (nextVal > 10) nextVal = 1;
    
    const shang = { value: prevVal, type: isBig ? CardType.BIG : CardType.SMALL, isRed: [2,7,10].includes(prevVal) };
    const xia = { value: nextVal, type: isBig ? CardType.BIG : CardType.SMALL, isRed: [2,7,10].includes(nextVal) };
    
    return { shang, xia };
};

// 10. AI出牌
export const getBestDiscard = (player: Player, allPlayers: Player[]): Card | null => {
    if (player.hand.length === 0) return null;
    
    const hand = sortHand([...player.hand]);
    const counts = new Map<string, number>();
    hand.forEach(c => {
        const k = `${c.value}-${c.type}`;
        counts.set(k, (counts.get(k) || 0) + 1);
    });

    const singles = hand.filter(c => counts.get(`${c.value}-${c.type}`) === 1);
    if (singles.length > 0) {
        for (const s of singles) {
            const neighbors = hand.filter(c => c.type === s.type && Math.abs(c.value - s.value) <= 2 && c !== s);
            if (neighbors.length === 0) return s;
        }
        return singles[0];
    }
    
    return hand[0];
};

// 11. 获取吃牌组合
const getCombinationsForCard = (handCards: Card[], target: Card, checkBi: boolean = true): Meld[] => {
    const handNums = handCards.map(cardToNum);
    const strictMap = getStrictMap(handNums, -1, 'None');

    const isStrict = (c: Card) => {
        const idx = cardToNum(c);
        return strictMap[idx];
    };

    const basicMelds: Meld[] = [];
    const tVal = target.value;
    const tType = target.type;
    
    const find = (v: number, t: CardType) => handCards.find(c => c.value === v && c.type === t && !isStrict(c));
    
    const addedKeys = new Set<string>();
    const add = (cards: Card[], type: MeldType) => {
        const sorted = sortHand(cards);
        const key = sorted.map(c => `${c.value}${c.type}`).join(',');
        if (!addedKeys.has(key)) {
            addedKeys.add(key);
            basicMelds.push({ type, cards: sorted, score: 0 });
        }
    };

    const seqs = [[tVal-2, tVal-1], [tVal-1, tVal+1], [tVal+1, tVal+2]];
    seqs.forEach(([v1, v2]) => {
        if (v1 >= 1 && v1 <= 10 && v2 >= 1 && v2 <= 10) {
            const c1 = find(v1, tType);
            const c2 = find(v2, tType);
            if (c1 && c2) {
                const isSpec = (sortHand([target, c1, c2])[0].value === 1 && sortHand([target, c1, c2])[1].value === 2);
                add([target, c1, c2], isSpec ? MeldType.SPECIAL_SHUN : MeldType.SHUN);
            }
        }
    });

    if (RED_VALUES.includes(tVal)) {
        const needed = [2, 7, 10].filter(v => v !== tVal);
        const c1 = find(needed[0], tType);
        const c2 = find(needed[1], tType);
        if (c1 && c2) {
             add([target, c1, c2], MeldType.SPECIAL_SHUN);
        }
    }

    const otherType = tType === CardType.BIG ? CardType.SMALL : CardType.BIG;
    const others = handCards.filter(c => c.value === tVal && c.type === otherType && !isStrict(c));
    
    if (others.length >= 2) {
         add([target, others[0], others[1]], MeldType.THREE_MIXED);
    }
    const sames = handCards.filter(c => c.value === tVal && c.type === tType && !isStrict(c)); 
    if (sames.length >= 1 && others.length >= 1) {
         add([target, sames[0], others[0]], MeldType.THREE_MIXED);
    }

    if (!checkBi) return basicMelds;

    const finalMelds: Meld[] = [];

    for (const meld of basicMelds) {
         const usedIds = new Set(meld.cards.filter(c => c.id !== target.id).map(c => c.id));
         const remainingHand = handCards.filter(c => !usedIds.has(c.id));
         const copies = remainingHand.filter(c => c.value === target.value && c.type === target.type);
         
         if (copies.length === 0) {
             finalMelds.push(meld);
         } else {
             const pool = remainingHand.filter(c => c.type !== target.type || c.value !== target.value);
             const solutions = findAllBiSolutions(copies, pool, strictMap);
             if (solutions.length > 0) {
                 for (const sol of solutions) {
                     const allBiCards = [...copies, ...sol];
                     const combinedCards = [...meld.cards, ...allBiCards];
                     finalMelds.push({
                         type: MeldType.CHI_W_BI,
                         cards: combinedCards, 
                         score: 0
                     });
                 }
             }
         }
    }

    const uniqueMelds: Meld[] = [];
    const seenKeys = new Set<string>();
    for (const m of finalMelds) {
        const sorted = sortHand(m.cards);
        const key = sorted.map(c => `${c.value}${c.type}`).join(',');
        if (!seenKeys.has(key)) {
            seenKeys.add(key);
            uniqueMelds.push(m);
        }
    }
    return uniqueMelds;
};

// 12. 玩家动作
export const getPlayerActions = (
    player: Player, 
    activeCard: Card | null, 
    sourceIdx: number, 
    isSelfDraw: boolean, 
    totalPlayers: number,
    minHu: number = DEFAULT_MIN_HU
): Action[] => {
    const actions: Action[] = [];
    
    if (activeCard) {
        const isHuSelf = (player.id === sourceIdx && isSelfDraw);
        const huScore = checkHu(player, activeCard, isHuSelf, isSelfDraw, minHu);
        if (huScore >= minHu) {
            actions.push({ type: 'HU', label: `胡 ${huScore}胡` });
        }
    } else {
        const huScore = checkHu(player, null, true, true, minHu);
        if (huScore >= minHu) {
             actions.push({ type: 'HU', label: `胡 ${huScore}胡` });
        }
    }

    if (!activeCard) return actions;

    const handCount = player.hand.filter(c => c.value === activeCard.value && c.type === activeCard.type).length;
    const isSelf = player.id === sourceIdx;
    const cardKey = getCardKey(activeCard);
    
    // 臭牌检查 (Strict Chou Pai Rules: Blocks Chi)
    // 臭牌 (Missed Chi) 严禁吃
    const isChouCard = player.chouCards.includes(cardKey) || player.discards.some(d => getCardKey(d) === cardKey);
    // 过碰 (Missed Peng) 严禁碰
    const isBlockedPeng = player.blockedPengs.includes(cardKey);

    const groundMeld = player.ground.find(m => m.cards[0].value === activeCard.value && m.cards[0].type === activeCard.type && (m.type === MeldType.PENG || m.type === MeldType.SAO));
    if (groundMeld) {
        if (isSelfDraw) {
             if (isSelf) {
                 if (groundMeld.type === MeldType.SAO) actions.push({ type: 'SAOCHUAN', label: '扫穿' });
                 else actions.push({ type: 'KAIDUO', label: '开舵' });
             } else {
                 actions.push({ type: 'KAIDUO', label: '开舵' });
             }
        }
    }

    if (handCount === 3) {
        if (isSelf && isSelfDraw) actions.push({ type: 'SAOCHUAN', label: '扫穿' });
        else actions.push({ type: 'KAIDUO', label: '开舵' });
    }
    else if (handCount === 2) {
        if (isSelf && isSelfDraw) {
            // Self-draw Sao is mandatory, even if Chou (usually Sao/Ti cleans chou, but logic varies. Assuming mandatory overrides Chou)
            // 过扫一般只出现在臭牌或特殊策略，这里暂且如果臭牌允许过扫
            if (isChouCard) {
                actions.push({ type: 'GUO_SAO', label: '过扫' });
            } else {
                actions.push({ type: 'SAO', label: '扫' });
            }
        }
        else if (!isSelf && !isBlockedPeng) {
            // Cannot Peng a Blocked Peng Card
            actions.push({ type: 'PENG', label: '碰' });
        }
    }

    const mandatoryTypes = ['SAO', 'SAOCHUAN', 'KAIDUO', 'GUO_SAO'];
    if (actions.some(a => mandatoryTypes.includes(a.type))) {
         if (actions.some(a => a.type === 'HU')) {
             return actions.filter(a => mandatoryTypes.includes(a.type) || a.type === 'HU');
         }
         return actions.filter(a => mandatoryTypes.includes(a.type));
    }

    const upperIdx = (player.id - 1 + totalPlayers) % totalPlayers;
    
    // Eating Rules:
    // 1. If Self Draw, can Eat (Drawer only).
    // 2. If Discard from Upper House, can Eat.
    // 3. If Drawn by Upper House but passed (Stage 2), it behaves like a discard from Upper House, can Eat.
    const isMySelfDraw = (player.id === sourceIdx) && isSelfDraw;
    const isFromUpper = sourceIdx === upperIdx;
    
    // 核心修改：如果是摸牌的第一阶段(isSelfDraw=true)，下家不能吃，必须等摸牌者过(进入Phase2)
    // 只有在【自己摸】或者【非自摸且来自上家】(即打出或Phase2) 时才能吃
    const canChi = isMySelfDraw || (!isSelfDraw && isFromUpper);
    
    // 臭牌（放弃过吃）不能再吃
    // 2024-Update: PENG 不应该屏蔽 CHI，若同时存在则由玩家选择
    if (canChi && !isChouCard && !actions.some(a => a.type === 'SAO' || a.type === 'GUO_SAO')) { 
        const possibleMelds = getCombinationsForCard(player.hand, activeCard);
        if (possibleMelds.length > 0) {
            actions.push({ type: 'CHI', label: '吃', possibleMelds });
        }
    }
    return actions;
};
