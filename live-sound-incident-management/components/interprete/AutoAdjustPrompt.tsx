import React, { useState } from 'react';
import { useDataContext } from '../../hooks/useData';
import { Ticket } from '../../types';

interface AutoAdjustPromptProps {
  ticket: Ticket;
}

/**
 * Lazo de ajuste: el sistema ya subió/bajó 0.5 dB en el bus del músico
 * y espera a que confirme. No hay temporizador: el ticket espera hasta
 * que el músico conteste o el técnico tome el control.
 */
const AutoAdjustPrompt: React.FC<AutoAdjustPromptProps> = ({ ticket }) => {
  const { confirmTicket, takeoverTicket } = useDataContext();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingTakeover, setPendingTakeover] = useState(false);

  const attempts = ticket.attempts ?? 0;
  const maximum = ticket.max_attempts ?? 3;
  const step = ticket.step_db ?? 0.5;
  const applied = attempts * step;
  const direction = ticket.problem === 'Bajar volumen' ? -1 : 1;
  const changeLabel = `${direction > 0 ? 'Subido' : 'Bajado'} ${Math.abs(applied).toFixed(1)} dB`;

  const respond = async (improved: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await confirmTicket(ticket.id, improved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar la respuesta');
    } finally {
      setBusy(false);
    }
  };

  const callTechnician = async () => {
    setBusy(true);
    setError(null);
    try {
      await takeoverTicket(ticket.id);
      setPendingTakeover(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo avisar al técnico');
    } finally {
      setBusy(false);
    }
  };

  if (pendingTakeover) {
    return (
      <div className="bg-brand-surface p-8 rounded-lg shadow-lg text-center border-2 border-brand-accent">
        <h2 className="text-2xl font-bold mb-2 text-brand-accent">Técnico avisado</h2>
        <p className="text-lg text-brand-text-secondary">
          Hemos parado los ajustes automáticos. El técnico continuará desde la mesa.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-brand-surface p-8 rounded-lg shadow-lg text-center border-2 border-brand-primary">
      <h2 className="text-2xl font-bold mb-2 text-brand-primary">Ajustando tu mezcla</h2>
      <p className="text-lg text-brand-text-secondary mb-4">
        {ticket.instrumentName
          ? `Estamos ajustando "${ticket.instrumentName}" solo en tu in-ear.`
          : 'Estamos ajustando tu canal solo en tu in-ear.'}
      </p>

      <div className="mb-6 text-left bg-[var(--stage-surface-muted)] border border-[var(--stage-border)] p-4 rounded-md space-y-1">
        <p className="text-md tabular-nums">
          <span className="font-bold text-brand-text-secondary">Intento:</span>{' '}
          {attempts} de {maximum}
        </p>
        <p className="text-md">
          <span className="font-bold text-brand-text-secondary">Cambio aplicado:</span>{' '}
          <span className="font-semibold text-brand-accent tabular-nums">{changeLabel}</span>
        </p>
        <p className="text-md">
          <span className="font-bold text-brand-text-secondary">Problema:</span> {ticket.problem}
        </p>
      </div>

      <p className="text-xl font-semibold mb-6">¿Se oye bien ahora?</p>

      <div className="flex flex-col-reverse sm:flex-row justify-center gap-3">
        <button
          onClick={() => respond(false)}
          disabled={busy}
          className="w-full sm:w-1/2 p-4 text-lg font-bold bg-brand-danger text-white rounded-lg disabled:opacity-50 hover:bg-red-500 transition-colors"
        >
          {attempts >= maximum ? 'Sin mejora' : 'Sigue igual'}
        </button>
        <button
          onClick={() => respond(true)}
          disabled={busy}
          className="w-full sm:w-1/2 p-4 text-lg font-bold bg-brand-success text-white rounded-lg disabled:opacity-50 hover:bg-green-500 transition-colors"
        >
          Sí, se oye bien
        </button>
      </div>

      <button
        onClick={callTechnician}
        disabled={busy}
        className="mt-4 w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-lg border border-[var(--stage-border)] bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] text-sm font-semibold text-brand-text transition-colors disabled:opacity-50"
      >
        Que venga el técnico
      </button>

      {error && <p className="mt-4 text-sm text-brand-danger">{error}</p>}
    </div>
  );
};

export default AutoAdjustPrompt;
