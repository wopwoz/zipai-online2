
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');

// --- 配置 ---
const PORT = process.env.PORT || 3000;
const app = express();
app.use(cors());

const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin: "*", 
        methods: ["GET", "POST"]
    },
    pingTimeout: 60000,
    pingInterval: 25000
});

// --- 游戏常量定义 ---
const CardType = { SMALL: 'SMALL', BIG: 'BIG' };
const RED_VALUES = [2, 7, 10];

// --- 内存数据存储 ---
const rooms = new Map();

// --- 辅助函数 ---

function generateDeck() {
    const deck = [];
    for (let i = 0; i < 4; i++) {
        for (let v = 1; v <= 10; v++) {
            deck.push({ id: `s-${v}-${i}-${uuidv4()}`, value: v, type: CardType.SMALL, isRed: RED_VALUES.includes(v) });
            deck.push({ id: `b-${v}-${i}-${uuidv4()}`, value: v, type: CardType.BIG, isRed: RED_VALUES.includes(v) });
        }
    }
    return deck;
}

function shuffleDeck(deck) {
    const newDeck = [...deck];
    for (let i = newDeck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [newDeck[i], newDeck[j]] = [newDeck[j], newDeck[i]];
    }
    return newDeck;
}

function sortHand(hand) {
    return [...hand].sort((a, b) => {
        if (a.value !== b.value) return a.value - b.value;
        if (a.type !== b.type) return a.type === CardType.BIG ? -1 : 1;
        return 0;
    });
}

function getMaskedRoomState(room, targetPlayerId) {
    return {
        id: room.id,
        status: room.status,
        dealerId: room.dealerId,
        turnIndex: room.turnIndex,
        activeCard: room.activeCard,
        isSelfDraw: room.isSelfDraw,
        lastActivePlayerId: room.lastActivePlayerId,
        deckSize: room.deck.length,
        phase: room.phase,
        players: room.players.map(p => {
            if (p.id === targetPlayerId) {
                return p;
            } else {
                return {
                    ...p,
                    hand: p.hand.map(() => ({ id: 'unknown', value: 0, type: 'SMALL' })),
                    handCount: p.hand.length
                };
            }
        })
    };
}

function findRoomBySocketId(socketId) {
    for (const room of rooms.values()) {
        const player = room.players.find(p => p.socketId === socketId);
        if (player) return { room, player };
    }
    return { room: null, player: null };
}

// --- Socket.io 逻辑 ---

io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    socket.on('join_room', ({ roomId, name }) => {
        const existing = findRoomBySocketId(socket.id);
        if (existing.room) {
            socket.leave(existing.room.id);
        }

        let room = rooms.get(roomId);
        if (!room) {
            room = {
                id: roomId,
                players: [],
                deck: [],
                turnIndex: 0,
                dealerId: 0,
                status: 'WAITING',
                phase: 'DEAL',
                activeCard: null,
                lastActivePlayerId: -1,
                isSelfDraw: false,
                passRecord: new Set(),
                actionHistory: [],
                createdAt: Date.now()
            };
            rooms.set(roomId, room);
        }

        const reconnectedPlayer = room.players.find(p => p.name === name);
        if (reconnectedPlayer) {
            reconnectedPlayer.socketId = socket.id;
            reconnectedPlayer.isConnected = true;
            socket.join(roomId);
            socket.emit('game_sync', getMaskedRoomState(room, reconnectedPlayer.id));
            console.log(`Player ${name} reconnected to room ${roomId}`);
            return;
        }

        if (room.players.length >= 3) {
            socket.emit('error', { message: '房间已满' });
            return;
        }

        if (room.status === 'PLAYING') {
            socket.emit('error', { message: '游戏进行中，无法加入' });
            return;
        }

        const newPlayer = {
            id: room.players.length,
            socketId: socket.id,
            name: name || `Guest ${room.players.length + 1}`,
            hand: [],
            ground: [],
            discards: [],
            score: 0,
            chouCards: [],
            blockedPengs: [],
            isConnected: true
        };

        room.players.push(newPlayer);
        socket.join(roomId);

        io.to(roomId).emit('player_joined', { playerCount: room.players.length });
        
        if (room.players.length === 3) {
            initGame(room);
        }
    });

    socket.on('action', (payload) => {
        const { room, player } = findRoomBySocketId(socket.id);
        if (!room || !player) return;

        try {
            handleGameAction(room, player, payload);
        } catch (e) {
            console.error("Action Error:", e);
            socket.emit('error', { message: '操作处理失败' });
        }
    });

    socket.on('disconnect', () => {
        const { room, player } = findRoomBySocketId(socket.id);
        if (room && player) {
            player.isConnected = false;
            console.log(`Player ${player.name} disconnected from room ${room.id}`);
            if (room.players.every(p => !p.isConnected)) {
                setTimeout(() => {
                    if (room.players.every(p => !p.isConnected)) {
                        rooms.delete(room.id);
                    }
                }, 60000);
            }
        }
    });
});

