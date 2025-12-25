
// 牌的大小类型
export enum CardType {
  SMALL = 'SMALL', // 小字
  BIG = 'BIG',     // 大字
}

// 单张牌 definition
export interface Card {
  id: string;
  value: number; // 1-10
  type: CardType;
  isRed: boolean; // 是否为红字 (2, 7, 10)
}

// 组合牌型 (面子)
export enum MeldType {
  SHUN = 'SHUN',       // 普通顺子
  SPECIAL_SHUN = 'SPECIAL_SHUN', // 特殊顺子
  KAN = 'KAN',         // 坎
  PENG = 'PENG',       // 碰
  SAO = 'SAO',         // 扫
  GUO_SAO = 'GUO_SAO', // 过扫
  KAI_DUO = 'KAI_DUO', // 开舵
  SAO_CHUAN = 'SAO_CHUAN', // 扫穿
  PAIR = 'PAIR',       // 将/眼
  THREE_MIXED = 'THREE_MIXED', // 大小三搭
  CHI_W_BI = 'CHI_W_BI', // 吃+比 (临时动作类型)
}

// 具体的面子结构
export interface Meld {
  type: MeldType;
  cards: Card[];
  score: number; // 该面子的胡数
  isSecret?: boolean; // 是否暗牌 (偎/提)
}

// 胡牌详情 (Moved from gameLogic to avoid circular dependency)
export interface HuDetails {
    totalHuxi: number;
    handMelds: Meld[];
    tableMelds: Meld[];
    description: string;
}

// 玩家状态
export interface Player {
  id: number;
  name: string;
  hand: Card[]; // 手牌
  ground: Meld[]; // 桌面牌 (吃碰杠扫)
  discards: Card[]; // 弃牌区
  score: number; // 当前桌面胡数
  isDealer: boolean; // 是否庄家
  avatar: string;
  chouCards: string[]; // 臭牌列表 (记录 "Value-Type" 字符串)，不可再吃
  blockedPengs: string[]; // 过碰列表 (记录 "Value-Type" 字符串)，不可再碰
}

// 单次动作记录
export interface MoveRecord {
  id: string;
  timestamp: number;
  type: 'DRAW' | 'DISCARD' | 'ACTION' | 'SYSTEM';
  playerId?: number;
  playerName?: string;
  actionType?: string;
  card?: Card;
  description: string;
  meldCards?: Card[]; // Store the specific cards used in a meld for accurate replay
}

// 历史记录
export interface GameRecord {
  id: string;
  timestamp: number;
  mode: string;
  players: { name: string, score: number, avatar: string }[];
  winnerName: string;
  winDesc: string;
  maxHuxi: number;
  huDetails?: HuDetails | null; // Detailed breakdown of the winning hand
  moves?: MoveRecord[]; // 对局全过程动作记录
  initialState?: { // Snapshot of the game start for replay
      players: Player[];
      deck: Card[];
  };
}

// 游戏阶段
export enum GamePhase {
  DEAL = 'DEAL',                   // 发牌
  PLAYER_TURN_DRAW = 'PLAYER_TURN_DRAW', // 玩家摸牌
  PLAYER_TURN_ACTION = 'PLAYER_TURN_ACTION', // 玩家响应阶段 (吃碰扫胡)
  PLAYER_TURN_DISCARD = 'PLAYER_TURN_DISCARD', // 玩家出牌阶段 (动作后必须打一张)
  AI_TURN = 'AI_TURN',             // AI 行动 (摸牌)
  AI_TURN_DISCARD = 'AI_TURN_DISCARD', // AI 出牌阶段 (吃碰后)
  GAME_OVER = 'GAME_OVER',         // 游戏结束
}

// 玩家可执行的动作
export interface Action {
  type: 'CHI' | 'PENG' | 'HU' | 'GUO' | 'SAO' | 'KAIDUO' | 'SAOCHUAN' | 'GUO_SAO';
  label: string;
  possibleMelds?: Meld[]; // 吃牌可能有多种组合
}

// 游戏房间设置
export interface GameSettings {
  minHu: number; // 起胡胡息 (默认10)
  playerCount: number; // 玩家人数 (通常为3)
  isMuted: boolean; // 是否静音
}
