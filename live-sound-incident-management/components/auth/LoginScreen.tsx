import React, { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { User, UserRole } from '../../types';
import { useDataContext } from '../../hooks/useData';

const LoginScreen: React.FC = () => {
  const { loginWithPin } = useAuth();
  const { users, instruments, apiError } = useDataContext();

  const [pinUser, setPinUser] = useState<User | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const performers = users.filter((u) => u.role === UserRole.INTERPRETE && u.isActive);
  const technicians = users.filter((u) => u.role === UserRole.TECNICO && u.isActive);

  const findInstrumentName = (instrumentId: string | null | undefined) => {
    const instrument = instruments.find((ins) => ins.id === instrumentId);
    return instrument ? instrument.name : 'Sin instrumento';
  };

  const handleSelectUser = async (user: User) => {
    setError(null);
    if (user.role === UserRole.TECNICO && user.has_pin) {
      setPin('');
      setPinUser(user);
      return;
    }

    setBusy(true);
    try {
      await loginWithPin(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitPin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!pinUser) return;
    setBusy(true);
    setError(null);
    try {
      await loginWithPin(pinUser, pin);
      setPinUser(null);
      setPin('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PIN incorrecto');
    } finally {
      setBusy(false);
    }
  };

  const UserButton: React.FC<{ user: User }> = ({ user }) => (
    <button
      onClick={() => handleSelectUser(user)}
      disabled={busy}
      className="group w-full text-left p-4 rounded-lg bg-brand-surface border border-[var(--stage-border)] hover:border-brand-primary hover:bg-brand-primary/15 focus:outline-none focus:ring-2 focus:ring-brand-primary transition-colors duration-200 disabled:opacity-60"
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-lg font-semibold group-hover:text-brand-primary transition-colors">
          {user.name}
        </p>
        {user.role === UserRole.TECNICO && user.has_pin && (
          <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--stage-control-bg)] text-brand-text-secondary border border-[var(--stage-border)]">
            PIN
          </span>
        )}
      </div>
      <p className="text-sm text-brand-text-secondary">
        {user.role === UserRole.TECNICO
          ? 'Técnico'
          : findInstrumentName(user.instrumentId)}
      </p>
    </button>
  );

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-4xl mx-auto">
        <img
          src="/icons/icon.svg"
          alt="Sonido Iglesia InEars"
          className="h-14 w-14 mx-auto mb-3 rounded-2xl shadow-lg"
        />
        <h1 className="text-3xl sm:text-4xl font-bold text-center mb-2 text-brand-primary">
          Sonido Iglesia InEars
        </h1>
        <p className="text-center text-brand-text-secondary mb-8">
          Selecciona tu perfil para entrar
        </p>

        {apiError && (
          <div className="mb-6 p-3 rounded bg-red-900/40 text-red-300 text-sm text-center">
            Sin conexión con la API: {apiError}
          </div>
        )}
        {error && !pinUser && (
          <div className="mb-6 p-3 rounded bg-red-900/40 text-red-300 text-sm text-center">
            {error}
          </div>
        )}

        <div className="grid md:grid-cols-2 gap-8">
          <div>
            <h2 className="text-2xl font-semibold mb-4 text-center md:text-left text-brand-accent">
              Músicos
            </h2>
            <div className="space-y-3">
              {performers.map((user) => (
                <UserButton key={user.id} user={user} />
              ))}
              {performers.length === 0 && (
                <p className="text-sm text-brand-text-secondary">
                  No hay músicos activos registrados.
                </p>
              )}
            </div>
          </div>
          <div>
            <h2 className="text-2xl font-semibold mb-4 text-center md:text-left text-brand-accent">
              Técnicos
            </h2>
            <div className="space-y-3">
              {technicians.map((user) => (
                <UserButton key={user.id} user={user} />
              ))}
              {technicians.length === 0 && (
                <p className="text-sm text-brand-text-secondary">
                  No hay técnicos activos registrados.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {pinUser && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
          <form
            onSubmit={handleSubmitPin}
            className="bg-brand-surface border border-[var(--stage-border)] p-6 rounded-xl shadow-2xl w-full max-w-sm"
          >
            <h3 className="text-xl font-bold mb-1 text-brand-primary">
              Acceso técnico
            </h3>
            <p className="text-sm text-brand-text-secondary mb-4">
              Introduce el PIN de <span className="font-semibold text-brand-text">{pinUser.name}</span>.
            </p>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="PIN"
              className="w-full p-3 text-center text-2xl tracking-widest tabular-nums bg-[var(--stage-input-bg)] text-white border border-[var(--stage-border)] rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-primary mb-3"
            />
            {error && (
              <p className="text-sm text-brand-danger mb-3 text-center">{error}</p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPinUser(null);
                  setPin('');
                  setError(null);
                }}
                disabled={busy}
                className="flex-1 py-2.5 px-4 rounded-lg bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] border border-[var(--stage-border)] text-brand-text font-semibold transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy || !pin.trim()}
                className="flex-1 py-2.5 px-4 rounded-lg bg-brand-primary hover:bg-blue-500 text-white font-bold disabled:opacity-50"
              >
                {busy ? 'Entrando...' : 'Entrar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default LoginScreen;