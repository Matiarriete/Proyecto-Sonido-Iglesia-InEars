import React, { createContext, useState, ReactNode, useEffect, useRef } from 'react';
import {
  Ticket,
  TicketStatus,
  Instrument,
  User,
  UserRole,
  Mixer,
  MixerAction,
  MixerState,
  ConnectionTest,
} from '../types';

// En la iglesia los músicos entran desde móviles: usamos el host desde el
// que se sirve la web. VITE_API_URL permite apuntar a otro servidor.
const BASE_URL =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`;

interface ApiResponse<T> {
  data: T;
  count: number;
}

async function apiFetch<T>(
  path: string,
  options?: RequestInit
): Promise<ApiResponse<T>> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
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

interface DataContextType {
  tickets: Ticket[];
  instruments: Instrument[];
  users: User[];
  mixers: Mixer[];
  isLoading: boolean;
  apiError: string | null;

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
    auxBus?: number | null
  ) => Promise<void>;

  addMixer: () => Promise<Mixer>;
  updateMixer: (id: string, changes: Partial<Mixer>) => Promise<void>;
  deleteMixer: (id: string) => Promise<void>;
  testMixer: (id: string) => Promise<ConnectionTest>;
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

const defaultContextValue: DataContextType = {
  tickets: [],
  instruments: [],
  users: [],
  mixers: [],
  isLoading: true,
  apiError: null,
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
  getMixerState: async () => ({ channel: 1, bus: 1, level: 0, db: 0, send_on: false }),
  nudgeMixer: async () => ({ channel: 1, bus: 1, level: 0, db: 0, send_on: false }),
};

export const DataContext = createContext<DataContextType>(defaultContextValue);

export const DataProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  // Referencia con el último estado conocido: evita que dos acciones
  // consecutivas se pisen al enviar cada una el ticket completo en un PUT.
  const ticketsRef = useRef<Ticket[]>([]);
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [mixers, setMixers] = useState<Mixer[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const fetchAll = async () => {
    try {
      const [inst, tick, usr, mix] = await Promise.all([
        apiFetch<Instrument[]>('/instruments/'),
        apiFetch<Ticket[]>('/tickets/'),
        apiFetch<User[]>('/users/'),
        apiFetch<Mixer[]>('/mixers/'),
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
  };

  useEffect(() => {
    fetchAll();
    const interval = setInterval(fetchAll, 5000);
    return () => clearInterval(interval);
  }, []);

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

    const result = await apiFetch<Ticket>('/tickets/', {
      method: 'POST',
      body: JSON.stringify(newTicket),
    });
    ticketsRef.current = [result.data, ...ticketsRef.current];
    setTickets(ticketsRef.current);
    return result.data;
  };

  const patchTicket = async (ticketId: string, changes: Partial<Ticket>) => {
    const ticket = ticketsRef.current.find((t) => t.id === ticketId);
    if (!ticket) throw new Error('No se encontró el ticket');
    const updated = { ...ticket, ...changes, updatedAt: Date.now() };
    const result = await apiFetch<Ticket>(`/tickets/${ticketId}`, {
      method: 'PUT',
      body: JSON.stringify(updated),
    });
    const next = ticketsRef.current.map((t) =>
      t.id === ticketId ? result.data : t
    );
    ticketsRef.current = next;
    setTickets(next);
  };

  const updateTicketStatus = (ticketId: string, status: TicketStatus) =>
    patchTicket(ticketId, { status });

  // Asignar técnico y cambiar a "Asignado" en una sola petición: dos PUT
  // seguidos se pisaban entre sí y dejaban el ticket sin assignedTo.
  const assignTicket = async (ticketId: string, assignedTo: string) => {
    await patchTicket(ticketId, {
      assignedTo,
      status: TicketStatus.ASIGNADO,
    });
  };

  const confirmTicket = async (ticketId: string, improved: boolean) => {
    const result = await apiFetch<Ticket>(`/tickets/${ticketId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ improved }),
    });
    ticketsRef.current = ticketsRef.current.map((t) =>
      t.id === ticketId ? result.data : t
    );
    setTickets(ticketsRef.current);
    return result.data;
  };

  const takeoverTicket = async (ticketId: string) => {
    const result = await apiFetch<Ticket>(`/tickets/${ticketId}/takeover`, {
      method: 'POST',
    });
    ticketsRef.current = ticketsRef.current.map((t) =>
      t.id === ticketId ? result.data : t
    );
    setTickets(ticketsRef.current);
    return result.data;
  };

  const undoTicket = async (ticketId: string) => {
    const response = await fetch(`${BASE_URL}/tickets/${ticketId}/undo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body?.detail || 'No se pudieron deshacer los ajustes');
    }
    const result = await response.json();
    const ticket = result.data as Ticket;
    ticketsRef.current = ticketsRef.current.map((t) =>
      t.id === ticketId ? ticket : t
    );
    setTickets(ticketsRef.current);
    return { ticket, actions: result.actions as MixerAction[] };
  };

  const getTicketActions = async (ticketId: string) => {
    const result = await apiFetch<MixerAction[]>(`/tickets/${ticketId}/actions`);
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
    const result = await apiFetch<Instrument>('/instruments/', {
      method: 'POST',
      body: JSON.stringify(instrument),
    });
    setInstruments((prev) => [...prev, result.data]);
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
    const result = await apiFetch<Instrument>(`/instruments/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updated),
    });
    setInstruments((prev) => prev.map((i) => (i.id === id ? result.data : i)));
  };

  const addUser = async (name: string) => {
    const user: User = {
      id: `user-${Date.now()}`,
      name,
      isActive: true,
      role: UserRole.INTERPRETE,
    };
    const result = await apiFetch<User>('/users/', {
      method: 'POST',
      body: JSON.stringify(user),
    });
    setUsers((prev) => [...prev, result.data]);
  };

  const updateUser = async (
    id: string,
    name: string,
    isActive: boolean,
    role: UserRole,
    instrumentId?: string | null,
    auxBus?: number | null
  ) => {
    const user = users.find((u) => u.id === id);
    if (!user) throw new Error('Usuario no encontrado');
    const updated: User = { ...user, name, isActive, role, instrumentId, aux_bus: auxBus };
    const result = await apiFetch<User>(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(updated),
    });
    setUsers((prev) => prev.map((u) => (u.id === id ? result.data : u)));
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
    const result = await apiFetch<Mixer>('/mixers/', {
      method: 'POST',
      body: JSON.stringify(mixer),
    });
    setMixers((prev) => [...prev, result.data]);
    return result.data;
  };

  const updateMixer = async (id: string, changes: Partial<Mixer>) => {
    const mixer = mixers.find((m) => m.id === id);
    if (!mixer) throw new Error('Mesa no encontrada');
    const result = await apiFetch<Mixer>(`/mixers/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ ...mixer, ...changes }),
    });
    setMixers((prev) => prev.map((m) => (m.id === id ? result.data : m)));
  };

  const deleteMixer = async (id: string) => {
    await apiFetch<Mixer>(`/mixers/${id}`, { method: 'DELETE' });
    setMixers((prev) => prev.filter((m) => m.id !== id));
  };

  const testMixer = (id: string) =>
    apiFetch<ConnectionTest>(`/mixers/${id}/test`, { method: 'POST' }).then(
      (r) => r.data
    );

  const getMixerState = (id: string, channel: number, bus: number) =>
    apiFetch<MixerState>(`/mixers/${id}/state?channel=${channel}&bus=${bus}`).then(
      (r) => r.data
    );

  const nudgeMixer = async (
    id: string,
    channel: number,
    bus: number,
    db: number,
    ticketId?: string
  ) => {
    const result = await apiFetch<MixerState>(`/mixers/${id}/nudge`, {
      method: 'POST',
      body: JSON.stringify({
        channel,
        bus,
        db,
        ticket_id: ticketId || null,
      }),
    });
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
        getMixerState,
        nudgeMixer,
      }}
    >
      {children}
    </DataContext.Provider>
  );
};
