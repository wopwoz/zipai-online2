import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { io, Socket } from 'socket.io-client';
import { Player, Card, GamePhase, Meld, MeldType, Action, CardType, GameSettings, GameRecord, MoveRecord, HuDetails } from './types';
import { generateDeck, DEFAULT_MIN_HU } from './constants';
import { shuffleDeck, sortHand, getMeldScore, calculateTotalHu, getPlayerActions, getActionPriority, getBestDiscard, getTingCards, getCardLabel, checkHu, calculateXing, identifyMeldType, isChongDuo, getHuDetails, getPotentialTingCards, getTingSuggestions, organizeHand, TingResult, getCardKey } from './utils/gameLogic';
import { PlayerArea } from './components/PlayerArea';
import { TableCenter } from './components/TableCenter';
import { ActionControls } from './components/ActionControls';
import { ZipaiCard } from './components/ZipaiCard';
import { soundManager } from './utils/soundManager';

interface LogEntry {
  id: number;
  time: string;
  message: string;
  type: 'draw' | 'discard' | 'action' | 'hu' | 'info';
  playerId?: number; 
}

interface XingResult {
  card: Card;
  shang: { value: number, type: CardType, isRed: boolean };
  xia: { value: number, type: CardType, isRed: boolean };
}

interface AnimatingCardState {
    card: Card;
    source: 'bottom' | 'left' | 'right';
    target: 'bottom' | 'left' | 'right';
    isHidden?: boolean;
}

type GameMode = 'vs-ai' | 'hot-seat' | 'online';

// Constants
const ACTION_NAMES: Record<string, string> = {
    [MeldType.SHUN]: '顺子',
    [MeldType.SPECIAL_SHUN]: '特殊顺',
    [MeldType.THREE_MIXED]: '大小搭',
    [MeldType.KAN]: '坎',
    [MeldType.PENG]: '碰',
    [MeldType.SAO]: '扫',
    [MeldType.GUO_SAO]: '过扫',
    [MeldType.KAI_DUO]: '开舵',
    [MeldType.SAO_CHUAN]: '扫穿',
    [MeldType.PAIR]: '将',
    [MeldType.CHI_W_BI]: '吃'
};

const getPositionName = (playerIndex: number): 'bottom' | 'left' | 'right' => {
    if (playerIndex === 0) return 'bottom';
    if (playerIndex === 1) return 'right';
    return 'left';
};

const STORAGE_KEY = 'zipai_game_records';
const SOCKET_URL = 'https://b70a95f5-52e1-4c01-9c1a-2b6bea449e80-00-h4verbst5dw6.janeway.replit.dev:5000'; 

