import React from 'react';
import { Ticket, TicketStatus } from '../../types';

interface MyTicketStatusProps {
  ticket: Ticket;
}

const getStatusBadgeClass = (status: TicketStatus) => {
  switch (status) {
    case TicketStatus.ESCALADO:
      return 'bg-red-500/20 text-red-400 border-red-500/60';
    case TicketStatus.RESUELTO:
    case TicketStatus.AJUSTANDO:
      return 'bg-blue-500/20 text-blue-400 border-blue-500/60';
    case TicketStatus.ASIGNADO:
      return 'bg-sky-500/20 text-sky-300 border-sky-500/60';
    case TicketStatus.CERRADO:
      return 'bg-green-500/20 text-green-400 border-green-500/60';
    default:
      return 'bg-yellow-500/20 text-yellow-300 border-yellow-500/60';
  }
};

const MyTicketStatus: React.FC<MyTicketStatusProps> = ({ ticket }) => {
  const isPending = ticket.status === TicketStatus.ABIERTO;
  const isConnectionError = ticket.auto_state === 'waiting_connection';
  const isEscalated = ticket.status === TicketStatus.ESCALADO;
  const isFriendlyEscalation = isConnectionError || isEscalated;

  const heading = isConnectionError
    ? '¡Aviso recibido! Ya vamos contigo'
    : isEscalated
      ? '¡Aviso enviado al técnico!'
      : 'Aviso enviado';

  const statusLabel = isConnectionError
    ? 'Esperando al técnico'
    : isEscalated
      ? 'Con el técnico'
      : ticket.status;

  const statusBadgeClass = isFriendlyEscalation
    ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
    : getStatusBadgeClass(ticket.status as TicketStatus);

  return (
    <div
      className={`bg-brand-surface border p-6 sm:p-8 rounded-lg shadow-lg text-center transition-all duration-300 ${
        isFriendlyEscalation
          ? 'border-amber-500/50'
          : 'border-[var(--stage-border)]'
      }`}
    >
      {isPending && (
        <div className="flex justify-center items-center mb-4">
          <svg
            className="animate-spin h-10 w-10 text-brand-accent"
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
          >
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path
              className="opacity-75"
              fill="currentColor"
              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
            />
          </svg>
        </div>
      )}
      {isFriendlyEscalation && (
        <div className="flex justify-center items-center mb-4">
          <div className="h-14 w-14 rounded-full bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-brand-accent">
            {isConnectionError ? (
              <svg
                className="h-7 w-7"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.8}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z"
                />
              </svg>
            ) : (
              <svg
                className="h-7 w-7"
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.8}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z"
                />
              </svg>
            )}
          </div>
        </div>
      )}
      <h2 className="text-2xl font-bold mb-3 text-brand-accent">{heading}</h2>
      {isConnectionError ? (
        <div className="space-y-2 text-base sm:text-lg text-brand-text-secondary mb-2">
          <p>
            Ahora mismo no pudimos ajustar tu mezcla automáticamente por un pequeño
            problema de conexión, pero ya avisamos al equipo de sonido.
          </p>
          <p className="text-brand-text">
            ¡Ten un poquito de paciencia! En cuanto vuelva la conexión o el técnico lo
            revise, tu ajuste se aplicará enseguida.
          </p>
        </div>
      ) : isEscalated ? (
        <p className="text-base sm:text-lg text-brand-text-secondary mb-2">
          No hemos podido ajustarlo de forma automática, pero el equipo de sonido ya tiene
          tu aviso. ¡Un poquito de paciencia, enseguida te ayudamos desde la mesa!
        </p>
      ) : (
        <p className="text-base sm:text-lg text-brand-text-secondary mb-2">
          {isPending
            ? 'Tu solicitud está siendo atendida por el técnico de sonido.'
            : 'El técnico ya ha recibido tu aviso. Espera un momento mientras lo revisa.'}
        </p>
      )}

      <div className="mt-6 text-left bg-[var(--stage-surface-muted)] border border-[var(--stage-border)] p-4 rounded-md space-y-1.5">
        <p className="text-md">
          <span className="font-bold text-brand-text-secondary">Problema:</span>{' '}
          {ticket.problem}
        </p>
        {ticket.instrumentName && (
          <p className="text-md">
            <span className="font-bold text-brand-text-secondary">Instrumento:</span>{' '}
            {ticket.instrumentName}
          </p>
        )}
        <p className="text-md flex items-center gap-2">
          <span className="font-bold text-brand-text-secondary">Estado:</span>
          <span
            className={`px-2 py-0.5 inline-flex text-xs leading-5 font-semibold rounded-full border ${statusBadgeClass}`}
          >
            {statusLabel}
          </span>
        </p>
      </div>
    </div>
  );
};

export default MyTicketStatus;
