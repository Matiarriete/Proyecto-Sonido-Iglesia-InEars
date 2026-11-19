import React, { useState, useEffect } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useDataContext } from '../../hooks/useData';
import { Ticket, TicketStatus } from '../../types';
import CreateTicketForm from './CreateTicketForm';
import MyTicketStatus from './MyTicketStatus';
import VerificationPrompt from './VerificationPrompt';
import TicketSubmittedSuccess from './TicketSubmittedSuccess';
import AutoAdjustPrompt from './AutoAdjustPrompt';

const InterpreteDashboard: React.FC = () => {
  const { currentUser } = useAuth();
  const { tickets, apiError } = useDataContext();
  const [myTicket, setMyTicket] = useState<Ticket | null>(null);
  const [showSuccess, setShowSuccess] = useState(false);

  useEffect(() => {
    if (!currentUser) return;

    const activeTicket = tickets
      .filter(
        (t) =>
          t.performerId === currentUser.id && t.status !== TicketStatus.CERRADO
      )
      .sort((a, b) => b.createdAt - a.createdAt)[0] || null;

    setMyTicket(activeTicket);
  }, [tickets, currentUser]);

  const handleTicketCreated = () => {
    setShowSuccess(true);
    setTimeout(() => setShowSuccess(false), 3000);
  };

  if (showSuccess) {
    return (
      <div className="max-w-2xl mx-auto">
        <TicketSubmittedSuccess />
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      {apiError && (
        <div className="mb-4 p-3 rounded bg-red-900/40 text-red-300 text-sm">
          Sin conexión con la API: {apiError}
        </div>
      )}

      {myTicket?.status === TicketStatus.AJUSTANDO ? (
        <AutoAdjustPrompt ticket={myTicket} />
      ) : myTicket?.status === TicketStatus.ESCALADO ||
        myTicket?.status === TicketStatus.ASIGNADO ? (
        <div>
          <MyTicketStatus ticket={myTicket} />
          <p className="mt-4 text-center text-brand-text-secondary">
            Un técnico va a revisarlo en la mesa.
          </p>
        </div>
      ) : myTicket?.status === TicketStatus.RESUELTO ? (
        <VerificationPrompt ticket={myTicket} />
      ) : myTicket ? (
        <MyTicketStatus ticket={myTicket} />
      ) : (
        <CreateTicketForm onTicketCreated={handleTicketCreated} />
      )}
    </div>
  );
};

export default InterpreteDashboard;
