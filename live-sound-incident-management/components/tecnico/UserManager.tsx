import React, { useState } from 'react';
import { useDataContext } from '../../hooks/useData';
import { User, UserRole } from '../../types';

const UserManager: React.FC = () => {
  const { users, addUser, instruments, updateUser } = useDataContext();
  const [newUserName, setNewUserName] = useState('');
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [newPin, setNewPin] = useState('');
  const [clearPin, setClearPin] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddUser = async () => {
    if (!newUserName.trim()) return;
    try {
      await addUser(newUserName.trim());
      setNewUserName('');
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear');
    }
  };

  const openEdit = (user: User) => {
    setEditingUser({ ...user });
    setNewPin('');
    setClearPin(false);
    setError(null);
  };

  const handleUpdate = async () => {
    if (!editingUser) return;
    try {
      let pinPayload: string | undefined;
      if (editingUser.role === UserRole.TECNICO) {
        if (clearPin) {
          pinPayload = '';
        } else if (newPin.trim() !== '') {
          pinPayload = newPin.trim();
        }
      }

      await updateUser(
        editingUser.id,
        editingUser.name,
        editingUser.isActive,
        editingUser.role,
        editingUser.instrumentId ?? null,
        editingUser.aux_bus ?? null,
        pinPayload
      );
      setEditingUser(null);
      setNewPin('');
      setClearPin(false);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar');
    }
  };

  const selectClass =
    'w-full p-2.5 mb-4 text-base border border-[var(--stage-border)] rounded-lg bg-[var(--stage-input-bg)] text-white';

  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Usuarios</h2>

      <div className="bg-brand-surface border border-[var(--stage-border)] p-4 rounded-lg mb-6">
        <h3 className="text-lg font-semibold mb-2">Nuevo usuario</h3>
        <div className="flex gap-2">
          <input
            type="text"
            value={newUserName}
            onChange={(e) => setNewUserName(e.target.value)}
            placeholder="p. ej. Juan"
            className="flex-grow bg-[var(--stage-input-bg)] border border-[var(--stage-border)] text-white p-2 rounded-md focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
          <button
            onClick={handleAddUser}
            className="bg-brand-primary text-white font-bold py-2 px-4 rounded-md hover:bg-blue-600 transition-colors"
          >
            Añadir
          </button>
        </div>
      </div>

      <div className="bg-brand-surface border border-[var(--stage-border)] rounded-lg shadow-lg">
        <ul className="divide-y divide-[var(--stage-divider)]">
          {users.map((user) => (
            <li key={user.id} className="p-4 flex justify-between items-center">
              <div>
                <p className="font-semibold text-lg">{user.name}</p>
                <span
                  className={`text-sm font-medium ${
                    user.isActive ? 'text-green-400' : 'text-red-400'
                  }`}
                >
                  {user.isActive ? 'Activo' : 'Inactivo'}
                </span>
                {user.role === UserRole.INTERPRETE && (
                  <span className="ml-3 text-sm text-brand-text-secondary tabular-nums">
                    Bus in-ear: {user.aux_bus ?? 'sin asignar'}
                  </span>
                )}
                {user.role === UserRole.TECNICO && (
                  <span
                    className={`ml-3 text-xs px-2 py-0.5 rounded-full border ${
                      user.has_pin
                        ? 'border-green-600/60 text-green-300 bg-green-950/40'
                        : 'border-amber-600/60 text-amber-300 bg-amber-950/40'
                    }`}
                  >
                    {user.has_pin ? 'PIN configurado' : 'Sin PIN'}
                  </span>
                )}
              </div>
              <button
                onClick={() => openEdit(user)}
                className="text-sm bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] border border-[var(--stage-border)] text-brand-text font-bold py-1.5 px-3 rounded transition-colors"
              >
                Editar
              </button>
            </li>
          ))}
        </ul>
      </div>

      {error && <p className="mt-3 text-sm text-brand-danger">{error}</p>}

      {editingUser && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
          <div className="bg-brand-surface border border-[var(--stage-border)] p-6 rounded-lg shadow-xl w-full max-w-md">
            <h3 className="text-lg font-bold mb-4">Editar usuario</h3>
            <input
              type="text"
              value={editingUser.name}
              onChange={(e) =>
                setEditingUser({ ...editingUser, name: e.target.value })
              }
              className="w-full bg-[var(--stage-input-bg)] border border-[var(--stage-border)] text-white p-2 rounded mb-4"
            />

            <label htmlFor="role" className="block text-sm mb-1">
              Rol
            </label>
            <select
              id="role"
              className={selectClass}
              value={editingUser.role || ''}
              onChange={(e) =>
                setEditingUser({
                  ...editingUser,
                  role: e.target.value as UserRole,
                })
              }
            >
              <option value="">-- Selecciona --</option>
              <option value={UserRole.INTERPRETE}>Músico (INTERPRETE)</option>
              <option value={UserRole.TECNICO}>Técnico (TECNICO)</option>
            </select>

            {editingUser.role === UserRole.TECNICO && (
              <div className="mb-4 p-3 rounded-lg bg-[var(--stage-surface-muted)] border border-[var(--stage-border)]">
                <label htmlFor="techPin" className="block text-sm mb-1 font-medium">
                  PIN de acceso ({editingUser.has_pin ? 'configurado' : 'sin configurar'})
                </label>
                <input
                  id="techPin"
                  type="password"
                  inputMode="numeric"
                  disabled={clearPin}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder={
                    editingUser.has_pin
                      ? 'Dejar vacío para mantener el actual'
                      : 'Ej. 1234'
                  }
                  className="w-full bg-[var(--stage-input-bg)] text-white p-2 rounded border border-[var(--stage-border)] disabled:opacity-50 tabular-nums"
                />
                {editingUser.has_pin && (
                  <label className="mt-2 flex items-center text-xs text-brand-text-secondary">
                    <input
                      type="checkbox"
                      checked={clearPin}
                      onChange={(e) => {
                        setClearPin(e.target.checked);
                        if (e.target.checked) setNewPin('');
                      }}
                      className="h-3.5 w-3.5 mr-2"
                    />
                    Eliminar PIN actual
                  </label>
                )}
              </div>
            )}

            {editingUser.role === UserRole.INTERPRETE && (
              <>
                <label htmlFor="instrument" className="block text-sm mb-1">
                  Instrumento
                </label>
                <select
                  id="instrument"
                  className={selectClass}
                  value={editingUser.instrumentId || ''}
                  onChange={(e) =>
                    setEditingUser({
                      ...editingUser,
                      instrumentId: e.target.value || null,
                    })
                  }
                >
                  <option value="">-- Selecciona --</option>
                  {instruments.map((instrument) => (
                    <option key={instrument.id} value={instrument.id}>
                      {instrument.name}
                    </option>
                  ))}
                </select>

                <label htmlFor="auxBus" className="block text-sm mb-1">
                  Bus de monitores / in-ear (1–16)
                </label>
                <input
                  id="auxBus"
                  type="number"
                  min="1"
                  max="16"
                  value={editingUser.aux_bus ?? ''}
                  onChange={(e) =>
                    setEditingUser({
                      ...editingUser,
                      aux_bus: e.target.value ? Number(e.target.value) : null,
                    })
                  }
                  className={`${selectClass} tabular-nums`}
                />
                <p className="text-xs text-brand-text-secondary -mt-2 mb-4">
                  Sin bus asignado, los tickets de este músico no se ajustan automáticamente.
                </p>
              </>
            )}

            <div className="flex items-center mb-4">
              <input
                type="checkbox"
                id="isActive"
                checked={editingUser.isActive}
                onChange={(e) =>
                  setEditingUser({ ...editingUser, isActive: e.target.checked })
                }
                className="h-4 w-4 text-brand-primary bg-[var(--stage-input-bg)] border-[var(--stage-border)] rounded"
              />
              <label htmlFor="isActive" className="ml-2 block text-sm text-brand-text">
                Activo
              </label>
            </div>
            <div className="flex justify-end space-x-2">
              <button
                onClick={() => setEditingUser(null)}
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

export default UserManager;
