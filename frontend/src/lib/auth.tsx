"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import {
  RegisterVerificationChallenge,
  loginApi,
  registerApi,
  verifyEmailApi,
} from "@/lib/api";

export interface AuthUser {
  user_id: string;
  email: string;
  name: string;
  role: "volunteer" | "donor" | "shelter_manager";
  shelter_id?: string;
  email_verified?: boolean;
}

interface AuthContextValue {
  token: string | null;
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (payload: {
    email: string;
    name: string;
    password: string;
    role: "volunteer" | "donor";
    dpdp_consent: boolean;
  }) => Promise<RegisterVerificationChallenge>;
  verifyEmail: (email: string, code: string) => Promise<AuthUser>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const SESSION_KEY = "kosa_auth_session_v1";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.token && parsed?.user) {
          setToken(parsed.token);
          setUser(parsed.user);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const persistSession = (nextToken: string, nextUser: AuthUser) => {
    setToken(nextToken);
    setUser(nextUser);
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token: nextToken, user: nextUser }));
    } catch {
      // Ignore storage errors
    }
  };

  const login = async (email: string, password: string) => {
    const res = await loginApi(email, password);
    persistSession(res.access_token, res.user);
    return res.user;
  };

  const register = async (payload: {
    email: string;
    name: string;
    password: string;
    role: "volunteer" | "donor";
    dpdp_consent: boolean;
  }) => {
    return registerApi(payload);
  };

  const verifyEmail = async (email: string, code: string) => {
    const res = await verifyEmailApi(email, code);
    persistSession(res.access_token, res.user);
    return res.user;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
  };

  return (
    <AuthContext.Provider value={{ token, user, login, register, verifyEmail, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
