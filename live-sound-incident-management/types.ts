export enum UserRole {
  INTERPRETE = 'INTERPRETE',
  TECNICO = 'TECNICO',
}

export enum TicketStatus {
  ABIERTO = 'Abierto',
  RESUELTO = 'Resuelto',
  CERRADO = 'Cerrado',
  ASIGNADO = 'Asignado',
  AJUSTANDO = 'Ajustando',
  ESCALADO = 'Escalado',
}

export type AutoState =
  | 'none'
  | 'adjusting'
  | 'resolved'
  | 'escalated'
  | 'waiting_connection'
  | 'disabled';

export interface Instrument {
  id: string;
  name: string;
  isActive: boolean;
  updatedAt?: number;
  channel?: number | null;
}

export interface Ticket {
  id: string;
  performerId: string;
  performerName: string;
  problem: string;
  instrumentId?: string | null;
  instrumentName?: string | null;
  status: TicketStatus;
  createdAt: number;
  updatedAt: number;
  assignedTo?: string | null;

  // Lazo automático
  auto_state?: AutoState | null;
  attempts?: number;
  max_attempts?: number;
  step_db?: number;
  target_channel?: number | null;
  target_bus?: number | null;
  escalation_reason?: string | null;
  last_action_at?: number | null;
  priority?: string;
  mixer_id?: string | null;
}

export interface User {
  id: string;
  name: string;
  isActive: boolean;
  instrumentId?: string | null;
  instrumentName?: string | null;
  role: UserRole;
  aux_bus?: number | null;
  has_pin?: boolean;
}

export interface Mixer {
  id: string;
  name: string;
  ip_address: string;
  port: number;
  auto_mode: boolean;
  bus_available: number;
  model: string;
  step_db: number;
  max_attempts: number;
  min_db: number;
  max_db: number;
  connection_alert_flag?: number;
}

export interface MixerAction {
  id: string;
  ticket_id?: string | null;
  mixer_id: string;
  channel: number;
  bus: number;
  address: string;
  level_before: number;
  level_after: number;
  db_delta: number;
  attempt: number;
  applied_at: number;
  reverted_at?: number | null;
  error?: string | null;
  actor: string;
  actor_id?: string | null;
  meta_data?: Record<string, unknown> | null;
}

export interface PredefinedProblem {
  label: string;
  type: 'generic' | 'instrument';
}

export interface MixerState {
  channel: number;
  bus: number;
  level: number;
  db: number;
  send_on: boolean;
}

export interface SyncNamesResult {
  channels_found: number;
  buses_found: number;
  instruments_created: Array<{ id: string; name: string; channel: number }>;
  instruments_updated: Array<{ id: string; name: string; channel: number }>;
  users_created: Array<{ id: string; name: string; aux_bus: number }>;
  users_updated: Array<{ id: string; name: string; aux_bus: number }>;
  unassigned_instruments: Array<{ id: string; name: string; previous_channel: number }>;
  unassigned_users: Array<{ id: string; name: string; previous_bus: number }>;
}

export interface ConnectionTest {
  ok: boolean;
  latency_ms?: number | null;
  ip?: string;
  port?: number;
  model?: string;
  error?: string;
  sync?: SyncNamesResult | null;
  sync_error?: string | null;
}

export interface MixerConnectionStatus {
  state: 'unknown' | 'none' | 'connected' | 'disconnected';
  mixerId?: string;
  mixerName?: string;
  endpoint?: string;
  latencyMs?: number | null;
  error?: string | null;
}
