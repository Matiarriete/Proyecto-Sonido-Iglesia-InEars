import React, { createContext, useState, ReactNode, useEffect, useCallback } from 'react';
import { User, UserRole } from '../types';

export const API_BASE_URL =
  import.meta.env.VITE_API_URL || `http://${window.location.hostname}:8000`;

const USER_STORAGE_KEY = 'currentUser';
const TOKEN_STORAGE_KEY = 'authToken';

interface AuthContextType {
  currentUser: User | null;
  authToken: string | null;
  loginWithPin: (user: User, pin?: string) => Promise<void>;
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

      // Validar la sesión del técnico al arrancar para evitar acciones 401.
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
      }
    } catch {
      logout();
    }
  }, [logout]);

  const loginWithPin = useCallback(async (user: User, pin?: string) => {
    const response = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        user_id: user.id,
        pin: pin !== undefined && pin !== '' ? pin : undefined,
      }),
    });

    if (!response.ok) {
      let detail = 'No se pudo iniciar sesión';
      try {
        const body = await response.json();
        if (body?.detail) detail = String(body.detail);
      } catch {
        // Conservamos el mensaje genérico.
      }
      throw new Error(detail);
    }

    const result = await response.json();
    const loggedUser = (result?.data?.user || user) as User;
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
  }, []);

  return (
    <AuthContext.Provider value={{ currentUser, authToken, loginWithPin, logout }}>
      {children}
    </AuthContext.Provider>
  );
};
