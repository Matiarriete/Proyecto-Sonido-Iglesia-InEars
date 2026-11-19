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

export const MIXER_MODELS = ['X32', 'M32'];
