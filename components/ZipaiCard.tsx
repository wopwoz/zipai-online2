import React from 'react';
import { Card } from '../types';
import { getCardLabel } from '../utils/gameLogic';

interface ZipaiCardProps {
  card: Card;
  onClick?: () => void;
  selected?: boolean;
  className?: string;
  hidden?: boolean; // 是否显示背面
  small?: boolean; // 是否为缩小版尺寸
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: (e: React.DragEvent<HTMLDivElement>) => void;
  isTing?: boolean; // 是否是听牌候选
}

export const ZipaiCard: React.FC<ZipaiCardProps> = ({ 
  card, 
  onClick, 
  selected, 
  className = '', 
  hidden = false,
  small = false,
  draggable = false,
  onDragStart,
  onDragEnd,
  isTing
}) => {
  const isRed = card.isRed;
  const label = getCardLabel(card);
  
  // 动态尺寸计算：针对移动端优化
  // 标准尺寸: w-7 md:w-9, h-20 md:h-28
  // 紧凑尺寸: w-4 md:w-5, h-12 md:h-16
  const widthClass = small ? 'w-4 md:w-5' : 'w-7 md:w-9';
  const heightClass = small ? 'h-12 md:h-16' : 'h-20 md:h-28';
  const textSize = small ? 'text-[9px] md:text-[10px]' : 'text-lg md:text-2xl';
  const indicatorSize = small ? 'w-1.5 h-1.5' : 'w-3 h-3';

  if (hidden) {
    return (
      <div 
        className={`${widthClass} ${heightClass} rounded-[2px] md:rounded-[3px] border border-stone-900 shadow-md relative overflow-hidden flex items-center justify-center ${className}`}
        style={{
          background: 'linear-gradient(to bottom, #7f1d1d, #450a0a)'
        }}
      >
        <div className="absolute inset-0 opacity-30" 
             style={{
                 backgroundImage: 'radial-gradient(#000 15%, transparent 16%)',
                 backgroundSize: '2px 2px'
             }}
        />
        <div className="absolute inset-0.5 border border-[#991b1b] rounded-sm"></div>
        {!small && (
          <div className="w-1.5 h-8 md:w-3 md:h-14 border border-[#991b1b]/50 rounded-full flex flex-col items-center justify-between py-1 opacity-60">
              <div className="w-0.5 h-0.5 rounded-full bg-[#fca5a5]"></div>
              <div className="w-px h-full bg-[#fca5a5]/30"></div>
              <div className="w-0.5 h-0.5 rounded-full bg-[#fca5a5]"></div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div 
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onClick}
      className={`
        ${widthClass} ${heightClass} 
        bg-[#fdfbf7] rounded-[2px] md:rounded-[3px] shadow-sm relative select-none
        flex flex-col items-center justify-between py-0.5 md:py-1
        transition-all duration-200
        ${isTing ? 'ring-1 ring-red-500 border-red-500' : 'border border-gray-400'}
        ${selected ? '-translate-y-3 md:-translate-y-4 ring-2 ring-yellow-500 z-20 shadow-xl' : 'hover:-translate-y-1'}
        ${draggable ? 'cursor-grab active:cursor-grabbing' : ''}
        ${className}
      `}
    >
      {/* 听牌标记 */}
      {isTing && (
          <div className={`absolute top-0.5 right-0.5 ${indicatorSize} bg-red-500 rounded-full flex items-center justify-center border border-white z-10 shadow-sm animate-pulse`}>
              <span className="text-[5px] text-white font-bold leading-none scale-50">听</span>
          </div>
      )}

      {/* 顶部数字 */}
      <span className={`${textSize} font-serif font-extrabold ${isRed ? 'text-[#c00]' : 'text-black'} leading-none mt-0.5`}>
        {label}
      </span>

      {/* 中间装饰 (仅大牌显示) */}
      {!small && (
        <div className="flex-1 w-full flex flex-col items-center justify-center opacity-60 gap-1">
           <div className={`w-0.5 h-4 md:h-6 ${isRed ? 'bg-red-200' : 'bg-gray-200'}`}></div>
        </div>
      )}

      {/* 底部数字 (倒置) */}
      <span className={`${textSize} font-serif font-extrabold ${isRed ? 'text-[#c00]' : 'text-black'} rotate-180 leading-none mb-0.5`}>
        {label}
      </span>
    </div>
  );
};