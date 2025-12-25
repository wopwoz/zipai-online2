
import { Card, CardType } from './types';

// 中文数字定义
export const CHINESE_NUMS_SMALL = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
export const CHINESE_NUMS_BIG = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾'];

// 红字: 二, 七, 十 (大小写均为红字)
export const RED_VALUES = [2, 7, 10];

// 生成一副完整的字牌 (80张)
export const generateDeck = (): Card[] => {
  const deck: Card[] = [];
  
  // 每种牌4张
  for (let i = 0; i < 4; i++) {
    // 小写 1-10
    for (let v = 1; v <= 10; v++) {
      deck.push({
        id: `s-${v}-${i}`,
        value: v,
        type: CardType.SMALL,
        isRed: RED_VALUES.includes(v),
      });
    }
    // 大写 1-10
    for (let v = 1; v <= 10; v++) {
      deck.push({
        id: `b-${v}-${i}`,
        value: v,
        type: CardType.BIG,
        isRed: RED_VALUES.includes(v),
      });
    }
  }
  return deck;
};

export const TOTAL_CARDS = 80;
export const DEFAULT_MIN_HU = 10; // 默认起胡胡数
