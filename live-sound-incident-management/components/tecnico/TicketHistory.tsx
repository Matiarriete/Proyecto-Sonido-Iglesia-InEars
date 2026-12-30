import React, { useState, useMemo } from 'react';
import { useDataContext } from '../../hooks/useData';
import { TicketStatus } from '../../types';

const TicketHistory: React.FC = () => {
  const { tickets } = useDataContext();
  const [filter, setFilter] = useState<TicketStatus | 'All'>('All');

  const sortedTickets = useMemo(
    () => [...tickets].sort((a, b) => b.updatedAt - a.updatedAt),
    [tickets]
  );

  const filteredTickets = useMemo(() => {
    if (filter === 'All') {
      return sortedTickets;
    }
    return sortedTickets.filter((ticket) => ticket.status === filter);
  }, [filter, sortedTickets]);

  const getStatusColor = (status: TicketStatus) => {
    switch (status) {
      case TicketStatus.ABIERTO:
        return 'bg-yellow-500/20 text-yellow-400 border-yellow-500';
      case TicketStatus.RESUELTO:
        return 'bg-blue-500/20 text-blue-400 border-blue-500';
      case TicketStatus.CERRADO:
        return 'bg-green-500/20 text-green-400 border-green-500';
      case TicketStatus.AJUSTANDO:
        return 'bg-blue-500/20 text-blue-400 border-blue-500';
      case TicketStatus.ESCALADO:
        return 'bg-red-500/20 text-red-400 border-red-500';
      default:
        return 'bg-gray-500/20 text-gray-400 border-gray-500';
    }
  };

  const FilterButton = ({
    value,
    label,
  }: {
    value: TicketStatus | 'All';
    label: string;
  }) => (
    <button
      onClick={() => setFilter(value)}
      className={`whitespace-nowrap px-3 py-1 text-sm font-medium rounded-full transition-colors ${
        filter === value
          ? 'bg-brand-primary text-white'
          : 'bg-brand-surface border border-[var(--stage-border)] hover:bg-gray-700'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Historial de tickets</h2>

      <div className="flex flex-wrap gap-2 mb-4">
        <FilterButton value="All" label="Todos" />
        <FilterButton value={TicketStatus.ABIERTO} label="Abiertos" />
        <FilterButton value={TicketStatus.ASIGNADO} label="Asignados" />
        <FilterButton value={TicketStatus.AJUSTANDO} label="Ajustando" />
        <FilterButton value={TicketStatus.ESCALADO} label="Escalados" />
        <FilterButton value={TicketStatus.RESUELTO} label="Resueltos" />
        <FilterButton value={TicketStatus.CERRADO} label="Cerrados" />
      </div>

      <div className="bg-brand-surface border border-[var(--stage-border)] rounded-lg shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-700">
            <thead className="bg-gray-800">
              <tr>
                <th
                  scope="col"
                  className="px-6 py-3 text-left text-xs font-medium text-brand-text-secondary uppercase tracking-wider"
                >
                  Músico
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-left text-xs font-medium text-brand-text-secondary uppercase tracking-wider"
                >
                  Incidencia
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-left text-xs font-medium text-brand-text-secondary uppercase tracking-wider"
                >
                  Estado
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-left text-xs font-medium text-brand-text-secondary uppercase tracking-wider"
                >
                  Asignado a
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-left text-xs font-medium text-brand-text-secondary uppercase tracking-wider"
                >
                  Última actualización
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-700">
              {filteredTickets.map((ticket) => (
                <tr key={ticket.id}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-brand-text">
                    {ticket.performerName}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-brand-text">
                    {ticket.problem}{' '}
                    {ticket.instrumentName && `(${ticket.instrumentName})`}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span
                      className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full border ${getStatusColor(
                        ticket.status
                      )}`}
                    >
                      {ticket.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-brand-text">
                    {ticket.assignedTo || 'Sin asignar'}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-brand-text-secondary">
                    {new Date(ticket.updatedAt).toLocaleString('es-ES')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {filteredTickets.length === 0 && (
        <p className="text-center mt-4 text-brand-text-secondary">
          No hay tickets que coincidan con este filtro.
        </p>
      )}
    </div>
  );
};

export default TicketHistory;
