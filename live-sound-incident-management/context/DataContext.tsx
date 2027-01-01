import React, {
  createContext,
  useState,
  ReactNode,
  useEffect,
  useRef,
  useCallback,
  useContext,
} from 'react';
import {
  Ticket,
  TicketStatus,
  Instrument,
  User,
  UserRole,
  Mixer,
  MixerAction,
  MixerConnectionStatus,
  MixerState,
  ConnectionTest,
  SyncNamesResult,
} from '../types';
import { API_BASE_URL, AuthContext } from './AuthContext';

export interface TicketAlert {
  id: string;
  ticket: Ticket;
  kind: 'escalated' | 'new';
}

interface ApiResponse<T> {
  data: T;
  count: number;
}

function getAuthHeaders(tokenOverride?: string | null): Record<string, string> {
  const token = tokenOverride ?? localStorage.getItem('authToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function apiFetch<T>(
  path: string,
  options?: RequestInit,
  token?: string | null
): Promise<ApiResponse<T>> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(token),
      ...(options?.headers || {}),
    },
  });

  if (!response.ok) {
    let detail = `Error HTTP ${response.status}`;
    try {
      const body = await response.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      // La respuesta no era JSON; conservamos el error HTTP.
    }
    throw new Error(detail);
  }
  return response.json();
}

function upsertById<T extends { id: string }>(items: T[], item: T, prepend = false): T[] {
  const idx = items.findIndex((existing) => existing.id === item.id);
  if (idx === -1) {
    return prepend ? [item, ...items] : [...items, item];
  }
  return items.map((existing) => (existing.id === item.id ? item : existing));
}

interface DataContextType {
  tickets: Ticket[];
  instruments: Instrument[];
  users: User[];
  mixers: Mixer[];
  isLoading: boolean;
  apiError: string | null;
  wsConnected: boolean;
  mixerStatus: MixerConnectionStatus;
  refreshMixerStatus: () => Promise<void>;
  lastAlert: TicketAlert | null;
  dismissAlert: () => void;

  createTicket: (performer: User, problem: string, instrument?: Instrument) => Promise<Ticket>;
  updateTicketStatus: (ticketId: string, status: TicketStatus) => Promise<void>;
  assignTicket: (ticketId: string, assignedTo: string) => Promise<void>;
  confirmTicket: (ticketId: string, improved: boolean) => Promise<Ticket>;
  takeoverTicket: (ticketId: string) => Promise<Ticket>;
  undoTicket: (ticketId: string) => Promise<{ ticket: Ticket; actions: MixerAction[] }>;
  getTicketActions: (ticketId: string) => Promise<MixerAction[]>;

  addInstrument: (name: string) => Promise<void>;
  updateInstrument: (id: string, name: string, isActive: boolean, channel?: number | null) => Promise<void>;
  addUser: (name: string) => Promise<void>;
  updateUser: (
    id: string,
    name: string,
    isActive: boolean,
    role: UserRole,
    instrumentId?: string | null,
    auxBus?: number | null,
    pin?: string
  ) => Promise<void>;

  addMixer: () => Promise<Mixer>;
  updateMixer: (id: string, changes: Partial<Mixer>) => Promise<void>;
  deleteMixer: (id: string) => Promise<void>;
  testMixer: (id: string) => Promise<ConnectionTest>;
  syncMixerNames: (id: string) => Promise<SyncNamesResult>;
  getMixerState: (id: string, channel: number, bus: number) => Promise<MixerState>;
  nudgeMixer: (
    id: string,
    channel: number,
    bus: number,
    db: number,
    ticketId?: string
  ) => Promise<MixerState>;
}

const noop = async () => {};

const emptySyncResult: SyncNamesResult = {
  channels_found: 0,
  buses_found: 0,
  instruments_created: [],
  instruments_updated: [],
  users_created: [],
  users_updated: [],
  unassigned_instruments: [],
  unassigned_users: [],
};