const App: React.FC = () => {
  const [isReady, setIsReady] = useState(false); 
  const [gameMode, setGameMode] = useState<GameMode>('vs-ai');
  const [deck, setDeck] = useState<Card[]>([]);
  const [players, setPlayers] = useState<Player[]>([]);
  const [turnIndex, setTurnIndex] = useState<number>(0);
  const [activeCard, setActiveCard] = useState<Card | null>(null);
  const [phase, setPhase] = useState<GamePhase>(GamePhase.DEAL);
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [availableActions, setAvailableActions] = useState<Action[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [currentMoves, setCurrentMoves] = useState<MoveRecord[]>([]); 
  const [showRules, setShowRules] = useState(false);
  const [lastActivePlayerIndex, setLastActivePlayerIndex] = useState<number>(-1); 
  const [isSelfDraw, setIsSelfDraw] = useState<boolean>(false); 
  const [tingCards, setTingCards] = useState<TingResult[]>([]);
  const [previewTingCards, setPreviewTingCards] = useState<TingResult[]>([]);
  const [xingResult, setXingResult] = useState<XingResult | null>(null);
  const [huDetails, setHuDetails] = useState<HuDetails | null>(null);
  const [tingMap, setTingMap] = useState<Map<string, TingResult[]>>(new Map());
  const [winDesc, setWinDesc] = useState<string>('');
  const [winningCard, setWinningCard] = useState<Card | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [selectedHistoryRecord, setSelectedHistoryRecord] = useState<GameRecord | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<GameSettings>({ minHu: DEFAULT_MIN_HU, playerCount: 3, isMuted: false });
  const [isAutoPlay, setIsAutoPlay] = useState(false);
  const [actingPlayerId, setActingPlayerId] = useState<number>(0);
  const [passedPlayers, setPassedPlayers] = useState<number[]>([]);
  const [showHuAnim, setShowHuAnim] = useState(false);
  const [huPlayer, setHuPlayer] = useState<Player | null>(null);
  const [animatingCard, setAnimatingCard] = useState<AnimatingCardState | null>(null);
  const [handColumns, setHandColumns] = useState<Card[][]>([]);
  const [isManualSort, setIsManualSort] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);
  const [replayIndex, setReplayIndex] = useState(0);
  const [isPlayingReplay, setIsPlayingReplay] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState(1);
  const initialStateRef = useRef<{players: Player[], deck: Card[]} | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [roomId, setRoomId] = useState("");
  const [showLobby, setShowLobby] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const [myOnlineId, setMyOnlineId] = useState<number>(-1); 
  const [onlineStatus, setOnlineStatus] = useState("未连接");
  const [isWaitingForOpponent, setIsWaitingForOpponent] = useState(false);
  
  const logContainerRef = useRef<HTMLDivElement>(null);
  const isDangDiRef = useRef(false);
  const isProcessingDrawRef = useRef(false); 
  
  const playersRef = useRef<Player[]>([]);
  const myOnlineIdRef = useRef<number>(-1); 
  const gameModeRef = useRef<GameMode>('vs-ai');

  useEffect(() => { playersRef.current = players; }, [players]);
  useEffect(() => { gameModeRef.current = gameMode; }, [gameMode]);
  useEffect(() => { myOnlineIdRef.current = myOnlineId; }, [myOnlineId]);

  useEffect(() => { soundManager.setMuted(settings.isMuted); }, [settings.isMuted]);
  useEffect(() => { if (logContainerRef.current) logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight; }, [logs]);
  useEffect(() => {
      if (!players[0] || isReplaying) return;
      const p0 = players[0];
      const tings = getTingCards(p0, settings.minHu);
      setTingCards(tings);
      const suggestions = getTingSuggestions(p0, settings.minHu);
      setTingMap(suggestions);
  }, [players, settings.minHu, isReplaying]); 

  useEffect(() => {
      if (isReplaying) return;
      if (selectedCard && players[0]) {
          const stillInHand = players[0].hand.some(c => c && c.id === selectedCard.id);
          if (!stillInHand) { setSelectedCard(null); setPreviewTingCards([]); } 
          else if (tingMap.has(selectedCard.id)) setPreviewTingCards(tingMap.get(selectedCard.id) || []);
      }
  }, [phase, players, tingMap, isReplaying, selectedCard]);

  useEffect(() => {
      if (!players[0]) return;
      if (isReplaying) {
          const canonicalCols = organizeHand(players[0].hand);
          const currentStr = JSON.stringify(handColumns.map(c => c.map(x => x?.id)));
          const canonicalStr = JSON.stringify(canonicalCols.map(c => c.map(x => x?.id)));
          if (currentStr !== canonicalStr) setHandColumns(canonicalCols);
          return;
      }
      const p0 = players[0];
      if (isManualSort) {
          const currentHandIds = new Set(p0.hand.filter(c => c).map(c => c.id));
          const updatedCols = handColumns.map(col => col.filter(c => c && currentHandIds.has(c.id))).filter(col => col.length > 0);
          const displayedIds = new Set();
          updatedCols.forEach(col => col.forEach(c => c && displayedIds.add(c.id)));
          const newCards = p0.hand.filter(c => c && !displayedIds.has(c.id));
          if (newCards.length > 0) updatedCols.push(newCards);
          const currentStr = JSON.stringify(handColumns.map(c => c.map(x => x?.id)));
          const newStr = JSON.stringify(updatedCols.map(c => c.map(x => x?.id)));
          if (currentStr !== newStr) setHandColumns(updatedCols);
      } else {
          const canonicalCols = organizeHand(p0.hand);
          const currentStr = JSON.stringify(handColumns.map(c => c.map(x => x?.id)));
          const canonicalStr = JSON.stringify(canonicalCols.map(c => c.map(x => x?.id)));
          if (currentStr !== canonicalStr) setHandColumns(canonicalCols);
      }
  }, [players, isManualSort, handColumns, isReplaying]);

  // AI Logic Hook with Watchdog
  useEffect(() => {
      if (gameMode !== 'vs-ai' || isReplaying || phase === GamePhase.GAME_OVER) return;
      
      const currentTurn = turnIndex;
      if (currentTurn === 0 && !isAutoPlay) return; // Human turn

      let actionTaken = false;

      const timer = setTimeout(() => {
          if (phase === GamePhase.AI_TURN) {
              if (isProcessingDrawRef.current) return; 
              actionTaken = true;
              handleGenericDraw(currentTurn);
          } else if (phase === GamePhase.AI_TURN_DISCARD) {
              const aiPlayer = playersRef.current[currentTurn];
              if (aiPlayer) {
                  const cardToDiscard = getBestDiscard(aiPlayer, playersRef.current);
                  if (cardToDiscard) {
                      actionTaken = true;
                      processDiscard(currentTurn, cardToDiscard, playersRef.current);
                  }
              }
          }
      }, 1000);

      // Watchdog: If nothing happens for 4s in AI turn, force retry
      const watchdog = setTimeout(() => {
          if (actionTaken) return;
          if (phase === GamePhase.AI_TURN && !isProcessingDrawRef.current) {
              console.warn("Watchdog: Force AI Draw", currentTurn);
              handleGenericDraw(currentTurn);
          } else if (phase === GamePhase.AI_TURN_DISCARD) {
               console.warn("Watchdog: Force AI Discard", currentTurn);
               const aiPlayer = playersRef.current[currentTurn];
               if (aiPlayer) {
                   const cardToDiscard = getBestDiscard(aiPlayer, playersRef.current) || aiPlayer.hand[0];
                   if (cardToDiscard) processDiscard(currentTurn, cardToDiscard, playersRef.current);
               }
          }
      }, 4000);

      return () => { clearTimeout(timer); clearTimeout(watchdog); };
  }, [phase, turnIndex, gameMode, isReplaying, isAutoPlay]);

  const recordMove = useCallback((move: Omit<MoveRecord, 'id' | 'timestamp'>) => {
      if (isReplaying) return;
      setCurrentMoves(prev => [...prev, { ...move, id: Math.random().toString(36).substr(2, 9), timestamp: Date.now() }]);
  }, [isReplaying]);

  const s2l = useCallback((serverPid: number) => {
      const myId = myOnlineIdRef.current;
      if (myId === -1) return serverPid;
      return (serverPid - myId + 3) % 3;
  }, []);

  const getPlayerTitle = (localId: number) => {
      if (localId === 0) return '我';
      if (localId === 1) return '下家';
      return '上家';
  };

  const handleRemoteActionRef = useRef<(data: { type: string, playerId: number, payload: any }) => void>(undefined);

  useEffect(() => {
      if (gameMode !== 'online') {
          if (socket) { socket.disconnect(); setSocket(null); }
          return;
      }
      
      const newSocket = io(SOCKET_URL, { transports: ['websocket'], autoConnect: true } as any);
      
      newSocket.on('connect', () => { setIsConnected(true); setOnlineStatus('已连接服务器'); });
      newSocket.on('disconnect', () => { setIsConnected(false); setOnlineStatus('连接断开'); });
      newSocket.on('player_joined', (data) => setOnlineStatus(`等待玩家 (${data.playerCount}/3)`));
      
      newSocket.on('game_start', (data) => {
          setMyOnlineId(data.myId);
          myOnlineIdRef.current = data.myId; 
          setIsWaitingForOpponent(false);
          setIsReady(true);
          initGameOnline(data);
      });

      newSocket.on('remote_action', (data) => {
          if (handleRemoteActionRef.current) {
              handleRemoteActionRef.current(data);
          }
      });

      newSocket.on('error', (err) => { alert(err.message); if (err.message.includes('full')) setShowLobby(true); });
      
      setSocket(newSocket);
      return () => { newSocket.disconnect(); };
  }, [gameMode]);

  useEffect(() => {
      handleRemoteActionRef.current = (data: { type: string, playerId: number, payload: any }) => {
          const myId = myOnlineIdRef.current;
          const localPid = (data.playerId - myId + 3) % 3;
          const { payload } = data;
          const currentPlayers = playersRef.current;
          const player = currentPlayers[localPid];
          const playerTitle = player ? player.name : getPlayerTitle(localPid);

          switch (data.type) {
              case 'DRAW':
                  handleGenericDraw(localPid, payload.card);
                  break;
              case 'DISCARD':
                  processDiscard(localPid, payload.card, currentPlayers);
                  break;
              case 'ACTION':
                  const action: Action = { type: payload.actionType as any, label: '' };
                  const sourceLocalIdx = (payload.fromPlayerId - myId + 3) % 3;
                  executeActionForPlayer(localPid, action, payload.card, currentPlayers, sourceLocalIdx, payload.meldCards); 
                  break;
              case 'GUO':
                  addLog(`${playerTitle} 过`, 'info', localPid);
                  break;
              case 'PHASE_CHANGE':
                  const newPhase = payload.phase as GamePhase;
                  setPhase(newPhase);
                  const newTurn = (payload.turnIndex - myId + 3) % 3;
                  setTurnIndex(newTurn);
                  
                  if ((newPhase === GamePhase.PLAYER_TURN_ACTION || newPhase === GamePhase.PLAYER_TURN_DISCARD) && newTurn === 0) {
                      soundManager.play('action');
                  }
                  break;
              case 'GAME_OVER':
                  setWinDesc(payload.reason);
                  if (payload.winnerId !== undefined) {
                      const winnerLocal = (payload.winnerId - myId + 3) % 3;
                      const winner = currentPlayers[winnerLocal];
                      addLog(`${winner.name} 赢了 (${payload.reason})`, 'hu');
                  } else {
                      addLog('游戏结束: ' + payload.reason, 'info');
                  }
                  setPhase(GamePhase.GAME_OVER);
                  break;
          }
      };
  });

  const joinRoom = () => {
      if (!socket || !roomId) return;
      socket.emit('join_room', { roomId, name: '玩家' + Math.floor(Math.random()*1000) });
      setShowLobby(false);
      setIsWaitingForOpponent(true);
      setOnlineStatus('正在加入房间...');
  };

  const initGameOnline = (data: any) => {
    setLogs([]); setCurrentMoves([]); setXingResult(null); setHuDetails(null); setShowHuAnim(false); setHuPlayer(null); setAnimatingCard(null); setWinDesc(''); setWinningCard(null); setPassedPlayers([]); setActiveCard(null); setSelectedCard(null); setPreviewTingCards([]); setAvailableActions([]); setTingCards([]); setTingMap(new Map()); setIsReplaying(false); isProcessingDrawRef.current = false; isDangDiRef.current = false; setIsManualSort(false);
    
    const rotatedPlayers: Player[] = [];
    for(let i=0; i<3; i++) {
        const serverIdx = (data.myId + i) % 3;
        const rawP = data.players[serverIdx];
        
        let relativeName = '';
        if (i === 0) relativeName = '我';
        else if (i === 1) relativeName = '下家';
        else relativeName = '上家';

        const p: Player = {
            id: i, 
            name: `${relativeName}`,
            hand: sortHand(rawP.hand), 
            ground: [], discards: [], score: 0, isDealer: serverIdx === data.dealerId, avatar: rawP.id === data.myId ? '🤠' : '👤', chouCards: [], blockedPengs: []
        };
        rotatedPlayers.push(p);
    }
    setPlayers(rotatedPlayers);
    setDeck(Array(data.deckSize).fill({id:'unknown',value:0,type:'SMALL'}));
    
    let localTurn = (data.dealerId - data.myId + 3) % 3;
    setTurnIndex(localTurn);
    setLastActivePlayerIndex(-1);
    setHandColumns(organizeHand(rotatedPlayers[0].hand)); 
    addLog("对局开始！", 'info', 0);
    soundManager.play('deal');
    if (localTurn === 0) setPhase(GamePhase.PLAYER_TURN_DISCARD); else setPhase(GamePhase.AI_TURN);
  };

  const saveGameRecord = (finalPlayers: Player[], winner: Player | null, desc: string, winningDetails?: HuDetails | null) => {
      try {
          const existingRaw = localStorage.getItem(STORAGE_KEY);
          const records: GameRecord[] = existingRaw ? JSON.parse(existingRaw) : [];
          const newRecord: GameRecord = {
              id: Date.now().toString(), timestamp: Date.now(), mode: gameMode === 'online' ? '联机' : (gameMode === 'vs-ai' ? '单人' : '热座'),
              players: finalPlayers.map(p => ({ name: p.name, score: p.score, avatar: p.avatar })),
              winnerName: winner ? winner.name : '无', winDesc: desc, maxHuxi: Math.max(...finalPlayers.map(p => p.score)),
              huDetails: winningDetails || null, moves: currentMoves, initialState: initialStateRef.current || undefined
          };
          const updated = [newRecord, ...records].slice(50); 
          localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      } catch (e) { console.error('Failed to save record', e); }
  };

  const addLog = (msg: string, type: LogEntry['type'] = 'info', playerId?: number) => {
    setLogs(prev => {
        const newLog: LogEntry = { id: Date.now() + Math.random(), time: new Date().toLocaleTimeString('zh-CN', { hour12: false }).slice(0, 5), message: msg, type, playerId };
        const updated = [...prev, newLog];
        return updated.length > 40 ? updated.slice(updated.length - 40) : updated;
    });
  };

  const getPhaseText = () => {
    if (isReplaying) return `回放中 (${replayIndex}/${selectedHistoryRecord?.moves?.length || 0})`;
    if (gameMode === 'online') {
        if (isWaitingForOpponent) return "等待对手...";
        if (turnIndex === 0) return "你的回合";
        return `等待 ${getPlayerTitle(turnIndex)}...`;
    }
    const activePlayerName = players[turnIndex]?.name || '';
    if (phase === GamePhase.GAME_OVER) return '游戏结束';
    if (isAutoPlay && turnIndex === 0) return '托管中...';
    if (gameMode === 'hot-seat') {
         if (phase === GamePhase.DEAL) return '正在发牌...';
         if (phase.includes('DRAW') || phase === GamePhase.AI_TURN) return `${activePlayerName} 正在摸牌...`;
         if (phase === GamePhase.PLAYER_TURN_ACTION) return `正在等待响应...`;
         if (phase.includes('DISCARD')) return `${activePlayerName} 请出一张牌`;
    }
    switch (phase) {
      case GamePhase.DEAL: return '正在发牌...';
      case GamePhase.PLAYER_TURN_DRAW: return '正在摸牌...';
      case GamePhase.PLAYER_TURN_ACTION: return '正在等待响应...';
      case GamePhase.PLAYER_TURN_DISCARD: return '请出一张牌';
      case GamePhase.AI_TURN: return `${activePlayerName} 正在摸牌`;
      case GamePhase.AI_TURN_DISCARD: return `${activePlayerName} 正在思考出牌`;
      default: return '进行中...';
    }
  };

  const handleManualSort = () => {
      if (playersRef.current[0]) {
          const newCols = organizeHand(playersRef.current[0].hand);
          setHandColumns(newCols); setIsManualSort(false); addLog('已自动理牌', 'info', 0); soundManager.play('deal');
      }
  };

  const reorganizeToTingPattern = (tingResult: TingResult) => {
      if (!tingResult || !tingResult.handMelds || !players[0]) return;
      const p0 = players[0]; const targetCard = tingResult.card; const finalColumns: Card[][] = []; let huCardRemoved = false;
      tingResult.handMelds.forEach(meld => {
          let meldCards = [...meld.cards];
          if (!huCardRemoved) {
              const idx = meldCards.findIndex(c => c && c.value === targetCard.value && c.type === targetCard.type);
              if (idx !== -1) { meldCards.splice(idx, 1); huCardRemoved = true; }
          }
          if (meldCards.length > 0) {
              const matchedCards: Card[] = []; const tempHand = [...p0.hand];
              meldCards.forEach(mc => {
                  if (!mc) return;
                  const realIdx = tempHand.findIndex(h => h && h.value === mc.value && h.type === mc.type);
                  if (realIdx !== -1) { matchedCards.push(tempHand.splice(realIdx, 1)[0]); }
              });
              if (matchedCards.length > 0) finalColumns.push(matchedCards);
          }
      });
      setHandColumns(finalColumns); setIsManualSort(true); addLog(`已理出胡 [${getCardLabel(targetCard)}] 的听牌牌型`, 'info', 0); soundManager.play('deal');
  };

  const handleHandUpdate = (newColumns: Card[][]) => {
      if (isReplaying) return;
      setHandColumns(newColumns); setIsManualSort(true);
      const flattenedHand: Card[] = [];
      newColumns.forEach(col => flattenedHand.push(...col));
      const newPlayers = [...playersRef.current];
      newPlayers[0] = { ...newPlayers[0], hand: flattenedHand };
      setPlayers(newPlayers);
  };

  const handleNoAction = (card: Card, sourceIdx: number, isSourceSelfDraw: boolean, currentPlayers: Player[]) => {
      const nextIdx = (sourceIdx + 1) % 3;
      const newPlayers = [...currentPlayers];
      if (newPlayers[sourceIdx]) {
         newPlayers[sourceIdx] = { ...newPlayers[sourceIdx], discards: [...newPlayers[sourceIdx].discards, card] };
         setPlayers(newPlayers);
      }
      setTurnIndex(nextIdx); 
      setActiveCard(null); 
      setLastActivePlayerIndex(-1); 
      setPassedPlayers([]); 
      setAvailableActions([]); 
      isDangDiRef.current = false;
      isProcessingDrawRef.current = false;
      
      if (nextIdx === 0) {
        setPhase(GamePhase.PLAYER_TURN_DRAW); 
        if (gameMode !== 'online' && !isAutoPlay) {
             addLog('轮到你了，请摸牌', 'info', 0);
             soundManager.play('action');
        }
      } else {
        setPhase(GamePhase.AI_TURN);
      }
  };

  const executeActionForPlayer = (playerId: number, action: Action, card: Card, currentPlayers: Player[], sourcePlayerId: number, remoteMeldCards?: Card[]) => {
    const player = currentPlayers[playerId];
    if (!player) return;

    const newPlayers = [...currentPlayers];
    const newHand = [...player.hand];
    
    let meldCards: Card[] = [];
    let meldScore = 0;
    let isSecret = false;

    if (remoteMeldCards && remoteMeldCards.length > 0) {
        meldCards = remoteMeldCards;
        const cardsToRemove = meldCards.filter(c => c.id !== card.id);
        cardsToRemove.forEach(rem => {
            const idx = newHand.findIndex(h => h.value === rem.value && h.type === rem.type);
            if (idx !== -1) newHand.splice(idx, 1);
        });
    } else {
        if (action.type === 'CHI') {
             if (action.possibleMelds && action.possibleMelds.length > 0) {
                 const meld = action.possibleMelds[0]; 
                 meldCards = meld.cards;
                 const handCardsUsed = meldCards.filter(c => c.id !== card.id);
                 handCardsUsed.forEach(used => {
                     const idx = newHand.findIndex(h => h.id === used.id); 
                     if (idx !== -1) newHand.splice(idx, 1);
                     else {
                         const vIdx = newHand.findIndex(h => h.value === used.value && h.type === used.type);
                         if (vIdx !== -1) newHand.splice(vIdx, 1);
                     }
                 });
             }
        } else if (['PENG', 'SAO', 'KAN', 'KAIDUO', 'SAOCHUAN', 'GUO_SAO'].includes(action.type)) {
             const targetVal = card.value;
             const targetType = card.type;
             
             if (action.type === 'KAIDUO' || action.type === 'SAOCHUAN') {
                const groundIdx = player.ground.findIndex(m => m.cards[0].value === targetVal && m.cards[0].type === targetType);
                if (groundIdx !== -1) {
                    const oldMeld = player.ground[groundIdx];
                    newPlayers[playerId].ground.splice(groundIdx, 1); 
                    meldCards = [...oldMeld.cards, card];
                } else {
                    const kanCards = newHand.filter(c => c.value === targetVal && c.type === targetType).slice(0, 3);
                    kanCards.forEach(c => {
                        const idx = newHand.findIndex(h => h.id === c.id);
                        if (idx !== -1) newHand.splice(idx, 1);
                    });
                    meldCards = [...kanCards, card];
                }
             } else {
                 const pair = newHand.filter(c => c.value === targetVal && c.type === targetType).slice(0, 2);
                 pair.forEach(c => {
                    const idx = newHand.findIndex(h => h.id === c.id);
                    if (idx !== -1) newHand.splice(idx, 1);
                 });
                 meldCards = [...pair, card];
             }
             if (action.type === 'SAO' || action.type === 'SAOCHUAN' || action.type === 'GUO_SAO') isSecret = true;
        }
    }
    
    // Safety check: if meldCards is empty but not HU, we failed to find cards.
    // Fallback to avoid stuck state (treat as if action failed/cancelled)
    if (meldCards.length === 0 && action.type !== 'HU') {
        console.warn(`Action ${action.type} failed to find cards for player ${playerId}. Falling back to No Action.`);
        // Note: For AI this is critical. For human we might want to alert, but keeping game flow is priority.
        handleNoAction(card, sourcePlayerId, false, currentPlayers); // Treat as Pass
        setAvailableActions([]);
        setActingPlayerId(-1);
        return;
    }

    if (meldCards.length > 0) {
        const tempMeld: Meld = { type: action.type as MeldType, cards: meldCards, score: 0 };
        meldScore = getMeldScore(tempMeld);
        
        const finalMeld: Meld = { type: action.type as MeldType, cards: meldCards, score: meldScore, isSecret };
        newPlayers[playerId] = { ...newPlayers[playerId], hand: newHand, ground: [...newPlayers[playerId].ground, finalMeld] };
        
        setPlayers(newPlayers);
        setActiveCard(null); 
        
        addLog(`${player.name} ${ACTION_NAMES[action.type] || action.type} ${getCardLabel(card)}`, 'action', playerId);
        soundManager.play('action');
        
        recordMove({
            type: 'ACTION',
            playerId,
            playerName: player.name,
            actionType: action.type,
            card: card,
            description: `${ACTION_NAMES[action.type]}`,
            meldCards: meldCards
        });

        if (action.type === 'HU') {
             setWinDesc('胡牌');
             setPhase(GamePhase.GAME_OVER);
        } else {
             setTurnIndex(playerId);
             if (playerId === 0) setPhase(GamePhase.PLAYER_TURN_DISCARD); else setPhase(GamePhase.AI_TURN_DISCARD);
        }
    } else {
        if (action.type === 'HU') {
             setWinDesc('胡牌');
             const huDetailsVal = getHuDetails(player, card, sourcePlayerId === playerId, false); 
             setHuDetails(huDetailsVal);
             setHuPlayer(player);
             setShowHuAnim(true);
             setPhase(GamePhase.GAME_OVER);
             saveGameRecord(currentPlayers, player, '胡牌', huDetailsVal);
        }
    }
    setAvailableActions([]);
    setActingPlayerId(-1);
  };

  const checkDrawStageTwo = (card: Card, drawerIdx: number, currentPlayers: Player[]) => {
      const nextIdx = (drawerIdx + 1) % 3; const nextPlayer = currentPlayers[nextIdx];
      let pActions = getPlayerActions(nextPlayer, card, drawerIdx, false, 3, settings.minHu);
      pActions = pActions.filter(a => a.type === 'CHI' || a.type === 'HU');
      
      if (pActions.length === 0) { handleNoAction(card, drawerIdx, true, currentPlayers); return; }
      
      setPhase(GamePhase.PLAYER_TURN_ACTION);
      const isHumanAction = gameMode === 'hot-seat' ? true : (nextIdx === 0 && !isAutoPlay);
      const isOnlineHuman = gameMode === 'online' && nextIdx === 0;
      
      if (isHumanAction || isOnlineHuman) {
          setAvailableActions([...pActions, { type: 'GUO', label: '过' }]); setActingPlayerId(nextIdx);
          addLog(`${nextPlayer.name} 请响应 (上家弃吃)`, 'info', nextIdx);
          soundManager.play('action');
      } else {
          if (gameMode !== 'online') {
            const action = pActions[0];
            addLog(`${nextPlayer.name} ${isAutoPlay && nextIdx === 0 ? '(托管)' : ''} 选择了 ${action.label} (接吃)`, 'action', nextIdx);
            setTimeout(() => { executeActionForPlayer(nextIdx, action, card, playersRef.current, drawerIdx); }, 800);
          }
      }
  };

  const handlePassAction = (card: Card, sourceIdx: number, isSelfDraw: boolean) => {
      if (gameMode === 'online') {
          socket?.emit('action', { type: 'GUO' });
          setAvailableActions([]);
          return;
      }

      if (isSelfDraw && sourceIdx === lastActivePlayerIndex) {
          addLog(`${players[sourceIdx].name} 选择了 过`, 'info', sourceIdx);
          checkDrawStageTwo(card, sourceIdx, playersRef.current);
      } else {
          handleNoAction(card, sourceIdx, isSelfDraw, playersRef.current);
      }
  };

  const checkGlobalReactions = (
      card: Card, 
      sourceIdx: number, 
      isSourceSelfDraw: boolean, 
      currentPlayers: Player[],
      excludePlayerIds: number[] = []
    ) => {
    
    try {
        if (gameMode === 'online') {
            const myPlayer = currentPlayers[0];
            let myActions = getPlayerActions(myPlayer, card, sourceIdx, isSourceSelfDraw, 3, settings.minHu);
            if (isDangDiRef.current) {
                myActions = myActions.filter(a => a.type === 'HU');
            }
            if (myActions.length > 0) {
                setAvailableActions([...myActions, { type: 'GUO', label: '过' }]);
                setActingPlayerId(0);
                soundManager.play('action');
            } else {
                setAvailableActions([]);
                if (actingPlayerId === 0) setActingPlayerId(-1);
            }
            return;
        }

        if (isSourceSelfDraw) {
            const interruptActions: { playerId: number, action: Action, priority: number }[] = [];
            currentPlayers.forEach(p => {
                 const acts = getPlayerActions(p, card, sourceIdx, isSourceSelfDraw, 3, settings.minHu);
                 acts.filter(a => a.type === 'HU').forEach(a => interruptActions.push({ playerId: p.id, action: a, priority: 100 }));
            });
            currentPlayers.forEach(p => {
                if (p.id === sourceIdx) return;
                const acts = getPlayerActions(p, card, sourceIdx, isSourceSelfDraw, 3, settings.minHu);
                acts.filter(a => a.type === 'PENG' || a.type === 'KAIDUO').forEach(a => interruptActions.push({ playerId: p.id, action: a, priority: 90 }));
            });
            const drawer = currentPlayers[sourceIdx];
            const drawerActs = getPlayerActions(drawer, card, sourceIdx, isSourceSelfDraw, 3, settings.minHu);
            drawerActs.filter(a => ['SAO', 'SAOCHUAN', 'GUO_SAO', 'TI'].includes(a.type)).forEach(a => interruptActions.push({ playerId: sourceIdx, action: a, priority: 95 }));

            if (interruptActions.length > 0) {
                interruptActions.sort((a, b) => b.priority - a.priority);
                const best = interruptActions[0];
                setPhase(GamePhase.PLAYER_TURN_ACTION);
                const isHuman = gameMode === 'hot-seat' ? true : (best.playerId === 0 && !isAutoPlay);
                if (isHuman) {
                     const p = currentPlayers[best.playerId];
                     const acts = getPlayerActions(p, card, sourceIdx, isSourceSelfDraw, 3, settings.minHu);
                     const isMandatory = ['SAO', 'SAOCHUAN', 'GUO_SAO'].includes(best.action.type);
                     const hasHu = acts.some(a => a.type === 'HU');
                     setAvailableActions(acts);
                     if (!isMandatory || hasHu) { setAvailableActions([...acts, { type: 'GUO', label: '过' }]); }
                     setActingPlayerId(best.playerId);
                } else {
                     addLog(`${currentPlayers[best.playerId].name} 响应 ${best.action.label}`, 'action', best.playerId);
                     setTimeout(() => executeActionForPlayer(best.playerId, best.action, card, playersRef.current, sourceIdx), 800);
                }
                return;
            }
            const drawerEat = drawerActs.filter(a => a.type === 'CHI');
            if (drawerEat.length > 0) {
                 setPhase(GamePhase.PLAYER_TURN_ACTION);
                 const isHuman = gameMode === 'hot-seat' ? true : (sourceIdx === 0 && !isAutoPlay);
                 if (isHuman) {
                     setAvailableActions([...drawerEat, { type: 'GUO', label: '过' }]); setActingPlayerId(sourceIdx);
                 } else {
                    addLog(`${drawer.name} 选择了 ${drawerEat[0].label}`, 'action', sourceIdx);
                    setTimeout(() => executeActionForPlayer(sourceIdx, drawerEat[0], card, playersRef.current, sourceIdx), 800);
                 }
                 return;
            }
            checkDrawStageTwo(card, sourceIdx, currentPlayers);
            return;
        }

        let allPotentialActions: { playerId: number, action: Action, priority: number }[] = [];
        currentPlayers.forEach(p => {
            if (!p) return;
            if (excludePlayerIds.includes(p.id)) return;
            let pActions = getPlayerActions(p, card, sourceIdx, isSourceSelfDraw, currentPlayers.length, settings.minHu);
            if (isDangDiRef.current) pActions = pActions.filter(a => a.type === 'HU');
            pActions.forEach(a => {
                let priority = getActionPriority(a.type);
                allPotentialActions.push({ playerId: p.id, action: a, priority });
            });
        });
        allPotentialActions.sort((a, b) => b.priority - a.priority);
        
        if (allPotentialActions.length === 0) { 
            handleNoAction(card, sourceIdx, isSourceSelfDraw, currentPlayers); 
            return; 
        }
        
        setPhase(GamePhase.PLAYER_TURN_ACTION);
        const bestMove = allPotentialActions[0];
        const isHumanAction = gameMode === 'hot-seat' ? true : (bestMove.playerId === 0 && !isAutoPlay);
        
        if (isHumanAction) {
            if (currentPlayers[bestMove.playerId]) {
                const actions = getPlayerActions(currentPlayers[bestMove.playerId], card, sourceIdx, isSourceSelfDraw, 3, settings.minHu);
                let finalActions = actions;
                if (isDangDiRef.current) finalActions = actions.filter(a => a.type === 'HU');
                
                if (finalActions.length > 0) {
                    setAvailableActions([...finalActions, { type: 'GUO', label: '过' }]); 
                    setActingPlayerId(bestMove.playerId);
                } else { 
                    handleNoAction(card, sourceIdx, isSourceSelfDraw, currentPlayers); 
                }
            }
        } else {
            const aiPlayer = currentPlayers[bestMove.playerId];
            if (aiPlayer) {
               addLog(`${aiPlayer.name} ${isAutoPlay && bestMove.playerId === 0 ? '(托管)' : ''} 选择了 ${bestMove.action.label}`, 'action', bestMove.playerId);
               setTimeout(() => { executeActionForPlayer(bestMove.playerId, bestMove.action, card, playersRef.current, sourceIdx); }, 800);
            }
        }
    } catch (e) {
        console.error("Global Reaction Error:", e);
        // Fallback to ensure game continues even on error
        handleNoAction(card, sourceIdx, isSourceSelfDraw, currentPlayers);
    }
  };

  const processDiscard = (playerId: number, card: Card, currentPlayers: Player[]) => {
      if (!card || !card.id) return; 
      const player = currentPlayers[playerId];
      const newPlayers = [...currentPlayers];
      
      let newHand = player.hand.filter(c => c && c.id !== card.id);
      
      if (gameModeRef.current === 'online' && playerId !== 0 && newHand.length === player.hand.length) {
          newHand.pop(); 
      }

      newPlayers[playerId] = { ...player, hand: newHand };
      setPlayers(newPlayers);
      
      setActiveCard(card);
      setLastActivePlayerIndex(playerId); 
      setPassedPlayers([playerId]); 
      setIsSelfDraw(false);
      setPhase(GamePhase.PLAYER_TURN_ACTION); 
      
      addLog(`${player.name} 打出了 ${card.value}${card.type === CardType.BIG ? '大' : '小'}`, 'discard', playerId);
      soundManager.play('discard');
      
      recordMove({
          type: 'DISCARD',
          playerId,
          playerName: player.name,
          card: card,
          description: `打出了 ${getCardLabel(card)}`
      });

      setSelectedCard(null);
      setPreviewTingCards([]); 
      setAvailableActions([]); 

      setTimeout(() => checkGlobalReactions(card, playerId, false, newPlayers, [playerId]), 600);
  };

  const handleGenericDraw = useCallback((playerIndex: number, overrideCard?: Card) => {
    if (phase === GamePhase.GAME_OVER || (isProcessingDrawRef.current && !overrideCard) || isReplaying) return;
    isProcessingDrawRef.current = true;
    const latestDeck = deck;
    const latestPlayers = playersRef.current;
    
    if (latestDeck.length === 0 && !overrideCard) {
        addLog("黄庄！", 'info');
        setWinDesc('黄庄');
        setPhase(GamePhase.GAME_OVER);
        isProcessingDrawRef.current = false;
        return;
    }

    const drawnCard = overrideCard || latestDeck[0];
    if (!overrideCard) {
        const newDeck = latestDeck.slice(1);
        setDeck(newDeck);
    }
    
    const drawer = latestPlayers[playerIndex];
    if (!drawer) { isProcessingDrawRef.current = false; return; }

    setActiveCard(drawnCard);
    setLastActivePlayerIndex(playerIndex);
    setIsSelfDraw(true);
    setPassedPlayers([]); 
    addLog(`${drawer.name} 摸到了 ${drawnCard.value}${drawnCard.type === CardType.BIG ? '大' : '小'}`, 'draw', playerIndex);
    soundManager.play('draw');
    
    recordMove({
        type: 'DRAW',
        playerId: playerIndex,
        playerName: drawer.name,
        card: drawnCard,
        description: `摸到了 ${getCardLabel(drawnCard)}`
    });

    setPhase(GamePhase.PLAYER_TURN_ACTION);
    
    setTimeout(() => {
        try {
            checkGlobalReactions(drawnCard, playerIndex, true, latestPlayers);
        } finally {
            isProcessingDrawRef.current = false;
        }
    }, 500);
    
  }, [deck, phase, settings.minHu, recordMove, isReplaying]); 

  // Render return
  if (!isReady && !showLobby) {
      return (
          <div className="w-full h-screen bg-[#1e1e1e] flex flex-col items-center justify-center text-white">
              <h1 className="text-3xl font-bold mb-8">字牌游戏 (跑胡子)</h1>
              <div className="flex gap-4">
                  <button onClick={() => { setIsReady(true); setGameMode('vs-ai'); }} className="px-6 py-3 bg-yellow-600 rounded hover:bg-yellow-500">单人 vs AI</button>
                  <button onClick={() => { setShowLobby(true); setGameMode('online'); }} className="px-6 py-3 bg-blue-600 rounded hover:bg-blue-500">联机对战</button>
              </div>
          </div>
      );
  }

  if (showLobby) {
       return (
          <div className="w-full h-screen bg-[#1e1e1e] flex flex-col items-center justify-center text-white gap-4">
              <h2 className="text-2xl">联机大厅</h2>
              <input value={roomId} onChange={e => setRoomId(e.target.value)} placeholder="输入房间号 (如 1001)" className="text-black px-4 py-2 rounded" />
              <button onClick={joinRoom} className="px-6 py-2 bg-green-600 rounded">加入房间</button>
              <button onClick={() => setShowLobby(false)} className="text-gray-400 underline">返回</button>
          </div>
       );
  }

  return (
    <div className="w-full h-screen bg-[#1a0f0f] relative overflow-hidden flex flex-col" onClick={() => soundManager.unlock()}>
      {/* Top Info Bar */}
      <div className="absolute top-0 left-0 right-0 p-2 flex justify-between items-center z-50 text-white/50 text-xs pointer-events-none">
          <div>{onlineStatus}</div>
          <div>{getPhaseText()}</div>
      </div>

      {/* Game Table Area */}
      <div className="flex-1 relative flex flex-col justify-between p-2 md:p-4">
          {/* Top Player (Left/Right logic is mostly visual, here assume 3 players fixed positions) */}
          <div className="absolute top-[10%] left-[10%]">
              {players[2] && <PlayerArea player={players[2]} position="left" isActive={turnIndex === 2} />}
          </div>
          <div className="absolute top-[10%] right-[10%]">
              {players[1] && <PlayerArea player={players[1]} position="right" isActive={turnIndex === 1} />}
          </div>

          {/* Center Table */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 md:w-64 md:h-64 z-30">
             <TableCenter 
                remainingCards={deck.length} 
                activeCard={activeCard} 
                canDraw={turnIndex === 0 && phase.includes('DRAW')} 
                lastActivePlayerIndex={lastActivePlayerIndex}
                isSelfDraw={isSelfDraw}
                onDraw={() => handleGenericDraw(0)} // Pass handleGenericDraw
             />
          </div>

          {/* Bottom Player (Self) */}
          <div className="mt-auto self-center w-full max-w-4xl">
              {players[0] && (
                <PlayerArea 
                    player={players[0]} 
                    position="bottom" 
                    isActive={turnIndex === 0} 
                    onCardClick={(c) => { 
                        if (phase === GamePhase.PLAYER_TURN_DISCARD && turnIndex === 0) {
                             if (gameMode === 'online') {
                                 socket?.emit('action', { type: 'DISCARD', card: c });
                             } else {
                                 processDiscard(0, c, players);
                             }
                        }
                    }}
                    selectedCard={selectedCard}
                    handColumns={handColumns}
                    onHandUpdate={handleHandUpdate}
                    activeCard={activeCard}
                    isDraw={isSelfDraw}
                    tingMap={tingMap}
                    interactive={!isReplaying}
                />
              )}
          </div>
      </div>

      {/* Controls Overlay */}
      {availableActions.length > 0 && actingPlayerId === 0 && (
          <ActionControls 
             actions={availableActions} 
             onAction={(action) => {
                 if (gameMode === 'online') {
                     socket?.emit('action', { type: action.type, meldCards: action.possibleMelds?.[0]?.cards }); 
                     setAvailableActions([]);
                 } else {
                     if (action.type === 'GUO') {
                         handlePassAction(activeCard!, lastActivePlayerIndex, isSelfDraw);
                     } else {
                         executeActionForPlayer(0, action, activeCard!, players, lastActivePlayerIndex);
                     }
                 }
             }}
          />
      )}

      {/* Logs Overlay */}
      <div ref={logContainerRef} className="absolute bottom-32 left-2 w-48 h-32 overflow-y-auto bg-black/30 text-white/70 text-[10px] p-2 rounded pointer-events-none">
          {logs.map(log => (
              <div key={log.id} className="mb-0.5">
                  <span className="text-yellow-500">[{log.time}]</span> {log.message}
              </div>
          ))}
      </div>
    </div>
  );
};

export default App;