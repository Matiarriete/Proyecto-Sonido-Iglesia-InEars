import React, { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useDataContext } from '../../hooks/useData';
import { Instrument, PredefinedProblem, Ticket } from '../../types';
import { AUTO_PROBLEMS, PREDEFINED_PROBLEMS } from '../../constants';

interface CreateTicketFormProps {
  onTicketCreated: (ticket: Ticket) => void;
}

const CreateTicketForm: React.FC<CreateTicketFormProps> = ({ onTicketCreated }) => {
  const { currentUser } = useAuth();
  const { createTicket, instruments } = useDataContext();
  const [selectedProblem, setSelectedProblem] = useState<PredefinedProblem | null>(null);
  const [selectedInstrument, setSelectedInstrument] = useState<Instrument | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeInstruments = instruments.filter((inst) => inst.isActive);

  const handleSubmit = async () => {
    if (!currentUser || !selectedProblem) return;

    if (selectedProblem.type === 'instrument' && !selectedInstrument) {
      setError('Selecciona un instrumento para este problema.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const created = await createTicket(
        currentUser,
        selectedProblem.label,
        selectedProblem.type === 'instrument' ? selectedInstrument! : undefined
      );
      onTicketCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar la incidencia.');
      setIsSubmitting(false);
    }
  };

  const handleProblemClick = (problem: PredefinedProblem) => {
    setSelectedProblem(problem);
    setError(null);
    if (problem.type === 'generic') {
      setSelectedInstrument(null);
      return;
    }
    // Preseleccionar automáticamente el instrumento asignado al músico.
    if (currentUser?.instrumentId) {
      const ownInstrument = activeInstruments.find(
        (inst) => inst.id === currentUser.instrumentId
      );
      setSelectedInstrument(ownInstrument ?? null);
    }
  };

  return (
    <div className="bg-brand-surface border border-[var(--stage-border)] p-5 sm:p-6 rounded-lg shadow-lg">
      <h2 className="text-2xl font-bold mb-6 text-center text-brand-accent">
        Reportar incidencia
      </h2>

      <div className="mb-6">
        <h3 className="text-lg font-semibold mb-3 text-brand-text-secondary">
          1. Elige el problema:
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {PREDEFINED_PROBLEMS.map((problem) => {
            const isSelected = selectedProblem?.label === problem.label;
            const isAuto = AUTO_PROBLEMS.includes(problem.label);
            return (
              <button
                key={problem.label}
                onClick={() => handleProblemClick(problem)}
                className={`p-3 sm:p-4 text-center font-semibold rounded-md transition-all duration-200 min-h-[5.5rem] flex flex-col gap-1 items-center justify-center ${
                  isSelected
                    ? 'bg-brand-primary text-white ring-2 ring-offset-2 ring-offset-brand-surface ring-brand-primary'
                    : 'bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] border border-[var(--stage-border)]'
                }`}
              >
                <span>{problem.label}</span>
                {isAuto && (
                  <span
                    className={`text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded border ${
                      isSelected
                        ? 'bg-white/20 text-white border-white/30'
                        : 'bg-brand-primary/20 text-brand-primary border-brand-primary/40'
                    }`}
                  >
                    Auto
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {selectedProblem?.type === 'instrument' && (
        <div className="mb-6">
          <h3 className="text-lg font-semibold mb-3 text-brand-text-secondary">
            2. Selecciona el instrumento:
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {activeInstruments.map((inst) => {
              const isOwn = currentUser?.instrumentId === inst.id;
              return (
                <button
                  key={inst.id}
                  onClick={() => {
                    setSelectedInstrument(inst);
                    setError(null);
                  }}
                  className={`p-3 sm:p-4 text-center font-semibold rounded-md transition-all duration-200 min-h-[5rem] flex flex-col gap-1 items-center justify-center ${
                    selectedInstrument?.id === inst.id
                      ? 'bg-brand-secondary text-white ring-2 ring-offset-2 ring-offset-brand-surface ring-brand-secondary'
                      : 'bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] border border-[var(--stage-border)]'
                  }`}
                >
                  <span>{inst.name}</span>
                  {isOwn && (
                    <span className="text-[11px] font-medium opacity-80">
                      Tu instrumento
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {error && (
        <p className="mb-3 text-sm text-brand-danger text-center">{error}</p>
      )}

      <button
        onClick={handleSubmit}
        disabled={
          !selectedProblem ||
          (selectedProblem.type === 'instrument' && !selectedInstrument) ||
          isSubmitting
        }
        className="w-full mt-2 p-4 text-xl font-bold bg-brand-success text-white rounded-lg disabled:bg-[var(--stage-control-bg)] disabled:text-brand-text-secondary disabled:border disabled:border-[var(--stage-border)] disabled:cursor-not-allowed hover:bg-green-500 transition-colors"
      >
        {isSubmitting ? 'Enviando...' : 'Enviar aviso'}
      </button>
    </div>
  );
};

export default CreateTicketForm;