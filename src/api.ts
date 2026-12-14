export type Role = "reader" | "librarian";

export type User = {
  id: number;
  email: string;
  name: string;
  role: Role;
};

export type ApiResult<T = unknown> = {
  status: number;
  body: (T & { error?: string }) | null;
};

/** Small same-origin JSON helper; cookies ride along automatically. */
export async function fetchJson<T = unknown>(
  path: string,
  init?: RequestInit,
): Promise<ApiResult<T>> {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  let body: (T & { error?: string }) | null = null;
  try {
    body = (await res.json()) as T & { error?: string };
  } catch {
    body = null;
  }
  return { status: res.status, body };
}
