import React, { useEffect, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useDataContext } from '../../hooks/useData';

const STAGE_MODE_KEY = 'stageMode';

const Header: React.FC = () => {
  const { currentUser, logout } = useAuth();
  const { wsConnected } = useDataContext();
  const [stageMode, setStageMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem(STAGE_MODE_KEY) === 'true';
  });

  useEffect(() => {
    if (stageMode) {
      document.documentElement.dataset.theme = 'stage';
    } else {
      delete document.documentElement.dataset.theme;
    }
    localStorage.setItem(STAGE_MODE_KEY, String(stageMode));
  }, [stageMode]);

  return (
    <header className="bg-brand-surface border-b border-[var(--stage-border)] shadow-md">
      <div className="container mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2 py-3 sm:h-16 sm:py-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <h1 className="text-base sm:text-xl font-bold text-brand-primary truncate">
              Sonido Iglesia InEars
            </h1>
            <span
              title={wsConnected ? 'Conectado en tiempo real' : 'Reconectando al servidor'}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full border ${
                wsConnected
                  ? 'border-green-600/60 text-green-400 bg-green-950/50'
                  : 'border-amber-600/60 text-amber-300 bg-amber-950/50'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  wsConnected ? 'bg-green-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
              {wsConnected ? 'En vivo' : 'Reconectando'}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setStageMode((prev) => !prev)}
              aria-pressed={stageMode}
              className={`px-2.5 py-1.5 text-xs sm:text-sm font-medium rounded-md border transition-colors ${
                stageMode
                  ? 'bg-yellow-400 text-black border-yellow-300'
                  : 'bg-gray-800 text-brand-text border-gray-600 hover:bg-gray-700'
              }`}
            >
              {stageMode ? 'Escenario ON' : 'Modo escenario'}
            </button>
            <span className="hidden md:inline text-sm text-brand-text-secondary">
              Sesión:{' '}
              <span className="font-semibold text-brand-text">{currentUser?.name}</span>
            </span>
            <button
              onClick={logout}
              className="px-3 py-1.5 text-xs sm:text-sm font-medium text-white bg-brand-secondary hover:bg-purple-500 rounded-md focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-brand-bg focus:ring-brand-secondary"
            >
              Salir
            </button>
          </div>
        </div>
      </div>
    </header>
  );
};

export default Header;
