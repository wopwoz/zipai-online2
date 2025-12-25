
import React, { useState } from 'react';
import { Player, Card, GamePhase } from '../types';
import { ZipaiCard } from './ZipaiCard';
import { getMeldScore, TingResult } from '../utils/gameLogic';

interface PlayerAreaProps {
  player: Player;
  position: 'bottom' | 'left' | 'right';
  isActive: boolean;
  onCardClick?: (card: Card) => void;
  selectedCard?: Card | null;
  gamePhase?: GamePhase;
  activeCard?: Card | null; // 当前该玩家打出或摸出的活跃牌
  isDraw?: boolean; // Whether the active card is drawn from deck (true) or played from hand (false)
  tingMap?: Map<string, TingResult[]>; // Mapping of CardID -> WinningCards (for Ting suggestions)
  handColumns?: Card[][]; // Optional external column structure (for manual/smart sort)
  onHandUpdate?: (newColumns: Card[][]) => void; // Callback when hand is reordered via Drag & Drop
  reveal?: boolean; // Force reveal hand (Game Over)
  interactive?: boolean; // Allow interactions (click/drag) regardless of position
}

export const PlayerArea: React.FC<PlayerAreaProps> = ({ 
  player, 
  position, 
  isActive, 
  onCardClick,
  selectedCard,
  gamePhase,
  activeCard,
  isDraw = false,
  tingMap,
  handColumns,
  onHandUpdate,
  reveal = false,
  interactive = false
}) => {
  const isLocal = position === 'bottom';
  const canInteract = isLocal || interactive;
  const showHand = isLocal || reveal; 
  const groundHu = player.ground.reduce((acc, m) => acc + getMeldScore(m), 0);
  
  const [dragOverCol, setDragOverCol] = useState<number | null>(null);
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);

  // If parent provides columns (for manual sort state), use them. Otherwise, default auto-group.
  const getInternalHandColumns = () => {
    if (!showHand) return [];
    if (handColumns && handColumns.length > 0) return handColumns;

    // Fallback: simple group by value+type if no structure provided
    const sortedHand = [...player.hand]; 
    const cols: Card[][] = [];
    while(sortedHand.length > 0) {
        const card = sortedHand.shift()!;
        const col = [card];
        let i = 0;
        while (i < sortedHand.length) {
            if (sortedHand[i].value === card.value && sortedHand[i].type === card.type) {
                col.push(sortedHand.splice(i, 1)[0]);
            } else {
                i++;
            }
        }
        cols.push(col);
    }
    return cols;
  };
  
  const displayColumns = getInternalHandColumns();

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, card: Card, colIdx: number, cardIdx: number) => {
      if (!canInteract) return;
      setDraggingCardId(card.id);
      e.stopPropagation();
      e.dataTransfer.setData('application/json', JSON.stringify({ card, fromColIdx: colIdx, fromCardIdx: cardIdx }));
      e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnd = () => {
      setDraggingCardId(null);
      setDragOverCol(null);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>, colIdx: number) => {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      if (dragOverCol !== colIdx) {
          setDragOverCol(colIdx);
      }
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      // Only clear if leaving the drop zone completely, but simpler to just let dragOver handle re-setting
      // or check relatedTarget. For now, we clear if we leave the main hand area logic handled in Drop.
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX;
      const y = e.clientY;
      if (x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) {
          setDragOverCol(null);
      }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>, targetColIdx: number, targetCardIdx?: number) => {
      e.preventDefault();
      e.stopPropagation();
      setDragOverCol(null);
      setDraggingCardId(null);
      
      if (!onHandUpdate || !canInteract) return;

      try {
          const jsonData = e.dataTransfer.getData('application/json');
          if (!jsonData) return;
          
          const data = JSON.parse(jsonData);
          if (data.fromColIdx === undefined) return; 

          const { fromColIdx, fromCardIdx } = data;
          const newColumns = displayColumns.map(col => [...col]);
          
          // Remove from old pos
          const movedCard = newColumns[fromColIdx][fromCardIdx];
          if (!movedCard) return;

          newColumns[fromColIdx].splice(fromCardIdx, 1);
          
          // Insert into new pos
          let insertIdx;
          if (targetColIdx >= newColumns.length) {
              // New column
              newColumns.push([movedCard]);
          } 
          else {
              // Existing column
              if (targetCardIdx === undefined) {
                  // Append to end of column
                  insertIdx = newColumns[targetColIdx].length;
              } else {
                  // Insert at specific position (adjust for self-removal in same col)
                  insertIdx = targetCardIdx;
                  if (fromColIdx === targetColIdx && fromCardIdx < targetCardIdx) {
                      insertIdx--;
                  }
              }
              // Bounds check
              if (insertIdx > newColumns[targetColIdx].length) insertIdx = newColumns[targetColIdx].length;
              if (insertIdx < 0) insertIdx = 0;
              
              newColumns[targetColIdx].splice(insertIdx, 0, movedCard);
          }

          // Clean empty columns
          const finalColumns = newColumns.filter(col => col.length > 0);
          
          onHandUpdate(finalColumns);
      } catch (err) {
          console.error("Hand reorder drop failed", err);
      }
  };

  const getDiscardAnimationClass = () => {
      if (position === 'bottom') return 'animate-discard-bottom';
      if (position === 'right') return 'animate-discard-right';
      if (position === 'left') return 'animate-discard-left';
      return 'animate-in fade-in zoom-in-50';
  };
  const discardAnimClass = getDiscardAnimationClass();

  // Active card animation style
  let activeCardStyle: React.CSSProperties = {};
  let activeCardAnim = 'animate-in zoom-in duration-300';
  
  if (position === 'bottom') {
      activeCardStyle = { position: 'absolute', top: '-110px', left: '50%', transform: 'translateX(-50%)', zIndex: 30 };
      activeCardAnim = isDraw ? 'animate-fly-deck-bottom' : 'animate-fly-bottom';
  } else if (position === 'left') {
      activeCardStyle = { position: 'absolute', right: '-50px', top: '50%', transform: 'translateY(-50%)', zIndex: 30 };
      activeCardAnim = isDraw ? 'animate-fly-deck-left' : 'animate-fly-left';
  } else if (position === 'right') {
      activeCardStyle = { position: 'absolute', left: '-50px', top: '50%', transform: 'translateY(-50%)', zIndex: 30 };
      activeCardAnim = isDraw ? 'animate-fly-deck-right' : 'animate-fly-right';
  }

  const animKey = activeCard ? activeCard.id + (isDraw ? '-draw' : '-play') : 'empty';

  return (
    <div className={`relative flex flex-col ${position === 'left' ? 'items-start' : position === 'right' ? 'items-end' : 'items-center'} gap-1.5 transition-all duration-300`}>
      
      {activeCard && (
          <div key={animKey} style={activeCardStyle} className={`pointer-events-none ${activeCardAnim} scale-90 md:scale-110`}>
              <div className="absolute -top-6 left-1/2 -translate-x-1/2 text-yellow-300 font-bold animate-bounce whitespace-nowrap drop-shadow-md text-[9px] bg-black/60 px-1.5 py-0.5 rounded z-20 border border-yellow-500/30">
                {isDraw ? '摸牌' : '出牌'}
              </div>
              <ZipaiCard card={activeCard} className="shadow-[0_0_30px_rgba(250,204,21,0.5)] ring-2 ring-yellow-400 active-card-pulse" />
          </div>
      )}

      {/* 玩家信息 */}
      <div className={`
        flex items-center gap-1.5 bg-black/60 px-2 py-0.5 md:px-3 md:py-1 rounded-full text-white backdrop-blur-md border relative
        ${isActive ? 'border-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.6)]' : 'border-white/10'}
        transition-all z-20 scale-90 md:scale-100
      `}>
        {isActive && !isLocal && (
            <div className="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap">
                <span className="bg-black/80 text-yellow-200 text-[10px] px-2 py-0.5 rounded-full border border-yellow-500/30 animate-pulse shadow-[0_0_10px_rgba(253,224,71,0.5)] font-bold">思考中...</span>
            </div>
        )}
        <div className="w-6 h-6 md:w-8 md:h-8 rounded-full bg-stone-700 flex items-center justify-center text-sm md:text-lg border border-white/20">
          {player.avatar}
        </div>
        <div className="flex flex-col leading-none">
          <div className="flex items-center gap-1">
            <span className="font-bold text-[11px] md:text-sm text-gray-100">{player.name}</span>
            {player.isDealer && <span className="text-[8px] md:text-[10px] bg-yellow-600 px-1 rounded text-white">庄</span>}
          </div>
          <span className="text-[10px] text-yellow-300 font-mono mt-0.5">胡: {groundHu}</span>
        </div>
      </div>

      {/* 弃牌区 */}
      <div className={`
          flex flex-wrap content-start gap-0.5 md:gap-1 p-0.5 md:p-1
          ${position === 'bottom' ? 'w-48 md:w-64 justify-center min-h-[30px] mb-1' : 'w-32 md:w-48 min-h-[40px]'}
          ${position === 'left' ? 'justify-end self-end' : ''}
          ${position === 'right' ? 'justify-start self-start' : ''}
      `}>
         {player.discards.map((card) => (
            <div key={card.id} className={`relative transition-all duration-300 ${discardAnimClass}`}>
               <ZipaiCard card={card} small className="opacity-80 grayscale-[0.3]" />
            </div>
         ))}
      </div>

      {/* 落地牌 */}
      <div className={`
        flex flex-wrap gap-1 md:gap-2 p-1 rounded bg-black/30 min-h-[60px] md:min-h-[80px] items-center
        ${position === 'bottom' ? 'justify-center max-w-full' : 'w-24 md:w-32 justify-center'}
      `}>
        {player.ground.map((meld, idx) => {
          const isSecret = meld.isSecret && !showHand; 
          return (
            <div key={`${idx}-${meld.type}`} className="flex flex-col items-center relative group animate-meld-pop scale-90 md:scale-100">
               <div className="flex flex-col -space-y-10 md:-space-y-12">
                  {meld.cards.map((c, cIdx) => {
                    let cardHidden = isSecret;
                    if (meld.type === 'GUO_SAO' && isSecret) {
                        cardHidden = cIdx < 2; 
                    }
                    return (
                        <div key={c.id} style={{ zIndex: cIdx }}>
                          <ZipaiCard card={c} small hidden={cardHidden} />
                        </div>
                    );
                  })}
               </div>
               {!isSecret && (
                 <div className="absolute -bottom-1.5 -right-1.5 md:-bottom-2 md:-right-2 bg-red-800 text-white text-[8px] md:text-[10px] px-1 md:px-1.5 py-0.5 rounded-full shadow-md border border-red-400 z-50 font-bold min-w-[1rem] md:min-w-[1.2rem] text-center">
                   {meld.score}
                 </div>
               )}
            </div>
          );
        })}
      </div>

      {/* 手牌 */}
      <div className={`relative ${position === 'bottom' ? 'mt-1' : ''}`}>
        {showHand ? (
          <div className="flex gap-1 md:gap-2 items-end justify-center px-1 overflow-x-auto scrollbar-hide max-w-[100vw]">
             {displayColumns.map((col, colIdx) => (
               <div 
                  key={colIdx} 
                  className={`flex flex-col -space-y-14 md:-space-y-16 hover:-space-y-18 transition-all duration-300 pb-1.5 pt-6 md:pb-2 md:pt-8 min-w-[32px] md:min-w-[42px] min-h-[110px] md:min-h-[140px] rounded-t-lg
                      ${dragOverCol === colIdx ? 'bg-yellow-400/20 ring-1 md:ring-2 ring-yellow-400' : ''}
                  `}
                  onDragOver={(e) => canInteract && handleDragOver(e, colIdx)}
                  onDragLeave={canInteract ? handleDragLeave : undefined}
                  onDrop={(e) => canInteract && handleDrop(e, colIdx)}
               >
                 {col.map((card, cardIdx) => (
                   <div 
                        key={card.id} 
                        style={{ zIndex: cardIdx }}
                        className={`${draggingCardId === card.id ? 'opacity-0' : 'opacity-100'}`}
                        onDrop={(e) => canInteract && handleDrop(e, colIdx, cardIdx)}
                   >
                     <ZipaiCard 
                       card={card} 
                       selected={selectedCard?.id === card.id}
                       onClick={() => onCardClick && onCardClick(card)}
                       className={`${canInteract ? 'cursor-pointer' : ''}`}
                       draggable={canInteract}
                       onDragStart={(e) => handleDragStart(e, card, colIdx, cardIdx)}
                       onDragEnd={handleDragEnd}
                       isTing={canInteract && tingMap ? tingMap.has(card.id) : false}
                     />
                   </div>
                 ))}
               </div>
             ))}

             {/* New Column Drop Zone */}
             {canInteract && draggingCardId && (
                <div 
                   className={`w-8 md:w-10 min-h-[110px] md:min-h-[140px] rounded-t-lg border-2 border-dashed flex items-center justify-center
                      ${dragOverCol === displayColumns.length ? 'bg-yellow-400/20 border-yellow-400' : 'bg-white/5 border-white/10 opacity-30'}
                   `}
                   onDragOver={(e) => handleDragOver(e, displayColumns.length)}
                   onDragLeave={handleDragLeave}
                   onDrop={(e) => handleDrop(e, displayColumns.length)}
                >
                   <span className="text-white text-base md:text-xl font-bold opacity-60">+</span>
                </div>
             )}
          </div>
        ) : (
          <div className={`flex ${position === 'right' ? 'flex-row-reverse' : ''} -space-x-4 md:-space-x-6 opacity-80 scale-75 md:scale-90 origin-top`}>
            {Array.from({ length: Math.min(player.hand.length, 5) }).map((_, i) => (
              <ZipaiCard key={i} card={{id: 'back', value: 0, type: 'SMALL'} as any} hidden small />
            ))}
            <div className="flex items-center justify-center text-white text-[9px] md:text-xs font-bold bg-black/60 rounded px-1 min-w-[1.2rem] z-10 border border-white/20">
              {player.hand.length}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
