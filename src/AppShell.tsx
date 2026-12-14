import { useAuth } from "./auth.js";
import { navigate } from "./router.js";
import type { MouseEvent, ReactNode } from "react";
import type { User } from "./api.js";

function linkTo(path: string) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
      return; // let the browser open it normally
    }
    event.preventDefault();
    navigate(path);
  };
}

/** Shell shown on every signed-in page: identity, role, navigation, sign-out. */
export function AppShell({ user, children }: { user: User; children: ReactNode }) {
  const { logout } = useAuth();
  return (
    <div className="app-shell">
      <header className="app-header">
        <nav aria-label="Primary">
          <span className="app-brand">MyLibrary</span>
          <ul className="nav-links">
            <li>
              <a href="/catalog" onClick={linkTo("/catalog")}>
                Catalog
              </a>
            </li>
            <li>
              <a href="/my-library" onClick={linkTo("/my-library")}>
                My Library
              </a>
            </li>
            {user.role === "librarian" && (
              <li>
                <a href="/moderation" onClick={linkTo("/moderation")}>
                  Moderation
                </a>
              </li>
            )}
          </ul>
          <div className="nav-user">
            <span className="nav-identity">{user.email}</span>
            <span className="nav-role">({user.role})</span>
            <button type="button" className="nav-signout" onClick={() => void logout()}>
              Sign out
            </button>
          </div>
        </nav>
      </header>
      <main className="app-main">{children}</main>
    </div>
  );
}
