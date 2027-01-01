import React, { useRef, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useDataContext } from '../../hooks/useData';

type AccessMode = 'musico' | 'tecnico';

const LoginScreen: React.FC = () => {
  const { loginByName } = useAuth();
  const { apiError } = useDataContext();

  const [mode, setMode] = useState<AccessMode>('musico');
  const [name, setName] = useState('');
  const [pin, setPin] = useState('');
  const [pinRequired, setPinRequired] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pinInputRef = useRef<HTMLInputElement>(null);

  const showPinField = mode === 'tecnico' || pinRequired;

  const handleModeChange = (nextMode: AccessMode) => {
    setMode(nextMode);
    setPin('');
    setPinRequired(false);
    setError(null);
  };

  const handleNameChange = (value: string) => {
    setName(value);
    if (error) setError(null);
    if (mode === 'musico' && pinRequired) {
      setPinRequired(false);
      setPin('');
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = name.trim();
    if (!cleaned) {
      setError('Introduce tu nombre para acceder.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const result = await loginByName(cleaned, showPinField ? pin : undefined);
      if (!result.ok && result.pinRequired) {
        setPinRequired(true);
        setError(result.detail);
        setTimeout(() => pinInputRef.current?.focus(), 0);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo acceder ya que su nombre no está registrado.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md mx-auto">
        <img
          src="/icons/icon.svg"
          alt="Sonido Iglesia InEars"
          className="h-14 w-14 mx-auto mb-3 rounded-2xl shadow-lg"
        />
        <h1 className="text-3xl sm:text-4xl font-bold text-center mb-2 text-brand-primary">
          Sonido Iglesia InEars
        </h1>
        <p className="text-center text-brand-text-secondary mb-6">
          Introduce tu nombre para acceder
        </p>

        {apiError && (
          <div className="mb-4 p-3 rounded-lg bg-red-900/40 border border-brand-danger/50 text-red-300 text-sm text-center">
            Sin conexión con la API: {apiError}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="bg-brand-surface border border-[var(--stage-border)] p-6 rounded-xl shadow-2xl space-y-4"
        >
          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--stage-input-bg)] border border-[var(--stage-border)]"
            role="tablist"
            aria-label="Tipo de acceso"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'musico'}
              onClick={() => handleModeChange('musico')}
              className={`py-2 text-sm font-semibold rounded-md transition-colors ${
                mode === 'musico'
                  ? 'bg-brand-primary text-white'
                  : 'text-brand-text-secondary hover:text-brand-text'
              }`}
            >
              Músico
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'tecnico'}
              onClick={() => handleModeChange('tecnico')}
              className={`py-2 text-sm font-semibold rounded-md transition-colors ${
                mode === 'tecnico'
                  ? 'bg-brand-primary text-white'
                  : 'text-brand-text-secondary hover:text-brand-text'
              }`}
            >
              Técnico
            </button>
          </div>

          <div>
            <label
              htmlFor="login-name"
              className="block text-sm font-medium text-brand-text-secondary mb-1.5"
            >
              Nombre
            </label>
            <input
              id="login-name"
              type="text"
              autoFocus
              autoComplete="username"
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder={mode === 'tecnico' ? 'Ej. admin' : 'Ej. Matias'}
              className="w-full p-3 bg-[var(--stage-input-bg)] text-brand-text border border-[var(--stage-border)] rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
          </div>

          {showPinField && (
            <div>
              <label
                htmlFor="login-pin"
                className="block text-sm font-medium text-brand-text-secondary mb-1.5"
              >
                PIN de técnico
              </label>
              <input
                ref={pinInputRef}
                id="login-pin"
                type="password"
                inputMode="numeric"
                autoComplete="current-password"
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="PIN"
                className="w-full p-3 text-center text-xl tracking-widest tabular-nums bg-[var(--stage-input-bg)] text-brand-text border border-[var(--stage-border)] rounded-lg focus:outline-none focus:ring-2 focus:ring-brand-primary"
              />
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="p-3 rounded-lg bg-red-900/30 border border-brand-danger/50 text-sm text-brand-danger text-center"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="w-full py-3 px-4 rounded-lg bg-brand-primary hover:bg-blue-500 text-white font-bold transition-colors disabled:opacity-50"
          >
            {busy ? 'Comprobando...' : 'Entrar'}
          </button>

          <p className="text-xs text-brand-text-secondary text-center">
            Tu sesión quedará guardada en este dispositivo.
          </p>
        </form>
      </div>
    </div>
  );
};

export default LoginScreen;