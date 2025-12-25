import React, { useState } from 'react';
import { Action, Meld } from '../types';
import { ZipaiCard } from './ZipaiCard';

interface ActionControlsProps {
  actions: Action[];
  onAction: (action: Action) => void;
}

export const ActionControls: React.FC<ActionControlsProps> = ({ actions, onAction }) => {
  const [showChiSelection, setShowChiSelection] = useState(false);
  const [chiAction, setChiAction] = useState<Action | null>(null);

  if (actions.length === 0) return null;

  const handleActionClick = (action: Action) => {
    if (action.type === 'CHI' && action.possibleMelds && action.possibleMelds.length > 1) {
      setChiAction(action);
      setShowChiSelection(true);
      return;
    }
    onAction(action);
  };

  const handleSelectChi = (meld: Meld) => {
    if (!chiAction) return;
    const selectedAction: Action = {
      ...chiAction,
      possibleMelds: [meld]
    };
    setShowChiSelection(false);
    setChiAction(null);
    onAction(selectedAction);
  };

  if (showChiSelection && chiAction?.possibleMelds) {
    return (
      <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={() => setShowChiSelection(false)}>
         <div className="bg-[#2d1a1a] p-4 rounded-xl border-2 border-yellow-600 shadow-2xl flex flex-col gap-4 max-w-full overflow-hidden" onClick={e => e.stopPropagation()}>
            <h3 className="text-yellow-400 font-bold text-center text-base md:text-lg">请选择吃牌组合</h3>
            <div className="flex gap-3 md:gap-4 overflow-x-auto p-2 scrollbar-hide">
               {chiAction.possibleMelds.map((meld, idx) => (
                  <div 
                    key={idx}
                    onClick={() => handleSelectChi(meld)}
                    className="flex flex-shrink-0 gap-1 p-2 bg-black/40 rounded-lg cursor-pointer hover:bg-yellow-900/50 border border-white/10 hover:border-yellow-400 transition-all"
                  >
                     {meld.cards.map(card => (
                       <ZipaiCard key={card.id} card={card} small className="pointer-events-none" />
                     ))}
                  </div>
               ))}
            </div>
            <button className="w-full py-2 bg-gray-600 hover:bg-gray-500 text-white rounded font-bold text-sm md:text-base" onClick={() => setShowChiSelection(false)}>取消</button>
         </div>
      </div>
    );
  }

  return (
    <div className="fixed bottom-36 md:bottom-48 left-1/2 transform -translate-x-1/2 flex flex-wrap justify-center gap-2 md:gap-3 z-50 px-4 w-full md:w-auto">
      {actions.map((action, idx) => (
        <button
          key={idx}
          onClick={() => handleActionClick(action)}
          className={`
            min-w-[60px] md:min-w-[70px] px-3 py-1.5 md:px-4 md:py-2 rounded-lg font-bold text-white shadow-lg border border-white/20
            transform transition-all active:scale-95 hover:brightness-110
            flex flex-col items-center justify-center relative overflow-hidden text-sm md:text-base
            ${action.type === 'HU' ? 'bg-red-600 animate-pulse ring-2 ring-yellow-400 px-5 md:px-6' : ''}
            ${action.type === 'PENG' ? 'bg-blue-600' : ''}
            ${action.type === 'CHI' ? 'bg-emerald-600' : ''}
            ${action.type === 'SAO' || action.type === 'KAIDUO' || action.type === 'SAOCHUAN' ? 'bg-purple-600' : ''}
            ${action.type === 'GUO' ? 'bg-slate-600' : ''}
          `}
        >
          <div className="absolute top-0 left-0 w-full h-1/2 bg-white/10 pointer-events-none"></div>
          <span className="drop-shadow-sm">{action.label}</span>
          {action.type === 'CHI' && action.possibleMelds && action.possibleMelds.length > 1 && (
             <span className="text-[8px] md:text-[9px] opacity-90 font-normal mt-0.5 scale-90 text-yellow-200">可选</span>
          )}
        </button>
      ))}
    </div>
  );
};