// --- 核心游戏逻辑 ---

function initGame(room) {
    room.status = 'PLAYING';
    room.deck = shuffleDeck(generateDeck());
    room.activeCard = null;
    room.isSelfDraw = false;
    room.passRecord.clear();
    room.actionHistory = [];
    
    if (room.dealerId === undefined) room.dealerId = 0;
    
    room.turnIndex = room.dealerId;
    room.lastActivePlayerId = room.dealerId;

    const p0 = room.players[0];
    const p1 = room.players[1];
    const p2 = room.players[2];

    room.players.forEach(p => {
        p.hand = [];
        p.ground = [];
        p.discards = [];
        p.score = 0;
        p.chouCards = [];
        p.blockedPengs = [];
    });

    p0.hand = sortHand(room.deck.splice(0, 21));
    p1.hand = sortHand(room.deck.splice(0, 20));
    p2.hand = sortHand(room.deck.splice(0, 20));

    room.players.forEach(p => {
        io.to(p.socketId).emit('game_start', {
            myId: p.id,
            deckSize: room.deck.length,
            dealerId: room.dealerId,
            players: getMaskedRoomState(room, p.id).players
        });
    });

    setPhase(room, 'PLAYER_TURN_DISCARD', room.dealerId);
}

function handleGameAction(room, player, action) {
    const type = action.type;
    const card = action.card;

    // 1. 出牌 (DISCARD)
    if (type === 'DISCARD') {
        if (room.turnIndex !== player.id) return;
        
        const handIdx = player.hand.findIndex(c => c.id === card.id);
        if (handIdx === -1) return;

        const playedCard = player.hand.splice(handIdx, 1)[0];
        room.activeCard = playedCard;
        room.lastActivePlayerId = player.id;
        room.isSelfDraw = false;
        room.passRecord.clear();

        // Broadcast DISCARD action first so clients see the card fly out
        broadcastAction(room, 'DISCARD', player.id, { card: playedCard });

        // Then set phase, ensuring context is clear
        const nextId = (player.id + 1) % 3;
        setPhase(room, 'PLAYER_TURN_ACTION', nextId); 
    }

    // 2. 过 (GUO)
    else if (type === 'GUO') {
        room.passRecord.add(player.id);
        broadcastAction(room, 'GUO', player.id, {});

        if (room.isSelfDraw) {
            // 自摸场景
            if (room.lastActivePlayerId === player.id) {
                // 摸牌者自己过 -> 变为打出状态 (Phase 2)
                room.isSelfDraw = false; 
                room.passRecord.clear();
                room.passRecord.add(player.id); // Drawer effectively passed opportunity
                
                const nextId = (player.id + 1) % 3;
                setPhase(room, 'PLAYER_TURN_ACTION', nextId);
                return;
            } else {
                // Phase 2 下家也过 -> 流局该张牌
                const nextId = (room.lastActivePlayerId + 1) % 3;
                const drawer = room.players[room.lastActivePlayerId];
                if (room.activeCard) {
                    drawer.discards.push(room.activeCard);
                }
                triggerDraw(room, nextId);
                return;
            }
        } else {
            // 打出场景：当前有优先权的人过了 -> 下家摸牌
            // Simple rule: if the person whose turn it is to act passes, next person draws
            if (room.turnIndex === player.id) {
                const sourcePlayer = room.players[room.lastActivePlayerId];
                if (room.activeCard) {
                    sourcePlayer.discards.push(room.activeCard);
                }
                triggerDraw(room, player.id); // Player who passed draws next (Zipai logic: if I can eat but pass, I draw)
            }
        }
    }

    // 3. 吃/碰/扫/开舵
    else if (['CHI', 'PENG', 'SAO', 'KAIDUO', 'SAOCHUAN', 'GUO_SAO'].includes(type)) {
        let cardsToRemoveCount = 0;
        let isSecret = false;
        
        if (type === 'PENG' || type === 'SAO' || type === 'GUO_SAO') cardsToRemoveCount = 2;
        if (type === 'KAIDUO' || type === 'SAOCHUAN') cardsToRemoveCount = 3; 
        if (type === 'CHI') cardsToRemoveCount = -1;

        if (type === 'SAO' || type === 'SAOCHUAN' || type === 'GUO_SAO') isSecret = true;

        let meldCards = [];
        if (type === 'CHI') {
            if (!action.meldCards) return;
            const cardsToEat = action.meldCards.filter(c => c.id !== room.activeCard.id);
            cardsToEat.forEach(cEat => {
                const idx = player.hand.findIndex(h => h.id === cEat.id);
                if (idx !== -1) player.hand.splice(idx, 1);
            });
            meldCards = action.meldCards;
        } else {
            // 自动找对子/坎
            const targetVal = room.activeCard.value;
            const targetType = room.activeCard.type;
            
            if (type === 'KAIDUO' || type === 'SAOCHUAN') {
                const groundIdx = player.ground.findIndex(m => m.cards[0].value === targetVal && m.cards[0].type === targetType);
                if (groundIdx !== -1) {
                    const oldMeld = player.ground.splice(groundIdx, 1)[0];
                    meldCards = [...oldMeld.cards, room.activeCard];
                } else {
                    const kanCards = player.hand.filter(c => c.value === targetVal && c.type === targetType).slice(0, 3);
                    kanCards.forEach(c => {
                        const idx = player.hand.findIndex(h => h.id === c.id);
                        if (idx !== -1) player.hand.splice(idx, 1);
                    });
                    meldCards = [...kanCards, room.activeCard];
                }
            } else {
                const pair = player.hand.filter(c => c.value === targetVal && c.type === targetType).slice(0, 2);
                pair.forEach(c => {
                    const idx = player.hand.findIndex(h => h.id === c.id);
                    if (idx !== -1) player.hand.splice(idx, 1);
                });
                meldCards = [...pair, room.activeCard];
            }
        }

        const meld = {
            type: type,
            cards: meldCards,
            score: 0,
            isSecret
        };
        player.ground.push(meld);
        
        broadcastAction(room, 'ACTION', player.id, {
            actionType: type,
            card: room.activeCard,
            meldCards: meldCards,
            fromPlayerId: room.lastActivePlayerId
        });

        room.activeCard = null;
        room.isSelfDraw = false;
        setPhase(room, 'PLAYER_TURN_DISCARD', player.id);
    }

    // 4. 胡
    else if (type === 'HU') {
        room.status = 'ENDED';
        broadcastAction(room, 'ACTION', player.id, {
            actionType: 'HU',
            card: room.activeCard || action.card,
            fromPlayerId: room.lastActivePlayerId
        });
        
        io.to(room.id).emit('remote_action', {
            type: 'GAME_OVER',
            payload: { winnerId: player.id, reason: '胡牌' }
        });
    }
}

function triggerDraw(room, playerId) {
    if (room.deck.length === 0) {
        room.status = 'ENDED';
        io.to(room.id).emit('remote_action', { type: 'GAME_OVER', payload: { reason: '黄庄' } });
        return;
    }

    const card = room.deck.shift();
    room.activeCard = card;
    room.lastActivePlayerId = playerId;
    room.isSelfDraw = true;
    room.passRecord.clear();

    broadcastAction(room, 'DRAW', playerId, { card });
    setPhase(room, 'PLAYER_TURN_ACTION', playerId);
}

function setPhase(room, phase, turnIndex) {
    room.phase = phase;
    room.turnIndex = turnIndex;
    io.to(room.id).emit('remote_action', {
        type: 'PHASE_CHANGE',
        playerId: turnIndex,
        payload: { phase, turnIndex }
    });
}

function broadcastAction(room, type, playerId, payload) {
    io.to(room.id).emit('remote_action', {
        type,
        playerId,
        payload
    });
}

server.listen(PORT, () => {
    console.log(`Zipai Game Server running on port ${PORT}`);
});
