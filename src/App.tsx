import { useEffect, type ReactNode } from "react";
import { AuthProvider, useAuth } from "./auth.js";
import { AppShell } from "./AppShell.js";
import { LoginPage } from "./LoginPage.js";
import {
  CatalogPage,
  ModerationPage,
  MyLibraryPage,
  NotFoundPage,
  UnauthorizedPage,
} from "./pages.js";
import { navigate, usePath } from "./router.js";

const PROTECTED_PATHS = new Set(["/catalog", "/my-library", "/moderation"]);

function RedirectTo({ to }: { to: string }) {
  useEffect(() => {
    navigate(to, { replace: true });
  }, [to]);
  return (
    <div className="app-loading" role="status">
      Redirecting…
    </div>
  );
}

function SignedOutNotFound({ path }: { path: string }) {
  return (
    <div className="not-found-page">
      <span className="app-brand">MyLibrary</span>
      <main>
        <h1>Page not found</h1>
        <p>
          We couldn&apos;t find a page at <code>{path}</code>.
        </p>
        <p>
          <a href="/login">Go to the sign-in page</a>
        </p>
      </main>
    </div>
  );
}

function Routes() {
  const path = usePath();
  const { state } = useAuth();

  if (state.status === "loading") {
    return (
      <div className="app-loading" role="status">
        Loading…
      </div>
    );
  }

  if (state.status === "signed-out") {
    if (path === "/login") {
      return <LoginPage />;
    }
    if (PROTECTED_PATHS.has(path)) {
      return <RedirectTo to="/login" />;
    }
    return <SignedOutNotFound path={path} />;
  }

  const user = state.user;
  if (path === "/login") {
    return <RedirectTo to="/catalog" />;
  }

  let page: ReactNode;
  if (path === "/catalog") {
    page = <CatalogPage />;
  } else if (path === "/my-library") {
    page = <MyLibraryPage />;
  } else if (path === "/moderation") {
    page = user.role === "librarian" ? <ModerationPage /> : <UnauthorizedPage />;
  } else {
    page = <NotFoundPage path={path} />;
  }
  return <AppShell user={user}>{page}</AppShell>;
}

export function App() {
  return (
    <AuthProvider>
      <Routes />
    </AuthProvider>
  );
}
