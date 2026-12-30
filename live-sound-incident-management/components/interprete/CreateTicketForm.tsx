import React, { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useDataContext } from '../../hooks/useData';
import { Instrument, PredefinedProblem } from '../../types';
import { PREDEFINED_PROBLEMS } from '../../constants';

interface CreateTicketFormProps {
  onTicketCreated: () => void;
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
      await createTicket(
        currentUser,
        selectedProblem.label,
        selectedProblem.type === 'instrument' ? selectedInstrument! : undefined
      );
      onTicketCreated();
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
          {PREDEFINED_PROBLEMS.map((problem) => (
            <button
              key={problem.label}
              onClick={() => handleProblemClick(problem)}
              className={`p-3 sm:p-4 text-center font-semibold rounded-md transition-all duration-200 min-h-[5.5rem] flex items-center justify-center ${
                selectedProblem?.label === problem.label
                  ? 'bg-brand-primary text-white ring-2 ring-offset-2 ring-offset-brand-surface ring-brand-primary'
                  : 'bg-gray-700 hover:bg-gray-600'
              }`}
            >
              {problem.label}
            </button>
          ))}
        </div>
      </div>

      {selectedProblem?.type === 'instrument' && (
        <div className="mb-6">
          <h3 className="text-lg font-semibold mb-3 text-brand-text-secondary">
            2. Selecciona el instrumento:
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {activeInstruments.map((inst) => (
              <button
                key={inst.id}
                onClick={() => {
                  setSelectedInstrument(inst);
                  setError(null);
                }}
                className={`p-3 sm:p-4 text-center font-semibold rounded-md transition-all duration-200 min-h-[5rem] flex items-center justify-center ${
                  selectedInstrument?.id === inst.id
                    ? 'bg-brand-secondary text-white ring-2 ring-offset-2 ring-offset-brand-surface ring-brand-secondary'
                    : 'bg-gray-700 hover:bg-gray-600'
                }`}
              >
                {inst.name}
              </button>
            ))}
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
        className="w-full mt-2 p-4 text-xl font-bold bg-brand-success text-white rounded-lg disabled:bg-gray-500 disabled:cursor-not-allowed hover:bg-green-500 transition-colors"
      >
        {isSubmitting ? 'Enviando...' : 'Enviar aviso'}
      </button>
    </div>
  );
};

export default CreateTicketForm;