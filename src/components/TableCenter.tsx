
import React, { useState } from 'react';
import { Card } from '../types';
import { ZipaiCard } from './ZipaiCard';

interface TableCenterProps {
  remainingCards: number;
  activeCard: Card | null; 
  canDraw: boolean; 
  lastActivePlayerIndex: number;
  isSelfDraw: boolean;
  onDropCard?: (card: Card) => void;
  onDraw?: () => void;
}

export const TableCenter: React.FC<TableCenterProps> = ({ 
  remainingCards, 
  canDraw,
  onDropCard,
  onDraw
}) => {
  const [isDragOver, setIsDragOver] = useState(false);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (onDropCard && !isDragOver) {
        setIsDragOver(true);
    }
    e.dataTransfer.dropEffect = 'move';
  };

  const handleDragLeave = (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    try {
      const jsonData = e.dataTransfer.getData('application/json');
      if (jsonData && onDropCard) {
        const parsed = JSON.parse(jsonData);
        const card = parsed.card ? parsed.card : parsed;
        if (card && card.id) {
            onDropCard(card);
        }
      }
    } catch (err) {
      console.error('Drop failed', err);
    }
  };

  return (
    <div className="relative w-full h-full flex justify-center items-center z-10">
      
      {/* Drop Zone Layer */}
      {onDropCard && (
        <div 
            className={`fixed top-[15%] left-[5%] right-[5%] bottom-[30%] rounded-3xl border-4 border-dashed transition-all duration-300 z-0 flex items-center justify-center
                ${isDragOver ? 'border-yellow-400 bg-yellow-400/10 opacity-100 scale-105 pointer-events-auto' : 'border-transparent opacity-0 pointer-events-none'}
            `}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            <div className="text-yellow-200 font-bold text-xl md:text-2xl drop-shadow-md">松手出牌</div>
        </div>
      )}

      <div className="relative z-20">
        <div className="relative group">
          {remainingCards > 0 ? (
            <div className="scale-90 md:scale-100 relative">
              {/* Decorative Stack Cards */}
              <div className="absolute top-0 left-0 w-7 h-20 md:w-9 md:h-28 bg-[#2d1a1a] rounded-sm border border-white/10 shadow-xl translate-x-1.5 translate-y-1.5 pointer-events-none"></div>
              <div className="absolute top-0 left-0 w-7 h-20 md:w-9 md:h-28 bg-[#3d2222] rounded-sm border border-white/10 shadow-xl translate-x-0.5 translate-y-0.5 pointer-events-none"></div>
              
              {/* The Actual Deck Card */}
              <ZipaiCard 
                card={{ id: 'deck', value: 0, type: 'SMALL' } as any} 
                hidden 
                className={`relative z-30 ${canDraw ? 'ring-4 ring-yellow-400 cursor-pointer hover:scale-105 animate-pulse shadow-[0_0_20px_rgba(250,204,21,0.6)]' : ''}`} 
                onClick={canDraw ? onDraw : undefined}
              />

              {/* Invisible Click Expander for Mobile */}
              {canDraw && (
                  <div 
                      className="absolute -top-6 -left-6 -right-6 -bottom-6 z-40 cursor-pointer" 
                      onClick={onDraw}
                  />
              )}

              <div className="absolute -bottom-5 md:-bottom-6 left-1/2 -translate-x-1/2 text-white/80 font-mono text-[10px] md:text-xs whitespace-nowrap bg-black/40 px-1.5 rounded pointer-events-none z-30">
                剩{remainingCards}
              </div>
              
              {canDraw && (
                <>
                    <div 
                        className="absolute -top-12 left-1/2 -translate-x-1/2 animate-bounce bg-yellow-500 text-black font-bold text-xs md:text-sm px-3 py-1 rounded shadow-lg border-2 border-white/50 whitespace-nowrap z-50 cursor-pointer pointer-events-none"
                    >
                    👇 你的回合，摸牌!
                    </div>
                </>
              )}
            </div>
          ) : (
            <div className="w-7 h-20 md:w-9 md:h-28 border-2 border-dashed border-white/20 rounded flex items-center justify-center text-white/20 text-xs">
              空
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
