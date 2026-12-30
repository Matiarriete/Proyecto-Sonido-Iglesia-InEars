import { PredefinedProblem } from './types';

export const PREDEFINED_PROBLEMS: PredefinedProblem[] = [
  { label: 'Subir volumen', type: 'instrument' },
  { label: 'Bajar volumen', type: 'instrument' },
  { label: 'Más graves', type: 'instrument' },
  { label: 'Más agudos', type: 'instrument' },
  { label: 'Añadir reverb', type: 'instrument' },
  { label: 'Quitar reverb', type: 'instrument' },
  { label: 'No me oigo', type: 'generic' },
  { label: 'Acople (feedback)', type: 'generic' },
  { label: 'Sonido cortado', type: 'generic' },
];

/** Problemas que el backend puede ajustar automáticamente. */
export const AUTO_PROBLEMS = ['Subir volumen', 'Bajar volumen', 'No me oigo'];

/** Identificador de los tickets automáticos de fallo de conexión con la mesa. */
export const CONNECTION_TICKET_PERFORMER_ID = 'system-mixer-connection';

export const MIXER_MODELS = ['X32', 'M32', 'XR18', 'MR18'] as const;

export interface MixerModelDefaults {
  port: number;
  channels: number;
  buses: number;
  familyLabel: string;
}

export const MIXER_MODEL_DEFAULTS: Record<string, MixerModelDefaults> = {
  X32: { port: 10023, channels: 32, buses: 16, familyLabel: 'X32/M32' },
  M32: { port: 10023, channels: 32, buses: 16, familyLabel: 'X32/M32' },
  XR18: { port: 10024, channels: 16, buses: 6, familyLabel: 'XR18/MR18' },
  MR18: { port: 10024, channels: 16, buses: 6, familyLabel: 'XR18/MR18' },
};
