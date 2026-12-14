import { useRef, useState, type FormEvent } from "react";
import { useAuth } from "./auth.js";

export function LoginPage() {
  const { login, state } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Guard against accidental double submissions while a sign-in is in flight.
    if (inFlight.current || state.status === "signed-in") {
      return;
    }
    const nextFieldErrors: { email?: string; password?: string } = {};
    if (!email.trim()) {
      nextFieldErrors.email = "Email is required.";
    }
    if (!password.trim()) {
      nextFieldErrors.password = "Password is required.";
    }
    if (nextFieldErrors.email || nextFieldErrors.password) {
      setFieldErrors(nextFieldErrors);
      setFormError(null);
      return;
    }
    setFieldErrors({});
    setFormError(null);
    inFlight.current = true;
    setSubmitting(true);
    const result = await login(email.trim(), password);
    if (!result.ok) {
      inFlight.current = false;
      setSubmitting(false);
      setFormError(result.error);
    }
    // On success the auth state flips and the router leaves the sign-in page.
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <h1>Sign in to MyLibrary</h1>
        <p className="login-hint">Use your local account to browse the catalog and your library.</p>
        <form onSubmit={(event) => void onSubmit(event)} noValidate>
          <div className="form-field">
            <label htmlFor="login-email">Email</label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={fieldErrors.email ? true : undefined}
              aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
            />
            {fieldErrors.email && (
              <p className="field-error" id="login-email-error" role="alert">
                {fieldErrors.email}
              </p>
            )}
          </div>
          <div className="form-field">
            <label htmlFor="login-password">Password</label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={fieldErrors.password ? true : undefined}
              aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
            />
            {fieldErrors.password && (
              <p className="field-error" id="login-password-error" role="alert">
                {fieldErrors.password}
              </p>
            )}
          </div>
          {formError && (
            <p className="form-error" role="alert">
              {formError}
            </p>
          )}
          <button type="submit" disabled={submitting}>
            {submitting ? "Signing in…" : "Sign in"}
          </button>
        </form>
      </div>
    </div>
  );
}
