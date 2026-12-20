import React from 'react';
import { Plus } from 'lucide-react';

interface HeaderProps {
  activeView: 'map' | 'admin';
  onNavigate: (view: 'map' | 'admin') => void;
  onOpenReport: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeView,
  onNavigate,
  onOpenReport,
}) => {
  return (
    <header className="sticky top-0 z-40 h-14 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4 lg:gap-8">
      {/* Zone 1: Single-element display wordmark */}
      <button
        type="button"
        onClick={() => onNavigate('map')}
        className="font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 min-h-[44px] flex items-center rounded-md px-1 -ml-1 hover:text-[#0F5C5E] transition-colors"
        aria-label="AccessMap 2.0 home"
      >
        AccessMap
      </button>

      {/* Zone 2: Clean single-line navigation links */}
      <nav aria-label="Primary navigation" className="flex items-center gap-5 lg:gap-7">
        <button
          type="button"
          onClick={() => onNavigate('map')}
          aria-current={activeView === 'map' ? 'page' : undefined}
          className={`min-h-[44px] text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors flex items-center px-1 ${
            activeView === 'map'
              ? 'border-[#0F5C5E] text-slate-900'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          Map
        </button>
        <button
          type="button"
          onClick={() => onNavigate('admin')}
          aria-current={activeView === 'admin' ? 'page' : undefined}
          className={`min-h-[44px] text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors flex items-center px-1 ${
            activeView === 'admin'
              ? 'border-[#0F5C5E] text-slate-900'
              : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
          }`}
        >
          Authority
        </button>
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onOpenReport}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 lg:px-4 rounded-lg bg-[#0F5C5E] hover:bg-[#0B4749] active:scale-[0.98] text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-all"
          aria-label="Report an accessibility obstacle"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Report</span>
        </button>
      </div>
    </header>
  );
};
