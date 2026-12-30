import React, { useMemo, useState } from 'react';
import { useDataContext } from '../../hooks/useData';
import { useAuth } from '../../hooks/useAuth';
import { Ticket, TicketStatus } from '../../types';
import { CONNECTION_TICKET_PERFORMER_ID } from '../../constants';

interface TicketCardProps {
  ticket: Ticket;
  onResolve: (id: string) => Promise<unknown>;
  onAssign: (id: string) => Promise<unknown>;
  onUndo?: (id: string) => Promise<unknown>;
}

interface ConnectionAlertCardProps {
  ticket: Ticket;
  waitingCount: number;
  onResolve: (id: string) => Promise<unknown>;
}

const timeSince = (date: number) => {
  const seconds = Math.max(0, Math.floor((Date.now() - date) / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
};

const formatEscalationReason = (reason: string) => {
  if (/no respondi[óo]\s+a\s+\//i.test(reason)) {
    return 'Sin conexión con la mesa de sonido';
  }
  return reason;
};

const ConnectionAlertCard: React.FC<ConnectionAlertCardProps> = ({
  ticket,
  waitingCount,
  onResolve,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleResolve = async () => {
    setBusy(true);
    setError(null);
    try {
      await onResolve(ticket.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al comprobar la conexión');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-brand-surface border-2 border-brand-danger rounded-lg p-5 shadow-lg shadow-red-950/30 animate-fade-in flex flex-col justify-between">
      <div>
        <div className="flex items-start justify-between gap-3 mb-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="h-3 w-3 rounded-full bg-brand-danger animate-pulse flex-shrink-0" />
            <h3 className="text-xl sm:text-2xl font-extrabold tracking-wide text-white uppercase">
              FALLO DE CONEXIÓN
            </h3>
          </div>
          <span className="text-sm text-brand-text-secondary tabular-nums flex-shrink-0">
            {timeSince(ticket.updatedAt)}
          </span>
        </div>

        {ticket.instrumentName && (
          <p className="text-sm font-semibold text-red-300 mb-3 tabular-nums">
            Mesa: {ticket.instrumentName}
          </p>
        )}

        {ticket.escalation_reason && (
          <p className="text-sm text-brand-text-secondary mb-3">
            {ticket.escalation_reason}
          </p>
        )}

        <div className="mb-4 p-3 rounded-md bg-amber-950/35 border border-amber-500/50 text-sm text-amber-200 tabular-nums">
          {waitingCount > 0
            ? `${waitingCount} ajuste(s) automático(s) en cola — se aplicarán solos al solucionar la conexión.`
            : 'No hay ajustes automáticos en cola en este momento.'}
        </div>
      </div>

      <div>
        <button
          disabled={busy}
          onClick={handleResolve}
          className="w-full bg-brand-success text-white font-bold py-2.5 px-4 rounded-md hover:bg-green-500 transition-colors disabled:opacity-50"
        >
          {busy ? 'Comprobando conexión...' : 'Conexión solucionada'}
        </button>

        {error && <p className="mt-2.5 text-sm text-brand-danger">{error}</p>}
      </div>
    </div>
  );
};

const TicketCard: React.FC<TicketCardProps> = ({
  ticket,
  onResolve,
  onAssign,
  onUndo,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error');
    } finally {
      setBusy(false);
    }
  };

  const isWaitingConnection = ticket.auto_state === 'waiting_connection';
  const isEscalated = ticket.status === TicketStatus.ESCALADO;
  const isAssigned = ticket.status === TicketStatus.ASIGNADO;
  const direction = ticket.problem === 'Bajar volumen' ? -1 : 1;
  const totalDb = (ticket.attempts ?? 0) * (ticket.step_db ?? 0.5) * direction;

  const badgeClass = isEscalated
    ? 'bg-red-500/20 text-red-400 border border-red-500/60'
    : isAssigned
      ? 'bg-blue-500/20 text-blue-400 border border-blue-500/60'
      : 'bg-yellow-500/20 text-yellow-300 border border-yellow-500/60';

  const hasDetails =
    (ticket.attempts ?? 0) > 0 ||
    (!isWaitingConnection && Boolean(ticket.escalation_reason));

  return (
    <div
      className={`bg-brand-surface p-4 rounded-lg shadow-lg border border-[var(--stage-border)] border-l-4 animate-fade-in ${
        isEscalated ? 'border-l-brand-danger' : 'border-l-brand-accent'
      }`}
    >
      <div className="flex justify-between items-start gap-3">
        <div>
          <p className="font-bold text-xl text-brand-text">
            {isEscalated && <span className="text-brand-danger mr-2">⚠</span>}
            {ticket.problem}
          </p>
          {ticket.instrumentName && (
            <p className="text-brand-secondary font-semibold">{ticket.instrumentName}</p>
          )}
          <p className="text-sm text-brand-text-secondary mt-1">
            {ticket.performerName}
          </p>
        </div>
        <div className="text-right flex-shrink-0">
          <p className="text-sm text-brand-text-secondary tabular-nums">{timeSince(ticket.updatedAt)}</p>
          <span
            className={`px-2 py-0.5 mt-1 inline-flex text-xs leading-5 font-semibold rounded-full ${badgeClass}`}
          >
            {ticket.status}
          </span>
        </div>
      </div>

      {isWaitingConnection && (
        <div className="mt-3 p-2.5 rounded bg-amber-950/35 border border-amber-500/50 text-sm text-amber-200">
          En cola automática · esperando reconexión con la mesa
        </div>
      )}

      {hasDetails && (
        <div className="mt-3 p-2.5 rounded bg-[var(--stage-surface-muted)] border border-[var(--stage-border)] text-sm text-brand-text-secondary">
          {(ticket.attempts ?? 0) > 0 && (
            <>
              <span className="font-semibold text-brand-accent">Ajuste automático:</span>{' '}
              <span className="tabular-nums">
                {ticket.attempts} intento(s), {totalDb > 0 ? '+' : ''}
                {totalDb.toFixed(1)} dB en canal {ticket.target_channel} → bus{' '}
                {ticket.target_bus}
              </span>
            </>
          )}
          {!isWaitingConnection && ticket.escalation_reason && (
            <p
              className={`${(ticket.attempts ?? 0) > 0 ? 'mt-1 ' : ''}text-brand-danger`}
            >
              {formatEscalationReason(ticket.escalation_reason)}
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {ticket.assignedTo ? (
          <button
            disabled={busy}
            onClick={() => run(() => onResolve(ticket.id))}
            className="flex-1 bg-brand-primary text-white font-bold py-2 px-4 rounded hover:bg-blue-600 disabled:opacity-50"
          >
            Marcar resuelto
          </button>
        ) : (
          <button
            disabled={busy}
            onClick={() => run(() => onAssign(ticket.id))}
            className="flex-1 bg-brand-primary text-white font-bold py-2 px-4 rounded hover:bg-blue-600 disabled:opacity-50"
          >
            Asignar a mi nombre
          </button>
        )}

        {(ticket.attempts ?? 0) > 0 && onUndo && (
          <button
            disabled={busy}
            onClick={() => run(() => onUndo(ticket.id))}
            className="bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] border border-[var(--stage-border)] text-brand-text font-bold py-2 px-4 rounded transition-colors disabled:opacity-50"
          >
            Deshacer ajustes
          </button>
        )}
      </div>
      {error && <p className="mt-2 text-sm text-brand-danger">{error}</p>}
    </div>
  );
};

const TicketInbox: React.FC = () => {
  const {
    tickets,
    updateTicketStatus,
    assignTicket,
    undoTicket,
  } = useDataContext();
  const { currentUser } = useAuth();

  const { actionable, waitingByMixer } = useMemo(() => {
    const list = tickets.filter((t) =>
      [
        TicketStatus.ABIERTO,
        TicketStatus.ASIGNADO,
        TicketStatus.ESCALADO,
      ].includes(t.status as TicketStatus)
    );
    list.sort((a, b) => {
      if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
      const aConn = a.performerId === CONNECTION_TICKET_PERFORMER_ID ? 1 : 0;
      const bConn = b.performerId === CONNECTION_TICKET_PERFORMER_ID ? 1 : 0;
      return aConn - bConn;
    });

    const waiting: Record<string, number> = {};
    for (const t of list) {
      if (
        t.performerId !== CONNECTION_TICKET_PERFORMER_ID &&
        t.auto_state === 'waiting_connection' &&
        t.mixer_id
      ) {
        waiting[t.mixer_id] = (waiting[t.mixer_id] ?? 0) + 1;
      }
    }

    return { actionable: list, waitingByMixer: waiting };
  }, [tickets]);

  const handleResolve = (ticketId: string) =>
    updateTicketStatus(ticketId, TicketStatus.RESUELTO);

  const handleAssignToMe = (ticketId: string) =>
    assignTicket(ticketId, currentUser?.name || 'Técnico');

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold mb-4">Tickets pendientes</h2>
        {actionable.length > 0 ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {actionable.map((ticket) =>
              ticket.performerId === CONNECTION_TICKET_PERFORMER_ID ? (
                <ConnectionAlertCard
                  key={ticket.id}
                  ticket={ticket}
                  waitingCount={ticket.mixer_id ? waitingByMixer[ticket.mixer_id] ?? 0 : 0}
                  onResolve={handleResolve}
                />
              ) : (
                <TicketCard
                  key={ticket.id}
                  ticket={ticket}
                  onResolve={handleResolve}
                  onAssign={handleAssignToMe}
                  onUndo={undoTicket}
                />
              )
            )}
          </div>
        ) : (
          <div className="text-center py-12 bg-brand-surface border border-[var(--stage-border)] rounded-lg">
            <p className="text-brand-text-secondary text-lg">
              Bandeja vacía. Todo en orden.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default TicketInbox;