const defaultContextValue: DataContextType = {
  tickets: [],
  instruments: [],
  users: [],
  mixers: [],
  isLoading: true,
  apiError: null,
  wsConnected: false,
  mixerStatus: { state: 'unknown' },
  refreshMixerStatus: noop,
  lastAlert: null,
  dismissAlert: () => {},
  createTicket: async () => ({} as Ticket),
  updateTicketStatus: noop,
  assignTicket: noop,
  confirmTicket: async () => ({} as Ticket),
  takeoverTicket: async () => ({} as Ticket),
  undoTicket: async () => ({ ticket: {} as Ticket, actions: [] }),
  getTicketActions: async () => [],
  addInstrument: noop,
  updateInstrument: noop,
  addUser: noop,
  updateUser: noop,
  addMixer: async () => ({} as Mixer),
  updateMixer: noop,
  deleteMixer: noop,
  testMixer: async () => ({ ok: false }),
  syncMixerNames: async () => emptySyncResult,
  getMixerState: async () => ({ channel: 1, bus: 1, level: 0, db: 0, send_on: false }),
  nudgeMixer: async () => ({ channel: 1, bus: 1, level: 0, db: 0, send_on: false }),
};

export const DataContext = createContext<DataContextType>(defaultContextValue);

export const DataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const auth = useContext(AuthContext);
  const currentUser = auth?.currentUser ?? null;
  const authToken = auth?.authToken ?? null;

  const [tickets, setTickets] = useState<Ticket[]>([]);
  const ticketsRef = useRef<Ticket[]>([]);
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [mixers, setMixers] = useState<Mixer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [mixerStatus, setMixerStatus] = useState<MixerConnectionStatus>({
    state: 'unknown',
  });
  const checkingMixerRef = useRef(false);
  const [lastAlert, setLastAlert] = useState<TicketAlert | null>(null);

  const dismissAlert = useCallback(() => setLastAlert(null), []);

  const targetMixer = mixers.find((m) => m.auto_mode) ?? mixers[0] ?? null;

  const refreshMixerStatus = useCallback(async () => {
    if (currentUser?.role !== UserRole.TECNICO || !authToken) {
      setMixerStatus({ state: 'unknown' });
      return;
    }
    if (!targetMixer) {
      setMixerStatus({ state: 'none' });
      return;
    }
    if (checkingMixerRef.current) return;

    checkingMixerRef.current = true;
    const endpoint = `${targetMixer.ip_address}:${targetMixer.port}`;
    try {
      const res = await apiFetch<ConnectionTest>(
        `/mixers/${targetMixer.id}/test?sync_names=false`,
        { method: 'POST' },
        authToken
      );
      setMixerStatus({
        state: res.data.ok ? 'connected' : 'disconnected',
        mixerId: targetMixer.id,
        mixerName: targetMixer.name,
        endpoint,
        latencyMs: res.data.latency_ms ?? null,
        error: res.data.error ?? null,
      });
    } catch (error) {
      setMixerStatus({
        state: 'disconnected',
        mixerId: targetMixer.id,
        mixerName: targetMixer.name,
        endpoint,
        latencyMs: null,
        error: error instanceof Error ? error.message : 'Error de conexión',
      });
    } finally {
      checkingMixerRef.current = false;
    }
  }, [currentUser?.role, authToken, targetMixer]);

  // Comprobación periódica de la mesa activa para el indicador del técnico.
  useEffect(() => {
    if (currentUser?.role !== UserRole.TECNICO || !authToken) {
      setMixerStatus({ state: 'unknown' });
      return;
    }
    if (!targetMixer) {
      setMixerStatus({ state: 'none' });
      return;
    }
    void refreshMixerStatus();
    const interval = setInterval(() => {
      void refreshMixerStatus();
    }, 10000);
    return () => clearInterval(interval);
  }, [
    currentUser?.role,
    authToken,
    targetMixer?.id,
    targetMixer?.ip_address,
    targetMixer?.port,
    targetMixer?.model,
    targetMixer?.connection_alert_flag,
    refreshMixerStatus,
  ]);

  const fetchAll = useCallback(async () => {
    try {
      if (!currentUser) {
        await apiFetch<{ status: string }>('/health', undefined, null);
        setInstruments([]);
        ticketsRef.current = [];
        setTickets([]);
        setUsers([]);
        setMixers([]);
        setApiError(null);
        return;
      }

      const isTech = currentUser.role === UserRole.TECNICO && Boolean(authToken);
      const [inst, tick, usr, mix] = await Promise.all([
        apiFetch<Instrument[]>('/instruments/', undefined, authToken),
        apiFetch<Ticket[]>('/tickets/', undefined, authToken),
        isTech
          ? apiFetch<User[]>('/users/', undefined, authToken)
          : Promise.resolve({ data: [] as User[], count: 0 }),
        apiFetch<Mixer[]>('/mixers/', undefined, authToken),
      ]);
      setInstruments(inst.data);
      ticketsRef.current = tick.data;
      setTickets(tick.data);
      setUsers(usr.data);
      setMixers(mix.data);
      setApiError(null);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Error de conexión con la API');
    } finally {
      setIsLoading(false);
    }
  }, [currentUser, authToken]);

  // Carga inicial y polling de respaldo (30 s si WS activo, 5 s si no).
  useEffect(() => {
    fetchAll();
    const delay = wsConnected ? 30000 : 5000;
    const interval = setInterval(fetchAll, delay);
    return () => clearInterval(interval);
  }, [fetchAll, wsConnected]);

  // Conexión WebSocket en tiempo real con reconexión exponencial y ping.
  useEffect(() => {
    if (!currentUser) {
      setWsConnected(false);
      return;
    }

    let cancelled = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;
    let backoffMs = 1000;

    const baseWsUrl = `${API_BASE_URL.replace(/^http/i, 'ws')}/ws`;
    const wsUrl = authToken
      ? `${baseWsUrl}?token=${encodeURIComponent(authToken)}`
      : baseWsUrl;

    const clearPing = () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
    };

    const connect = () => {
      if (cancelled) return;
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        scheduleReconnect();
        return;
      }

      socket.onopen = () => {
        if (cancelled) return;
        backoffMs = 1000;
        setWsConnected(true);
        setApiError(null);
        clearPing();
        pingTimer = setInterval(() => {
          if (socket && socket.readyState === WebSocket.OPEN) {
            socket.send('ping');
          }
        }, 25000);
      };

      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data) as {
            type?: string;
            data?: unknown;
          };
          if (!message?.type || message.type === 'pong' || message.type === 'connected') {
            return;
          }

          if (message.type === 'ticket.created' && message.data) {
            const incoming = message.data as Ticket;
            const next = upsertById(ticketsRef.current, incoming, true);
            ticketsRef.current = next;
            setTickets(next);
            if (incoming.status === TicketStatus.ESCALADO) {
              setLastAlert({
                id: `${incoming.id}-${Date.now()}`,
                ticket: incoming,
                kind: 'escalated',
              });
            } else if (incoming.status === TicketStatus.ABIERTO) {
              setLastAlert({
                id: `${incoming.id}-${Date.now()}`,
                ticket: incoming,
                kind: 'new',
              });
            }
          } else if (message.type === 'ticket.updated' && message.data) {
            const incoming = message.data as Ticket;
            const previous = ticketsRef.current.find((t) => t.id === incoming.id);
            const next = upsertById(ticketsRef.current, incoming, true);
            ticketsRef.current = next;
            setTickets(next);
            if (
              incoming.status === TicketStatus.ESCALADO &&
              previous?.status !== TicketStatus.ESCALADO
            ) {
              setLastAlert({
                id: `${incoming.id}-${Date.now()}`,
                ticket: incoming,
                kind: 'escalated',
              });
            }
          } else if (message.type === 'instrument.updated' && message.data) {
            const inst = message.data as Instrument;
            setInstruments((prev) => upsertById(prev, inst));
          } else if (
            message.type === 'user.updated' &&
            message.data &&
            currentUser.role === UserRole.TECNICO
          ) {
            const usr = message.data as User;
            setUsers((prev) => upsertById(prev, usr, true));
          } else if (message.type === 'mixer.updated' && message.data) {
            const mx = message.data as Mixer;
            setMixers((prev) => upsertById(prev, mx));
          } else if (message.type === 'mixer.deleted' && message.data) {
            const deletedId = (message.data as { id?: string }).id;
            if (deletedId) {
              setMixers((prev) => prev.filter((m) => m.id !== deletedId));
            }
          }
        } catch {
          // Ignorar mensajes malformados.
        }
      };

      socket.onclose = () => {
        clearPing();
        setWsConnected(false);
        if (!cancelled) {
          scheduleReconnect();
        }
      };

      socket.onerror = () => {
        try {
          socket?.close();
        } catch {
          // Nada adicional.
        }
      };
    };

    const scheduleReconnect = () => {
      if (cancelled || reconnectTimer) return;
      const wait = backoffMs;
      backoffMs = Math.min(backoffMs * 2, 10000);
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, wait);
    };

    connect();

    return () => {
      cancelled = true;
      clearPing();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      try {
        socket?.close();
      } catch {
        // Nada adicional.
      }
    };
  }, [currentUser, authToken]);

  // ------------------------------------------------------------------
  // Tickets
  // ------------------------------------------------------------------
  const createTicket = async (
    performer: User,
    problem: string,
    instrument?: Instrument
  ): Promise<Ticket> => {
    const newTicket: Ticket = {
      id: `ticket-${Date.now()}`,
      performerId: performer.id,
      performerName: performer.name,
      problem,
      instrumentId: instrument?.id ?? null,
      instrumentName: instrument?.name ?? null,
      status: TicketStatus.ABIERTO,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      assignedTo: '',
      auto_state: 'none',
      attempts: 0,
      step_db: 0.5,
      max_attempts: 3,
    };

    const result = await apiFetch<Ticket>(
      '/tickets/',
      {
        method: 'POST',
        body: JSON.stringify(newTicket),
      },
      authToken
    );
    const next = upsertById(ticketsRef.current, result.data, true);
    ticketsRef.current = next;
    setTickets(next);
    return result.data;
  };

  const patchTicket = async (ticketId: string, changes: Partial<Ticket>) => {
    const ticket = ticketsRef.current.find((t) => t.id === ticketId);
    if (!ticket) throw new Error('No se encontró el ticket');
    const updated = { ...ticket, ...changes, updatedAt: Date.now() };
    const result = await apiFetch<Ticket>(
      `/tickets/${ticketId}`,
      {
        method: 'PUT',
        body: JSON.stringify(updated),
      },
      authToken
    );
    const next = upsertById(ticketsRef.current, result.data, true);
    ticketsRef.current = next;
    setTickets(next);
  };

  const updateTicketStatus = (ticketId: string, status: TicketStatus) =>
    patchTicket(ticketId, { status });

  const assignTicket = async (ticketId: string, assignedTo: string) => {
    await patchTicket(ticketId, {
      assignedTo,
      status: TicketStatus.ASIGNADO,
    });
  };

  const confirmTicket = async (ticketId: string, improved: boolean) => {
    const result = await apiFetch<Ticket>(
      `/tickets/${ticketId}/confirm`,
      {
        method: 'POST',
        body: JSON.stringify({ improved }),
      },
      authToken
    );
    const next = upsertById(ticketsRef.current, result.data, true);
    ticketsRef.current = next;
    setTickets(next);
    return result.data;
  };

  const takeoverTicket = async (ticketId: string) => {
    const result = await apiFetch<Ticket>(
      `/tickets/${ticketId}/takeover`,
      { method: 'POST' },
      authToken
    );
    const next = upsertById(ticketsRef.current, result.data, true);
    ticketsRef.current = next;
    setTickets(next);
    return result.data;
  };

  const undoTicket = async (ticketId: string) => {
    const response = await fetch(`${API_BASE_URL}/tickets/${ticketId}/undo`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(authToken),
      },
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body?.detail || 'No se pudieron deshacer los ajustes');
    }
    const result = await response.json();
    const ticket = result.data as Ticket;
    const next = upsertById(ticketsRef.current, ticket, true);
    ticketsRef.current = next;
    setTickets(next);
    return { ticket, actions: result.actions as MixerAction[] };
  };

  const getTicketActions = async (ticketId: string) => {
    const result = await apiFetch<MixerAction[]>(
      `/tickets/${ticketId}/actions`,
      undefined,
      authToken
    );
    return result.data;
  };

  // ------------------------------------------------------------------
  // Instrumentos y usuarios
  // ------------------------------------------------------------------
  const addInstrument = async (name: string) => {
    const instrument: Instrument = {
      id: `inst-${Date.now()}`,
      name,
      isActive: true,
      channel: null,
    };
    const result = await apiFetch<Instrument>(
      '/instruments/',
      {
        method: 'POST',
        body: JSON.stringify(instrument),
      },
      authToken
    );
    setInstruments((prev) => upsertById(prev, result.data));
  };

  const updateInstrument = async (
    id: string,
    name: string,
    isActive: boolean,
    channel?: number | null
  ) => {
    const instrument = instruments.find((i) => i.id === id);
    if (!instrument) throw new Error('Instrumento no encontrado');
    const updated = { ...instrument, name, isActive, channel: channel ?? null };
    const result = await apiFetch<Instrument>(
      `/instruments/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify(updated),
      },
      authToken
    );
    setInstruments((prev) => upsertById(prev, result.data));
  };

  const addUser = async (name: string) => {
    const user: User = {
      id: `user-${Date.now()}`,
      name,
      isActive: true,
      role: UserRole.INTERPRETE,
    };
    const result = await apiFetch<User>(
      '/users/',
      {
        method: 'POST',
        body: JSON.stringify(user),
      },
      authToken
    );
    setUsers((prev) => upsertById(prev, result.data, true));
  };

  const updateUser = async (
    id: string,
    name: string,
    isActive: boolean,
    role: UserRole,
    instrumentId?: string | null,
    auxBus?: number | null,
    pin?: string
  ) => {
    const user = users.find((u) => u.id === id);
    if (!user) throw new Error('Usuario no encontrado');
    const payload: Record<string, unknown> = {
      id: user.id,
      name,
      isActive,
      role,
      instrumentId: instrumentId ?? null,
      aux_bus: auxBus ?? null,
    };
    if (pin !== undefined) {
      payload.pin = pin;
    }
    const result = await apiFetch<User>(
      `/users/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      authToken
    );
    setUsers((prev) => upsertById(prev, result.data, true));
  };

  // ------------------------------------------------------------------
  // Mesa
  // ------------------------------------------------------------------
  const addMixer = async () => {
    const mixer: Mixer = {
      id: `mixer-${Date.now()}`,
      name: 'Nueva mesa',
      ip_address: '192.168.1.10',
      port: 10023,
      auto_mode: false,
      bus_available: 16,
      model: 'X32',
      step_db: 0.5,
      max_attempts: 3,
      min_db: -50,
      max_db: 10,
    };
    const result = await apiFetch<Mixer>(
      '/mixers/',
      {
        method: 'POST',
        body: JSON.stringify(mixer),
      },
      authToken
    );
    setMixers((prev) => upsertById(prev, result.data));
    return result.data;
  };

  const updateMixer = async (id: string, changes: Partial<Mixer>) => {
    const mixer = mixers.find((m) => m.id === id);
    if (!mixer) throw new Error('Mesa no encontrada');
    const result = await apiFetch<Mixer>(
      `/mixers/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify({ ...mixer, ...changes }),
      },
      authToken
    );
    setMixers((prev) => upsertById(prev, result.data));
  };

  const deleteMixer = async (id: string) => {
    await apiFetch<Mixer>(`/mixers/${id}`, { method: 'DELETE' }, authToken);
    setMixers((prev) => prev.filter((m) => m.id !== id));
  };

  const testMixer = async (id: string) => {
    const result = await apiFetch<ConnectionTest>(
      `/mixers/${id}/test`,
      { method: 'POST' },
      authToken
    );
    if (targetMixer?.id === id) {
      setMixerStatus({
        state: result.data.ok ? 'connected' : 'disconnected',
        mixerId: targetMixer.id,
        mixerName: targetMixer.name,
        endpoint: `${targetMixer.ip_address}:${targetMixer.port}`,
        latencyMs: result.data.latency_ms ?? null,
        error: result.data.error ?? null,
      });
    }
    if (result.data.sync) {
      await fetchAll();
    }
    return result.data;
  };

  const syncMixerNames = async (id: string) => {
    const result = await apiFetch<SyncNamesResult>(
      `/mixers/${id}/sync-names`,
      { method: 'POST' },
      authToken
    );
    await fetchAll();
    return result.data;
  };

  const getMixerState = (id: string, channel: number, bus: number) =>
    apiFetch<MixerState>(
      `/mixers/${id}/state?channel=${channel}&bus=${bus}`,
      undefined,
      authToken
    ).then((r) => r.data);

  const nudgeMixer = async (
    id: string,
    channel: number,
    bus: number,
    db: number,
    ticketId?: string
  ) => {
    const result = await apiFetch<MixerState>(
      `/mixers/${id}/nudge`,
      {
        method: 'POST',
        body: JSON.stringify({
          channel,
          bus,
          db,
          ticket_id: ticketId || null,
        }),
      },
      authToken
    );
    return result.data;
  };

  return (
    <DataContext.Provider
      value={{
        tickets,
        instruments,
        users,
        mixers,
        isLoading,
        apiError,
        wsConnected,
        mixerStatus,
        refreshMixerStatus,
        lastAlert,
        dismissAlert,
        createTicket,
        updateTicketStatus,
        assignTicket,
        confirmTicket,
        takeoverTicket,
        undoTicket,
        getTicketActions,
        addInstrument,
        updateInstrument,
        addUser,
        updateUser,
        addMixer,
        updateMixer,
        deleteMixer,
        testMixer,
        syncMixerNames,
        getMixerState,
        nudgeMixer,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};
