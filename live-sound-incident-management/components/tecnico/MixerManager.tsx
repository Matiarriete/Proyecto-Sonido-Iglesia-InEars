import React, { useEffect, useState } from 'react';
import { useDataContext } from '../../hooks/useData';
import { ConnectionTest, Mixer, MixerState, SyncNamesResult } from '../../types';
import { MIXER_MODEL_DEFAULTS, MIXER_MODELS } from '../../constants';

const MixerManager: React.FC = () => {
  const {
    mixers,
    addMixer,
    updateMixer,
    deleteMixer,
    testMixer,
    syncMixerNames,
    getMixerState,
    nudgeMixer,
  } = useDataContext();
  const [editing, setEditing] = useState<Mixer | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTest | null>(null);
  const [syncResult, setSyncResult] = useState<SyncNamesResult | null>(null);
  const [state, setState] = useState<MixerState | null>(null);
  const [channel, setChannel] = useState(1);
  const [bus, setBus] = useState(1);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (mixers.length === 0) {
      setEditing(null);
      setIsEditing(false);
      setTestResult(null);
      setSyncResult(null);
      setState(null);
      return;
    }
    if (!editing || !mixers.some((m) => m.id === editing.id)) {
      setEditing({ ...mixers[0] });
      setIsEditing(false);
      setTestResult(null);
      setSyncResult(null);
      setState(null);
    }
  }, [mixers, editing]);

  const modelSpec =
    MIXER_MODEL_DEFAULTS[(editing?.model || 'X32').toUpperCase()] ||
    MIXER_MODEL_DEFAULTS.X32;

  const change = <K extends keyof Mixer>(key: K, value: Mixer[K]) => {
    setEditing((prev) => (prev ? { ...prev, [key]: value } : prev));
    setMessage(null);
  };

  const handleModelChange = (nextModel: string) => {
    setEditing((prev) => {
      if (!prev) return prev;
      const prevDefaults =
        MIXER_MODEL_DEFAULTS[prev.model.toUpperCase()] || MIXER_MODEL_DEFAULTS.X32;
      const nextDefaults =
        MIXER_MODEL_DEFAULTS[nextModel.toUpperCase()] || MIXER_MODEL_DEFAULTS.X32;

      return {
        ...prev,
        model: nextModel,
        port: prev.port === prevDefaults.port ? nextDefaults.port : prev.port,
        bus_available:
          prev.bus_available === prevDefaults.buses
            ? nextDefaults.buses
            : Math.min(prev.bus_available, nextDefaults.buses),
      };
    });
    const nextDefaults =
      MIXER_MODEL_DEFAULTS[nextModel.toUpperCase()] || MIXER_MODEL_DEFAULTS.X32;
    setChannel((c) => Math.min(c, nextDefaults.channels));
    setBus((b) => Math.min(b, nextDefaults.buses));
    setMessage(null);
  };

  const handleSave = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await updateMixer(editing.id, editing);
      setIsEditing(false);
      setMessage('Configuración guardada.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Error al guardar');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleEdit = () => {
    if (isEditing) {
      handleSave();
    } else {
      setMessage(null);
      setIsEditing(true);
    }
  };

  const handleAdd = async () => {
    try {
      const created = await addMixer();
      setEditing({ ...created });
      setIsEditing(true);
      setTestResult(null);
      setState(null);
      setMessage(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Error al añadir la mesa');
    }
  };

  const handleDeleteCurrent = async () => {
    if (!editing) return;
    const name = mixers.find((m) => m.id === editing.id)?.name ?? editing.name;
    if (!window.confirm(`¿Eliminar la mesa "${name}"?`)) return;
    setBusy(true);
    try {
      await deleteMixer(editing.id);
      setEditing(null);
      setIsEditing(false);
      setTestResult(null);
      setState(null);
      setMessage(`Mesa "${name}" eliminada.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Error al eliminar la mesa');
    } finally {
      setBusy(false);
    }
  };

  const handleTest = async () => {
    if (!editing) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await testMixer(editing.id);
      setTestResult(result);
      setSyncResult(result.sync ?? null);
    } catch (error) {
      setTestResult({ ok: false, error: error instanceof Error ? error.message : 'Error' });
      setSyncResult(null);
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNames = async () => {
    if (!editing) return;
    setBusy(true);
    setMessage(null);
    try {
      const summary = await syncMixerNames(editing.id);
      setSyncResult(summary);
      setMessage('Nombres sincronizados correctamente desde la mesa.');
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Error al sincronizar nombres'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRead = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      setState(await getMixerState(editing.id, channel, bus));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Error al leer la mesa');
    } finally {
      setBusy(false);
    }
  };

  const handleNudge = async (db: number) => {
    if (!editing) return;
    setBusy(true);
    try {
      setState(await nudgeMixer(editing.id, channel, bus, db));
      setMessage(`Aplicado ${db > 0 ? '+' : ''}${db.toFixed(1)} dB.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Error al ajustar la mesa');
    } finally {
      setBusy(false);
    }
  };

  if (!editing) {
    return (
      <div>
        <h2 className="text-2xl font-bold mb-4">Mesa de sonido</h2>
        <div className="bg-brand-surface border border-[var(--stage-border)] p-6 rounded-lg">
          <p className="mb-4 text-brand-text-secondary">
            Todavía no hay ninguna mesa configurada.
          </p>
          <button
            onClick={handleAdd}
            className="bg-brand-primary text-white font-bold py-2 px-4 rounded"
          >
            Añadir mesa
          </button>
          {message && <p className="mt-3 text-brand-danger">{message}</p>}
        </div>
      </div>
    );
  }

  const field =
    'w-full bg-[var(--stage-input-bg)] text-white p-2 rounded border border-[var(--stage-border)] disabled:opacity-60 disabled:cursor-not-allowed';

  return (
    <div>
      <h2 className="text-2xl font-bold mb-4">Mesa de sonido</h2>

      <div className="flex flex-wrap gap-2 mb-4">
        {mixers.map((mixer) => (
          <button
            key={mixer.id}
            onClick={() => {
              const spec =
                MIXER_MODEL_DEFAULTS[(mixer.model || 'X32').toUpperCase()] ||
                MIXER_MODEL_DEFAULTS.X32;
              setEditing({ ...mixer });
              setChannel((c) => Math.min(c, spec.channels));
              setBus((b) => Math.min(b, spec.buses));
              setIsEditing(false);
              setTestResult(null);
              setSyncResult(null);
              setState(null);
            }}
            className={`px-3 py-2 rounded ${
              editing.id === mixer.id
                ? 'bg-brand-primary text-white'
                : 'bg-brand-surface border border-[var(--stage-border)] text-brand-text-secondary'
            }`}
          >
            {mixer.name}
          </button>
        ))}
        <button
          onClick={handleAdd}
          className="px-3 py-2 rounded bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] border border-[var(--stage-border)] text-brand-text transition-colors"
        >
          + Añadir mesa
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-brand-surface border border-[var(--stage-border)] p-5 rounded-lg">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h3 className="text-lg font-bold">Configuración</h3>
            {(editing.connection_alert_flag ?? 0) === 1 && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full border border-red-500/60 bg-red-500/20 text-red-300">
                Alerta de conexión activa
              </span>
            )}
          </div>
          <div className="space-y-3">
            <label className="block text-sm">
              Nombre
              <input
                className={field}
                value={editing.name}
                disabled={!isEditing}
                onChange={(e) => change('name', e.target.value)}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm">
                IP de la mesa
                <input
                  className={field}
                  value={editing.ip_address}
                  disabled={!isEditing}
                  onChange={(e) => change('ip_address', e.target.value)}
                  placeholder="192.168.1.10"
                />
              </label>
              <label className="block text-sm">
                Puerto OSC
                <input
                  type="number"
                  className={`${field} tabular-nums`}
                  value={editing.port}
                  disabled={!isEditing}
                  onChange={(e) => change('port', Number(e.target.value))}
                />
              </label>
            </div>
            <label className="block text-sm">
              Modelo
              <select
                className={field}
                value={editing.model}
                disabled={!isEditing}
                onChange={(e) => handleModelChange(e.target.value)}
              >
                {MIXER_MODELS.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm">
                Paso por intento (dB)
                <input
                  type="number"
                  step="0.1"
                  className={`${field} tabular-nums`}
                  value={editing.step_db}
                  disabled={!isEditing}
                  onChange={(e) => change('step_db', Number(e.target.value))}
                />
              </label>
              <label className="block text-sm">
                Intentos máximos
                <input
                  type="number"
                  min="1"
                  max="10"
                  className={`${field} tabular-nums`}
                  value={editing.max_attempts}
                  disabled={!isEditing}
                  onChange={(e) => change('max_attempts', Number(e.target.value))}
                />
              </label>
            </div>
            <label className="flex items-center space-x-2 text-sm">
              <input
                type="checkbox"
                checked={editing.auto_mode}
                disabled={!isEditing}
                onChange={(e) => change('auto_mode', e.target.checked)}
                className="h-4 w-4 disabled:opacity-60 disabled:cursor-not-allowed"
              />
              <span>Ajuste automático activado</span>
            </label>
            <p className="text-xs text-brand-text-secondary">
              {modelSpec.familyLabel}: {modelSpec.channels} canales, {modelSpec.buses} buses,
              puerto UDP {modelSpec.port}. Al pulsar <strong>Probar conexión</strong> se
              sincronizan automáticamente los nombres de canales y buses (creando usuarios e
              instrumentos si no existen).
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={handleToggleEdit}
                disabled={busy}
                className={`font-bold py-2 px-4 rounded disabled:opacity-50 ${
                  isEditing
                    ? 'bg-brand-primary text-white'
                    : 'bg-brand-accent text-gray-900'
                }`}
              >
                {isEditing ? 'Guardar' : 'Editar'}
              </button>
              <button
                onClick={handleTest}
                disabled={busy}
                className="bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] border border-[var(--stage-border)] text-brand-text font-bold py-2 px-4 rounded transition-colors disabled:opacity-50"
              >
                Probar conexión
              </button>
              <button
                onClick={handleSyncNames}
                disabled={busy}
                className="bg-brand-secondary text-white font-bold py-2 px-4 rounded disabled:opacity-50"
              >
                Sincronizar nombres
              </button>
            </div>
            {testResult && (
              <p className={`text-sm tabular-nums ${testResult.ok ? 'text-green-400' : 'text-brand-danger'}`}>
                {testResult.ok
                  ? `Conexión OK (${testResult.latency_ms} ms)`
                  : `Sin conexión: ${testResult.error}`}
              </p>
            )}
            {testResult?.sync_error && (
              <p className="text-xs text-brand-danger">
                Aviso de sincronización: {testResult.sync_error}
              </p>
            )}
            {syncResult && (
              <div className="p-3 rounded bg-[var(--stage-surface-muted)] border border-[var(--stage-border)] text-xs space-y-1">
                <p className="font-semibold text-brand-primary">
                  Sincronización de nombres ({syncResult.channels_found} canales,{' '}
                  {syncResult.buses_found} buses)
                </p>
                {syncResult.users_created.length > 0 && (
                  <p className="text-green-400">
                    Usuarios creados:{' '}
                    {syncResult.users_created
                      .map((u) => `${u.name} (Bus ${u.aux_bus})`)
                      .join(', ')}
                  </p>
                )}
                {syncResult.users_updated.length > 0 && (
                  <p className="text-brand-accent">
                    Usuarios actualizados:{' '}
                    {syncResult.users_updated
                      .map((u) => `${u.name} (Bus ${u.aux_bus})`)
                      .join(', ')}
                  </p>
                )}
                {syncResult.instruments_created.length > 0 && (
                  <p className="text-green-400">
                    Instrumentos creados:{' '}
                    {syncResult.instruments_created
                      .map((i) => `${i.name} (Ch ${i.channel})`)
                      .join(', ')}
                  </p>
                )}
                {syncResult.instruments_updated.length > 0 && (
                  <p className="text-brand-accent">
                    Instrumentos actualizados:{' '}
                    {syncResult.instruments_updated
                      .map((i) => `${i.name} (Ch ${i.channel})`)
                      .join(', ')}
                  </p>
                )}
                {syncResult.unassigned_users.length > 0 && (
                  <p className="text-brand-text-secondary">
                    Buses liberados:{' '}
                    {syncResult.unassigned_users
                      .map((u) => `${u.name} (era Bus ${u.previous_bus})`)
                      .join(', ')}
                  </p>
                )}
                {syncResult.unassigned_instruments.length > 0 && (
                  <p className="text-brand-text-secondary">
                    Canales liberados:{' '}
                    {syncResult.unassigned_instruments
                      .map((i) => `${i.name} (era Ch ${i.previous_channel})`)
                      .join(', ')}
                  </p>
                )}
                {syncResult.users_created.length === 0 &&
                  syncResult.users_updated.length === 0 &&
                  syncResult.instruments_created.length === 0 &&
                  syncResult.instruments_updated.length === 0 &&
                  syncResult.unassigned_users.length === 0 &&
                  syncResult.unassigned_instruments.length === 0 && (
                    <p className="text-brand-text-secondary">
                      Todo estaba ya actualizado (sin cambios nuevos).
                    </p>
                  )}
              </div>
            )}
            {message && <p className="text-sm text-brand-accent">{message}</p>}
          </div>
        </div>

        <div className="bg-brand-surface border border-[var(--stage-border)] p-5 rounded-lg">
          <h3 className="text-lg font-bold mb-4">Monitorizar y ajustar</h3>
          <p className="text-sm text-brand-text-secondary mb-4">
            Consulta un envío canal → bus y haz ajustes manuales. También quedan registrados.
          </p>
          <div className="grid grid-cols-2 gap-3 mb-4">
            <label className="block text-sm">
              Canal (1–{modelSpec.channels})
              <input
                type="number"
                min="1"
                max={modelSpec.channels}
                className={`${field} tabular-nums`}
                value={channel}
                onChange={(e) => setChannel(Number(e.target.value))}
              />
            </label>
            <label className="block text-sm">
              Bus (1–{modelSpec.buses})
              <input
                type="number"
                min="1"
                max={modelSpec.buses}
                className={`${field} tabular-nums`}
                value={bus}
                onChange={(e) => setBus(Number(e.target.value))}
              />
            </label>
          </div>
          <button
            onClick={handleRead}
            disabled={busy}
            className="w-full bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] border border-[var(--stage-border)] text-brand-text font-bold py-2 rounded mb-4 transition-colors disabled:opacity-50"
          >
            Leer estado
          </button>

          {state && (
            <div className="mb-4 p-3 rounded bg-[var(--stage-surface-muted)] border border-[var(--stage-border)]">
              <p className="text-lg font-bold text-brand-accent tabular-nums">
                {state.db.toFixed(1)} dB
              </p>
              <p className="text-sm text-brand-text-secondary tabular-nums">
                envío {state.send_on ? 'activo' : 'MUTEADO'} · nivel {state.level.toFixed(3)}
              </p>
            </div>
          )}

          <div className="grid grid-cols-4 gap-2">
            {[-1, -0.5, 0.5, 1].map((delta) => (
              <button
                key={delta}
                onClick={() => handleNudge(delta)}
                disabled={busy}
                className={`font-bold py-2 rounded border transition-colors tabular-nums text-sm disabled:opacity-50 ${
                  delta < 0
                    ? 'bg-[var(--stage-control-bg)] hover:bg-[var(--stage-control-hover)] border-[var(--stage-border)] text-brand-text'
                    : 'bg-brand-primary/20 hover:bg-brand-primary/35 border-brand-primary/60 text-brand-primary'
                }`}
              >
                {delta > 0 ? '+' : ''}
                {delta.toFixed(1)} dB
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 border-t border-[var(--stage-border)] pt-4">
        <button
          onClick={handleDeleteCurrent}
          disabled={busy || !editing}
          className="bg-brand-danger text-white font-bold py-2 px-4 rounded hover:bg-red-500 disabled:opacity-50"
        >
          Eliminar mesa seleccionada
        </button>
        <p className="mt-2 text-xs text-brand-text-secondary">
          Se borrará únicamente la mesa seleccionada; las demás quedarán intactas.
        </p>
      </div>
    </div>
  );
};

export default MixerManager;
