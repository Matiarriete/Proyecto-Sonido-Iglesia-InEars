import React, { useState } from 'react';
import { useDataContext } from '../../hooks/useData';
import { Instrument } from '../../types';

const InstrumentManager: React.FC = () => {
  const { instruments, addInstrument, updateInstrument } = useDataContext();
  const [newInstrumentName, setNewInstrumentName] = useState('');
  const [editingInstrument, setEditingInstrument] = useState<Instrument | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAddInstrument = async () => {
    if (!newInstrumentName.trim()) return;
    try {
      await addInstrument(newInstrumentName.trim());
      setNewInstrumentName('');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear');
    }
  };

  const handleUpdate = async () => {
    if (!editingInstrument) return;
    try {
      await updateInstrument(
        editingInstrument.id,
        editingInstrument.name,
        editingInstrument.isActive,
        editingInstrument.channel ?? null
      );
      setEditingInstrument(null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar');
    }
  };

  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Instrumentos</h2>

      <div className="bg-brand-surface border border-[var(--stage-border)] p-4 rounded-lg mb-6">
        <h3 className="text-lg font-semibold mb-2">Nuevo instrumento</h3>
        <div className="flex gap-2">
          <input
            type="text"
            value={newInstrumentName}
            onChange={(e) => setNewInstrumentName(e.target.value)}
            placeholder="p. ej. Guitarra"
            className="flex-grow bg-[var(--stage-input-bg)] text-white p-2 rounded-md border border-[var(--stage-border)] focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
          <button
            onClick={handleAddInstrument}
            className="bg-brand-primary text-white font-bold py-2 px-4 rounded-md hover:bg-blue-600 transition-colors"
          >
            Añadir
          </button>
        </div>
        <p className="mt-2 text-xs text-brand-text-secondary">
          Después pulsa Editar para asignar el canal de la mesa (1–32). Sin canal, los
          tickets de ese instrumento no se pueden ajustar automáticamente.
        </p>
      </div>

      <div className="bg-brand-surface border border-[var(--stage-border)] rounded-lg shadow-lg">
        <ul className="divide-y divide-[var(--stage-divider)]">
          {instruments.map((inst) => (
            <li key={inst.id} className="p-4 flex justify-between items-center">
              <div>
                <p className="font-semibold text-lg">{inst.name}</p>
                <span
                  className={`text-sm font-medium ${
                    inst.isActive ? 'text-green-400' : 'text-red-400'
                  }`}
                >
                  {inst.isActive ? 'Activo' : 'Inactivo'}
                </span>
                <span className="ml-3 text-sm text-brand-text-secondary tabular-nums">
                  Canal: {inst.channel ?? 'sin asignar'}
                </span>
              </div>
              <button
                onClick={() => setEditingInstrument({ ...inst })}
                className="text-sm bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] border border-[var(--stage-border)] text-brand-text font-bold py-1.5 px-3 rounded transition-colors"
              >
                Editar
              </button>
            </li>
          ))}
        </ul>
      </div>

      {error && <p className="mt-3 text-sm text-brand-danger">{error}</p>}

      {editingInstrument && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
          <div className="bg-brand-surface border border-[var(--stage-border)] p-6 rounded-lg shadow-xl w-full max-w-md">
            <h3 className="text-lg font-bold mb-4">Editar instrumento</h3>
            <input
              type="text"
              value={editingInstrument.name}
              onChange={(e) =>
                setEditingInstrument({ ...editingInstrument, name: e.target.value })
              }
              className="w-full bg-[var(--stage-input-bg)] border border-[var(--stage-border)] text-white p-2 rounded mb-4"
            />
            <label className="block text-sm mb-4">
              Canal en la mesa (1–32)
              <input
                type="number"
                min="1"
                max="32"
                value={editingInstrument.channel ?? ''}
                onChange={(e) =>
                  setEditingInstrument({
                    ...editingInstrument,
                    channel: e.target.value ? Number(e.target.value) : null,
                  })
                }
                className="w-full bg-[var(--stage-input-bg)] border border-[var(--stage-border)] text-white p-2 rounded mt-1 tabular-nums"
              />
            </label>
            <div className="flex items-center mb-4">
              <input
                type="checkbox"
                id="isActive"
                checked={editingInstrument.isActive}
                onChange={(e) =>
                  setEditingInstrument({
                    ...editingInstrument,
                    isActive: e.target.checked,
                  })
                }
                className="h-4 w-4 text-brand-primary bg-[var(--stage-input-bg)] border-[var(--stage-border)] rounded"
              />
              <label htmlFor="isActive" className="ml-2 block text-sm text-brand-text">
                Activo
              </label>
            </div>
            <div className="flex justify-end space-x-2">
              <button
                onClick={() => setEditingInstrument(null)}
                className="px-4 py-2 bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] border border-[var(--stage-border)] text-brand-text rounded transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleUpdate}
                className="px-4 py-2 bg-brand-primary hover:bg-blue-600 text-white rounded transition-colors"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InstrumentManager;
