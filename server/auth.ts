import crypto from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import { prisma } from "./db.js";
import { verifyPassword } from "./passwords.js";

export const SESSION_COOKIE = "mylibrary_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // one week

export type AuthUser = {
  id: number;
  email: string;
  name: string;
  role: "reader" | "librarian";
};

type AuthedRequest = Request & { user?: AuthUser };

export function toAuthUser(user: {
  id: number;
  email: string;
  name: string;
  role: string;
}): AuthUser {
  return { id: user.id, email: user.email, name: user.name, role: user.role as AuthUser["role"] };
}

function parseCookies(header: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!header) {
    return cookies;
  }
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0) {
      const name = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      if (name) {
        cookies[name] = decodeURIComponent(value);
      }
    }
  }
  return cookies;
}

function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

async function findUserFromRequest(req: Request): Promise<AuthUser | null> {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) {
    return null;
  }
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt.getTime() < Date.now()) {
    return null;
  }
  return toAuthUser(session.user);
}

/** Reject unauthenticated API calls with 401; attach the signed-in user otherwise. */
export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const user = await findUserFromRequest(req);
  if (!user) {
    res.status(401).json({ error: "Sign-in required." });
    return;
  }
  (req as AuthedRequest).user = user;
  next();
}

/** After requireAuth: reject authenticated users whose role is insufficient with 403. */
export function requireRole(role: AuthUser["role"]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as AuthedRequest).user;
    if (!user) {
      res.status(401).json({ error: "Sign-in required." });
      return;
    }
    if (user.role !== role) {
      res.status(403).json({ error: "You are not authorized to view this." });
      return;
    }
    next();
  };
}

export function currentUser(req: Request): AuthUser | undefined {
  return (req as AuthedRequest).user;
}

export const authRouter = Router();

authRouter.post("/login", async (req: Request, res: Response) => {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  if (!email || !password.trim()) {
    res.status(400).json({ error: "Email and password are required." });
    return;
  }
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !verifyPassword(password, user.passwordHash)) {
    // Non-revealing: identical message for wrong password and unknown account.
    res.status(401).json({ error: "Invalid email or password." });
    return;
  }
  const token = crypto.randomBytes(32).toString("hex");
  await prisma.session.create({
    data: {
      tokenHash: hashToken(token),
      userId: user.id,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_MS,
  });
  res.json({ user: toAuthUser(user) });
});

authRouter.post("/logout", async (req: Request, res: Response) => {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  res.clearCookie(SESSION_COOKIE, { path: "/" });
  res.json({ ok: true });
});
