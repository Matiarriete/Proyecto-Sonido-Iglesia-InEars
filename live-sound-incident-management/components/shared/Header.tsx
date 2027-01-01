import React, { useEffect, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useDataContext } from '../../hooks/useData';
import { UserRole } from '../../types';

const STAGE_MODE_KEY = 'stageMode';

const Header: React.FC = () => {
  const { currentUser, logout } = useAuth();
  const { wsConnected, mixerStatus, refreshMixerStatus } = useDataContext();
  const isTechnician = currentUser?.role === UserRole.TECNICO;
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

  const mixerBadge = (() => {
    switch (mixerStatus.state) {
      case 'connected':
        return {
          className:
            'border-green-600/60 text-green-400 bg-green-950/50 hover:bg-green-950/80',
          dotClassName: 'bg-green-400',
          label: 'Mesa conectada',
          title: `${mixerStatus.mixerName} (${mixerStatus.endpoint}) · ${mixerStatus.latencyMs ?? 0} ms — Haz clic para comprobar`,
        };
      case 'disconnected':
        return {
          className:
            'border-red-600/60 text-red-400 bg-red-950/50 hover:bg-red-950/80',
          dotClassName: 'bg-red-400 animate-pulse',
          label: 'Mesa desconectada',
          title: `${mixerStatus.mixerName} (${mixerStatus.endpoint}) desconectada — Haz clic para reintentar`,
        };
      case 'none':
        return {
          className:
            'border-[var(--stage-border)] text-brand-text-secondary bg-[var(--stage-surface-muted)]',
          dotClassName: 'bg-gray-500',
          label: 'Sin mesa',
          title: 'No hay ninguna mesa configurada',
        };
      default:
        return {
          className:
            'border-[var(--stage-border)] text-brand-text-secondary bg-[var(--stage-surface-muted)]',
          dotClassName: 'bg-gray-400 animate-pulse',
          label: 'Mesa...',
          title: 'Comprobando conexión con la mesa...',
        };
    }
  })();

  return (
    <header className="bg-brand-surface border-b border-[var(--stage-border)] shadow-md">
      <div className="container mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2 py-3 sm:h-16 sm:py-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
            <img
              src="/icons/icon.svg"
              alt=""
              className="h-7 w-7 rounded-md flex-shrink-0"
            />
            <h1 className="text-base sm:text-xl font-bold text-brand-primary truncate">
              Sonido Iglesia InEars
            </h1>
            <span
              title={wsConnected ? 'Conectado en tiempo real' : 'Reconectando al servidor'}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full border flex-shrink-0 ${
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
            {isTechnician && (
              <button
                type="button"
                onClick={() => void refreshMixerStatus()}
                title={mixerBadge.title}
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full border flex-shrink-0 transition-colors cursor-pointer ${mixerBadge.className}`}
              >
                <span className={`h-2 w-2 rounded-full ${mixerBadge.dotClassName}`} />
                {mixerBadge.label}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setStageMode((prev) => !prev)}
              aria-pressed={stageMode}
              className={`px-2.5 py-1.5 text-xs sm:text-sm font-medium rounded-md border transition-colors ${
                stageMode
                  ? 'bg-amber-950/70 text-amber-300 border-amber-500/70'
                  : 'bg-[var(--stage-control-bg)] text-brand-text border-[var(--stage-border)] hover:bg-[var(--stage-control-hover)]'
              }`}
            >
              {stageMode ? 'Escenario ON' : 'Modo escenario'}
            </button>
            <span
              title={currentUser?.name}
              className="inline-flex items-center max-w-[8.5rem] sm:max-w-none truncate text-xs sm:text-sm px-2 py-1 rounded-md bg-[var(--stage-surface-muted)] border border-[var(--stage-border)] text-brand-text-secondary"
            >
              <span className="hidden md:inline mr-1">Sesión:</span>
              <span className="font-semibold text-brand-text truncate">{currentUser?.name}</span>
            </span>
            <button
              onClick={logout}
              className="px-3 py-1.5 text-xs sm:text-sm font-medium text-brand-text bg-[var(--stage-control-bg)] hover:bg-red-950/60 hover:text-red-300 border border-[var(--stage-border)] hover:border-red-500/50 rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-brand-primary"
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
