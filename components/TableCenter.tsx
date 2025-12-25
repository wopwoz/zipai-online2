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
}

export const TableCenter: React.FC<TableCenterProps> = ({ 
  remainingCards, 
  canDraw,
  onDropCard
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
    <div className="relative w-full h-full flex justify-center items-start">
      
      {/* Drop Zone Layer: 针对移动端优化热区 */}
      {onDropCard && (
        <div 
            className={`fixed top-[15%] left-[5%] right-[5%] bottom-[30%] rounded-3xl border-4 border-dashed transition-all duration-300 z-0 flex items-center justify-center pointer-events-auto
                ${isDragOver ? 'border-yellow-400 bg-yellow-400/10 opacity-100 scale-105' : 'border-transparent opacity-0'}
            `}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            <div className="text-yellow-200 font-bold text-xl md:text-2xl drop-shadow-md">松手出牌</div>
        </div>
      )}

      <div className="pointer-events-none z-10 mt-2">
        <div className="relative pointer-events-auto group">
          {remainingCards > 0 ? (
            <div className="scale-90 md:scale-100">
              <div className="absolute top-0 left-0 w-7 h-20 md:w-9 md:h-28 bg-[#2d1a1a] rounded-sm border border-white/10 shadow-xl translate-x-1.5 translate-y-1.5"></div>
              <div className="absolute top-0 left-0 w-7 h-20 md:w-9 md:h-28 bg-[#3d2222] rounded-sm border border-white/10 shadow-xl translate-x-0.5 translate-y-0.5"></div>
              
              <ZipaiCard 
                card={{ id: 'deck', value: 0, type: 'SMALL' } as any} 
                hidden 
                className={`${canDraw ? 'ring-2 ring-yellow-400' : ''}`} 
              />
              <div className="absolute -bottom-5 md:-bottom-6 left-1/2 -translate-x-1/2 text-white/80 font-mono text-[10px] md:text-xs whitespace-nowrap bg-black/40 px-1.5 rounded">
                剩{remainingCards}
              </div>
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