import { useEffect, type ReactNode } from "react";
import { AuthProvider, useAuth } from "./auth.js";
import { AppShell } from "./AppShell.js";
import { LoginPage } from "./LoginPage.js";
import { CatalogPage } from "./CatalogPage.js";
import { BookDetailPage } from "./BookDetailPage.js";
import { MyLibraryPage } from "./MyLibraryPage.js";
import { StatsPage } from "./StatsPage.js";
import { ModerationPage } from "./ModerationPage.js";
import { NotFoundPage, UnauthorizedPage } from "./pages.js";
import { navigate, usePath } from "./router.js";

const PROTECTED_PATHS = new Set(["/catalog", "/my-library", "/my-library/stats", "/moderation"]);
const BOOKS_PREFIX = "/books/";

function isBooksPath(path: string): boolean {
  return path.startsWith(BOOKS_PREFIX);
}

function bookIsbnFrom(path: string): string | null {
  const candidate = path.slice(BOOKS_PREFIX.length);
  return /^[0-9]{13}$/.test(candidate) ? candidate : null;
}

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
    if (PROTECTED_PATHS.has(path) || isBooksPath(path)) {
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
  } else if (isBooksPath(path)) {
    const isbn13 = bookIsbnFrom(path);
    page = isbn13 ? <BookDetailPage isbn13={isbn13} /> : <NotFoundPage path={path} />;
  } else if (path === "/my-library") {
    page = <MyLibraryPage />;
  } else if (path === "/my-library/stats") {
    page = <StatsPage />;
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
