export function CatalogPage() {
  return (
    <section>
      <h1>Catalog</h1>
      <p>The shared catalog arrives in a later story.</p>
    </section>
  );
}

export function MyLibraryPage() {
  return (
    <section>
      <h1>My Library</h1>
      <p>Your personal shelves and reading progress arrive in a later story.</p>
    </section>
  );
}

export function ModerationPage() {
  return (
    <section>
      <h1>Moderation</h1>
      <p>Flagged-review moderation arrives in a later story.</p>
    </section>
  );
}

export function UnauthorizedPage() {
  return (
    <section>
      <h1>Not authorized</h1>
      <p>Your account does not have permission to view this page.</p>
    </section>
  );
}

export function NotFoundPage({ path }: { path: string }) {
  return (
    <section>
      <h1>Page not found</h1>
      <p>
        We couldn&apos;t find a page at <code>{path}</code>.
      </p>
      <p>
        <a href="/catalog">Go to the catalog</a>
      </p>
    </section>
  );
}
