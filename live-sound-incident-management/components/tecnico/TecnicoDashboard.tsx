import React, { useEffect, useMemo, useState } from 'react';
import TicketInbox from './TicketInbox';
import TicketHistory from './TicketHistory';
import InstrumentManager from './InstrumentManager';
import UserManager from './UserManager';
import MixerManager from './MixerManager';
import { useDataContext } from '../../hooks/useData';
import { TicketStatus } from '../../types';
import { CONNECTION_TICKET_PERFORMER_ID } from '../../constants';
import { playAlertSound } from '../../utils/alertSound';

type Tab = 'inbox' | 'history' | 'instruments' | 'users' | 'mixers';

const SOUND_PREF_KEY = 'techAlertSound';

const TecnicoDashboard: React.FC = () => {
  const [activeTab, setActiveTab] = useState<Tab>('inbox');
  const { tickets, lastAlert, dismissAlert } = useDataContext();
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem(SOUND_PREF_KEY) !== 'false';
  });

  useEffect(() => {
    localStorage.setItem(SOUND_PREF_KEY, String(soundEnabled));
  }, [soundEnabled]);

  useEffect(() => {
    if (!lastAlert) return;
    if (soundEnabled) {
      playAlertSound(lastAlert.kind);
    }
  }, [lastAlert, soundEnabled]);

  const { pendingCount, hasEscalated } = useMemo(() => {
    const pending = tickets.filter((t) =>
      [TicketStatus.ABIERTO, TicketStatus.ASIGNADO, TicketStatus.ESCALADO].includes(
        t.status as TicketStatus
      )
    );
    return {
      pendingCount: pending.length,
      hasEscalated: pending.some((t) => t.status === TicketStatus.ESCALADO),
    };
  }, [tickets]);

  const renderTabContent = () => {
    switch (activeTab) {
      case 'inbox':
        return <TicketInbox />;
      case 'history':
        return <TicketHistory />;
      case 'instruments':
        return <InstrumentManager />;
      case 'users':
        return <UserManager />;
      case 'mixers':
        return <MixerManager />;
      default:
        return null;
    }
  };

  const TabButton = ({
    tab,
    label,
    badge,
    urgent,
  }: {
    tab: Tab;
    label: string;
    badge?: number;
    urgent?: boolean;
  }) => (
    <button
      onClick={() => setActiveTab(tab)}
      className={`whitespace-nowrap px-3 sm:px-4 py-2 text-base sm:text-lg font-semibold rounded-t-lg border-b-2 transition-colors flex items-center gap-2 ${
        activeTab === tab
          ? 'border-brand-primary bg-brand-surface text-brand-primary'
          : 'border-transparent bg-transparent text-brand-text-secondary hover:text-brand-text'
      }`}
    >
      <span>{label}</span>
      {badge !== undefined && badge > 0 && (
        <span
          className={`text-xs font-bold px-2 py-0.5 rounded-full ${
            urgent ? 'bg-brand-danger text-white' : 'bg-brand-accent text-gray-900'
          }`}
        >
          {badge}
        </span>
      )}
    </button>
  );

  return (
    <div>
      {lastAlert && (
        <div
          role="alert"
          className={`mb-4 p-4 rounded-lg border-2 flex items-start justify-between gap-3 animate-fade-in ${
            lastAlert.kind === 'escalated'
              ? 'bg-red-950/80 border-brand-danger text-red-100'
              : 'bg-amber-950/80 border-brand-accent text-amber-100'
          }`}
        >
          <div>
            <p className="font-bold">
              {lastAlert.ticket.performerId === CONNECTION_TICKET_PERFORMER_ID
                ? 'Fallo de conexión con la mesa'
                : lastAlert.kind === 'escalated'
                  ? 'Ticket escalado al técnico'
                  : 'Nuevo ticket recibido'}
            </p>
            <p className="text-sm mt-0.5">
              <span className="font-semibold">{lastAlert.ticket.performerName}:</span>{' '}
              {lastAlert.ticket.problem}
              {lastAlert.ticket.instrumentName
                ? ` (${lastAlert.ticket.instrumentName})`
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {activeTab !== 'inbox' && (
              <button
                onClick={() => {
                  setActiveTab('inbox');
                  dismissAlert();
                }}
                className="px-3 py-1 rounded bg-white/15 hover:bg-white/25 text-xs font-semibold"
              >
                Ver
              </button>
            )}
            <button
              onClick={dismissAlert}
              className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-xs font-semibold"
              aria-label="Cerrar aviso"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      <div className="border-b border-[var(--stage-border)] flex items-center justify-between gap-2">
        <nav
          className="-mb-px flex space-x-1 sm:space-x-3 overflow-x-auto"
          aria-label="Pestañas"
        >
          <TabButton
            tab="inbox"
            label="Bandeja"
            badge={pendingCount}
            urgent={hasEscalated}
          />
          <TabButton tab="history" label="Historial" />
          <TabButton tab="instruments" label="Instrumentos" />
          <TabButton tab="users" label="Usuarios" />
          <TabButton tab="mixers" label="Mesas" />
        </nav>

        <button
          type="button"
          onClick={() => setSoundEnabled((prev) => !prev)}
          className="flex-shrink-0 mb-1 px-2.5 py-1 text-xs rounded border border-[var(--stage-border)] bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] text-brand-text-secondary hover:text-brand-text transition-colors"
          title="Activar o silenciar alertas sonoras"
        >
          {soundEnabled ? 'Sonido ON' : 'Sonido OFF'}
        </button>
      </div>
      <div className="mt-6">{renderTabContent()}</div>
    </div>
  );
};

export default TecnicoDashboard;
