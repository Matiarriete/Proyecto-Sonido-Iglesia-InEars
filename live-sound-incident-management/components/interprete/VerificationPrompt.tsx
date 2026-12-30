import React, { useState } from 'react';
import { useDataContext } from '../../hooks/useData';
import { Ticket, TicketStatus } from '../../types';

interface VerificationPromptProps {
  ticket: Ticket;
}

/** El músico confirma que el ticket marcado como resuelto está realmente arreglado. */
const VerificationPrompt: React.FC<VerificationPromptProps> = ({ ticket }) => {
  const { updateTicketStatus } = useDataContext();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirmation = async (isResolved: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await updateTicketStatus(
        ticket.id,
        isResolved ? TicketStatus.CERRADO : TicketStatus.ABIERTO
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la respuesta');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-brand-surface p-8 rounded-lg shadow-lg text-center border-2 border-brand-primary">
      <h2 className="text-2xl font-bold mb-2 text-brand-primary">¿Está solucionado?</h2>
      <p className="text-lg text-brand-text-secondary mb-6">
        El ajuste automático o el técnico marcaron tu ticket como resuelto. ¿Oyes bien ahora?
      </p>

      <div className="mb-6 text-left bg-[var(--stage-surface-muted)] border border-[var(--stage-border)] p-4 rounded-md">
        <p className="text-md">
          <span className="font-bold text-brand-text-secondary">Problema:</span> {ticket.problem}
        </p>
        {ticket.instrumentName && (
          <p className="text-md">
            <span className="font-bold text-brand-text-secondary">Instrumento:</span>{' '}
            {ticket.instrumentName}
          </p>
        )}
      </div>

      <div className="flex flex-col-reverse sm:flex-row justify-center gap-3">
        <button
          onClick={() => handleConfirmation(false)}
          disabled={busy}
          className="w-full sm:w-1/2 p-4 text-lg font-bold bg-brand-danger text-white rounded-lg disabled:opacity-50 hover:bg-red-500 transition-colors"
        >
          No, sigue el problema
        </button>
        <button
          onClick={() => handleConfirmation(true)}
          disabled={busy}
          className="w-full sm:w-1/2 p-4 text-lg font-bold bg-brand-success text-white rounded-lg disabled:opacity-50 hover:bg-green-500 transition-colors"
        >
          Sí, está arreglado
        </button>
      </div>
      {error && <p className="mt-4 text-sm text-brand-danger">{error}</p>}
    </div>
  );
};

export default VerificationPrompt;
