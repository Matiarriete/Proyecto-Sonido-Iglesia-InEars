import React, { createContext, useState, ReactNode, useEffect, useCallback } from 'react';
import { User, UserRole } from '../types';

export const API_BASE_URL =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`;

const USER_STORAGE_KEY = 'currentUser';
const TOKEN_STORAGE_KEY = 'authToken';

export type LoginResult =
  | { ok: true; user: User }
  | { ok: false; pinRequired: true; detail: string };

interface AuthContextType {
  currentUser: User | null;
  authToken: string | null;
  loginByName: (name: string, pin?: string) => Promise<LoginResult>;
  logout: () => void;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);

  const logout = useCallback(() => {
    setCurrentUser(null);
    setAuthToken(null);
    localStorage.removeItem(USER_STORAGE_KEY);
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }, []);

  useEffect(() => {
    const storedUser = localStorage.getItem(USER_STORAGE_KEY);
    const storedToken = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!storedUser) return;

    try {
      const parsedUser = JSON.parse(storedUser) as User;
      setCurrentUser(parsedUser);
      if (storedToken) {
        setAuthToken(storedToken);
      }

      if (parsedUser.role === UserRole.TECNICO) {
        if (!storedToken) {
          logout();
          return;
        }
        fetch(`${API_BASE_URL}/auth/me`, {
          headers: { Authorization: `Bearer ${storedToken}` },
        })
          .then(async (res) => {
            if (res.status === 401 || res.status === 403) {
              logout();
              return;
            }
            if (res.ok) {
              const body = await res.json();
              if (body?.data) {
                setCurrentUser(body.data);
                localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(body.data));
              }
            }
          })
          .catch(() => {
            // Si la API está temporalmente inaccesible, conservamos la sesión local.
          });
      } else if (parsedUser.role === UserRole.INTERPRETE) {
        fetch(`${API_BASE_URL}/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: parsedUser.id }),
        })
          .then(async (res) => {
            if (res.status === 403 || res.status === 404) {
              logout();
              return;
            }
            if (res.ok) {
              const body = await res.json();
              if (body?.data?.user) {
                setCurrentUser(body.data.user);
                localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(body.data.user));
              }
            }
          })
          .catch(() => {
            // Si la API está temporalmente inaccesible, conservamos la sesión local.
          });
      }
    } catch {
      logout();
    }
  }, [logout]);

  const loginByName = useCallback(
    async (name: string, pin?: string): Promise<LoginResult> => {
      const cleanedName = name.trim();
      const response = await fetch(`${API_BASE_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanedName,
          pin: pin !== undefined && pin !== '' ? pin : undefined,
        }),
      });

      if (!response.ok) {
        let detail = 'No se pudo iniciar sesión';
        let pinRequired = false;
        try {
          const body = await response.json();
          if (body?.detail) detail = String(body.detail);
          if (body?.pin_required === true) pinRequired = true;
        } catch {
          // Conservamos el mensaje genérico.
        }
        if (response.status === 401 && pinRequired) {
          return { ok: false, pinRequired: true, detail };
        }
        throw new Error(detail);
      }

      const result = await response.json();
      const loggedUser = result?.data?.user as User;
      const token = (result?.data?.token ?? null) as string | null;

      setCurrentUser(loggedUser);
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(loggedUser));

      if (token) {
        setAuthToken(token);
        localStorage.setItem(TOKEN_STORAGE_KEY, token);
      } else {
        setAuthToken(null);
        localStorage.removeItem(TOKEN_STORAGE_KEY);
      }

      return { ok: true, user: loggedUser };
    },
    []
  );

  return (
    <AuthContext.Provider value={{ currentUser, authToken, loginByName, logout }}>
      {children}
    </AuthContext.Provider>
  );
};
