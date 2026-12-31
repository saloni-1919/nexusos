import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  type ReactNode,
} from "react";
import { apiFetch } from "@/lib/csrf";

interface User {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
}

interface Organization {
  id: string;
  name: string;
  slug: string;
  role: string;
  logoUrl: string | null;
}

interface Workspace {
  id: string;
  name: string;
  slug: string;
}

interface AuthState {
  user: User | null;
  organizationId: string | null;
  workspaceId: string | null;
  organizations: Organization[];
  workspaces: Workspace[];
  isAuthenticated: boolean;
  isSuperAdmin: boolean;
  isLoading: boolean;
}

interface LoginResult {
  mfaRequired: boolean;
  challengeToken?: string;
}

interface LoginResponse {
  user: User;
  session?: { token: string };
  organizations: Organization[];
}

interface AuthContextType extends AuthState {
  login: (email: string, password: string) => Promise<LoginResult>;
  completeMfaLogin: (challengeToken: string, code: string) => Promise<void>;
  register: (data: {
    email: string;
    password: string;
    name: string;
    organizationName?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  switchOrganization: (orgId: string) => Promise<void>;
  switchWorkspace: (wsId: string) => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

const API_BASE = import.meta.env.VITE_API_BASE_URL || "";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    organizationId: null,
    workspaceId: null,
    organizations: [],
    workspaces: [],
    isAuthenticated: false,
    isSuperAdmin: false,
    isLoading: true,
  });

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch(`${API_BASE}/api/auth/me`, {
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        const isAuthenticated = Boolean(data.user);
        setState({
          user: data.user || null,
          organizationId: data.organizationId || null,
          workspaceId: data.workspaceId || null,
          organizations: data.organizations || [],
          workspaces: data.workspaces || [],
          isAuthenticated,
          isSuperAdmin: isAuthenticated && Boolean(data.isSuperAdmin),
          isLoading: false,
        });
        if (data.organizationId)
          localStorage.setItem("nexus-org", data.organizationId);
        if (data.workspaceId)
          localStorage.setItem("nexus-ws", data.workspaceId);
      } else {
        setState((s) => ({ ...s, isLoading: false, isAuthenticated: false }));
      }
    } catch {
      setState((s) => ({ ...s, isLoading: false, isAuthenticated: false }));
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void refreshUser();
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [refreshUser]);

  const finishLogin = async (data: LoginResponse) => {
    if (data.session?.token)
      localStorage.setItem("nexus_session", data.session.token);
    setState({
      user: data.user,
      organizationId: data.organizations[0]?.id || null,
      workspaceId: null,
      organizations: data.organizations || [],
      workspaces: [],
      isAuthenticated: true,
      isSuperAdmin: false,
      isLoading: false,
    });
    if (data.organizations[0]) {
      localStorage.setItem("nexus-org", data.organizations[0].id);
    }
    await refreshUser();
  };

  const login = async (email: string, password: string): Promise<LoginResult> => {
    const res = await apiFetch(`${API_BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error?.message || "Login failed");
    }
    const data = await res.json();
    if (data.mfaRequired) {
      return { mfaRequired: true, challengeToken: data.challengeToken };
    }
    await finishLogin(data);
    return { mfaRequired: false };
  };

  const completeMfaLogin = async (challengeToken: string, code: string) => {
    const res = await apiFetch(`${API_BASE}/api/auth/mfa/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ challengeToken, code }),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error?.message || "MFA verification failed");
    }
    await finishLogin(await res.json());
  };

  const register = async (data: {
    email: string;
    password: string;
    name: string;
    organizationName?: string;
  }) => {
    const res = await apiFetch(`${API_BASE}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error?.message || "Registration failed");
    }
    // Auto-login after registration
    await login(data.email, data.password);
  };

  const logout = async () => {
    await apiFetch(`${API_BASE}/api/auth/logout`, {
      method: "POST",
      credentials: "include",
    });
    setState({
      user: null,
      organizationId: null,
      workspaceId: null,
      organizations: [],
      workspaces: [],
      isAuthenticated: false,
      isSuperAdmin: false,
      isLoading: false,
    });
    localStorage.removeItem("nexus-org");
    localStorage.removeItem("nexus-ws");
    localStorage.removeItem("nexus_session");
  };

  const switchOrganization = async (orgId: string) => {
    const res = await apiFetch(`${API_BASE}/api/auth/switch-org`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ organizationId: orgId }),
    });
    if (!res.ok) throw new Error("Failed to switch organization");
    const data = await res.json();
    setState((s) => ({
      ...s,
      organizationId: data.organizationId,
      workspaceId: data.workspaceId,
      workspaces: data.workspaces,
    }));
    localStorage.setItem("nexus-org", data.organizationId);
    if (data.workspaceId) localStorage.setItem("nexus-ws", data.workspaceId);
  };

  const switchWorkspace = (wsId: string) => {
    setState((s) => ({ ...s, workspaceId: wsId }));
    localStorage.setItem("nexus-ws", wsId);
  };

  return (
    <AuthContext.Provider
      value={{
        ...state,
        login,
        completeMfaLogin,
        register,
        logout,
        switchOrganization,
        switchWorkspace,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
