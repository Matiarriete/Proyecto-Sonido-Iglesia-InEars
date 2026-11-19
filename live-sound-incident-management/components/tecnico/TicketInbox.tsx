import React, { useEffect, useState } from 'react';
import { useDataContext } from '../../hooks/useData';
import { useAuth } from '../../hooks/useAuth';
import { Ticket, TicketStatus } from '../../types';

interface TicketCardProps {
  ticket: Ticket;
  onResolve: (id: string) => Promise<unknown>;
  onAssign: (id: string) => Promise<unknown>;
  onUndo?: (id: string) => Promise<unknown>;
}

const timeSince = (date: number) => {
  const seconds = Math.max(0, Math.floor((Date.now() - date) / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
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

  const isEscalated = ticket.status === TicketStatus.ESCALADO;
  const direction = ticket.problem === 'Bajar volumen' ? -1 : 1;
  const totalDb = (ticket.attempts ?? 0) * (ticket.step_db ?? 0.5) * direction;

  return (
    <div
      className={`bg-brand-surface p-4 rounded-lg shadow-lg border-l-4 animate-fade-in ${
        isEscalated ? 'border-brand-danger' : 'border-brand-accent'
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
          <p className="text-sm text-brand-text-secondary">{timeSince(ticket.updatedAt)}</p>
          <span
            className={`px-2 py-1 mt-1 inline-flex text-xs leading-5 font-semibold rounded-full ${
              isEscalated
                ? 'bg-red-200 text-red-800'
                : 'bg-yellow-200 text-yellow-800'
            }`}
          >
            {ticket.status}
          </span>
        </div>
      </div>

      {(ticket.attempts ?? 0) > 0 && (
        <div className="mt-3 p-2 rounded bg-gray-900/50 text-sm text-brand-text-secondary">
          <span className="font-semibold text-brand-accent">Ajuste automático:</span>{' '}
          {ticket.attempts} intento(s), {totalDb > 0 ? '+' : ''}
          {totalDb.toFixed(1)} dB en canal {ticket.target_channel} → bus{' '}
          {ticket.target_bus}
          {ticket.escalation_reason && (
            <p className="mt-1 text-brand-danger">{ticket.escalation_reason}</p>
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
            className="bg-gray-600 text-white font-bold py-2 px-4 rounded hover:bg-gray-500 disabled:opacity-50"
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
    updateTicketAssignedTo,
    undoTicket,
  } = useDataContext();
  const { currentUser } = useAuth();

  const [actionable, setActionable] = useState<Ticket[]>([]);

  useEffect(() => {
    const sorted = [...tickets].sort((a, b) => b.updatedAt - a.updatedAt);
    setActionable(
      sorted.filter((t) =>
        [
          TicketStatus.ABIERTO,
          TicketStatus.ASIGNADO,
          TicketStatus.ESCALADO,
        ].includes(t.status as TicketStatus)
      )
    );
  }, [tickets]);

  const handleResolve = (ticketId: string) =>
    updateTicketStatus(ticketId, TicketStatus.RESUELTO);

  const handleAssignToMe = async (ticketId: string) => {
    await updateTicketAssignedTo(ticketId, currentUser?.name || 'Técnico');
    await updateTicketStatus(ticketId, TicketStatus.ASIGNADO);
  };

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-2xl font-bold mb-4">Tickets pendientes</h2>
        {actionable.length > 0 ? (
          <div className="space-y-4">
            {actionable.map((ticket) => (
              <TicketCard
                key={ticket.id}
                ticket={ticket}
                onResolve={handleResolve}
                onAssign={handleAssignToMe}
                onUndo={undoTicket}
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-12 bg-brand-surface rounded-lg">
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
