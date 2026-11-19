import React, { useState } from 'react';
import { useDataContext } from '../../hooks/useData';
import { User, UserRole } from '../../types';

const UserManager: React.FC = () => {
  const { users, addUser, instruments, updateUser } = useDataContext();
  const [newUserName, setNewUserName] = useState('');
  const [editingUser, setEditingUser] = useState<User | null>(null);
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

  const handleUpdate = async () => {
    if (!editingUser) return;
    try {
      await updateUser(
        editingUser.id,
        editingUser.name,
        editingUser.isActive,
        editingUser.role,
        editingUser.instrumentId ?? null,
        editingUser.aux_bus ?? null
      );
      setEditingUser(null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar');
    }
  };

  const selectClass =
    'w-full p-2.5 mb-4 text-base border-2 border-gray-600 rounded-lg bg-gray-800 text-white';

  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Usuarios</h2>

      <div className="bg-brand-surface p-4 rounded-lg mb-6">
        <h3 className="text-lg font-semibold mb-2">Nuevo usuario</h3>
        <div className="flex space-x-2">
          <input
            type="text"
            value={newUserName}
            onChange={(e) => setNewUserName(e.target.value)}
            placeholder="p. ej. Juan"
            className="flex-grow bg-gray-800 text-white p-2 rounded-l-md focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
          <button
            onClick={handleAddUser}
            className="bg-brand-primary text-white font-bold py-2 px-4 rounded-r-md hover:bg-blue-600"
          >
            Añadir
          </button>
        </div>
      </div>

      <div className="bg-brand-surface rounded-lg shadow-lg">
        <ul className="divide-y divide-gray-700">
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
                  <span className="ml-3 text-sm text-brand-text-secondary">
                    Bus in-ear: {user.aux_bus ?? 'sin asignar'}
                  </span>
                )}
              </div>
              <button
                onClick={() => setEditingUser({ ...user })}
                className="text-sm bg-gray-600 hover:bg-gray-500 text-white font-bold py-1 px-3 rounded"
              >
                Editar
              </button>
            </li>
          ))}
        </ul>
      </div>

      {error && <p className="mt-3 text-sm text-brand-danger">{error}</p>}

      {editingUser && (
        <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50">
          <div className="bg-brand-surface p-6 rounded-lg shadow-xl w-full max-w-md">
            <h3 className="text-lg font-bold mb-4">Editar usuario</h3>
            <input
              type="text"
              value={editingUser.name}
              onChange={(e) =>
                setEditingUser({ ...editingUser, name: e.target.value })
              }
              className="w-full bg-gray-800 text-white p-2 rounded mb-4"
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
              {[UserRole.INTERPRETE, UserRole.TECNICO].map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>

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
                  className={selectClass}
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
                className="h-4 w-4 text-brand-primary bg-gray-700 border-gray-600 rounded"
              />
              <label htmlFor="isActive" className="ml-2 block text-sm text-brand-text">
                Activo
              </label>
            </div>
            <div className="flex justify-end space-x-2">
              <button
                onClick={() => setEditingUser(null)}
                className="px-4 py-2 bg-gray-600 rounded"
              >
                Cancelar
              </button>
              <button
                onClick={handleUpdate}
                className="px-4 py-2 bg-brand-primary rounded"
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
