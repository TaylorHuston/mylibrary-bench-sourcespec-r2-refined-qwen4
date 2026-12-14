import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { fetchJson, type User } from "./api.js";

export type AuthState =
  | { status: "loading" }
  | { status: "signed-in"; user: User }
  | { status: "signed-out" };

export type LoginResult = { ok: true } | { ok: false; error: string };

type AuthApi = {
  state: AuthState;
  login: (email: string, password: string) => Promise<LoginResult>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  useEffect(() => {
    let alive = true;
    fetchJson<{ user?: User }>("/api/me")
      .then(({ status, body }) => {
        if (!alive) {
          return;
        }
        setState(
          status === 200 && body?.user
            ? { status: "signed-in", user: body.user }
            : { status: "signed-out" },
        );
      })
      .catch(() => {
        if (alive) {
          setState({ status: "signed-out" });
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  const login = async (email: string, password: string): Promise<LoginResult> => {
    const { status, body } = await fetchJson<{ user?: User }>(
      "/api/auth/login",
      { method: "POST", body: JSON.stringify({ email, password }) },
    );
    if (status === 200 && body?.user) {
      setState({ status: "signed-in", user: body.user });
      return { ok: true };
    }
    return {
      ok: false,
      error: body?.error ?? "Could not sign in. Please try again.",
    };
  };

  const logout = async (): Promise<void> => {
    try {
      await fetchJson("/api/auth/logout", { method: "POST" });
    } catch {
      // Signing out locally still counts even if the server call fails.
    }
    setState({ status: "signed-out" });
  };

  return (
    <AuthContext.Provider value={{ state, login, logout }}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
