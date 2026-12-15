// The catalog lives in src/CatalogPage.tsx (Story 02), the personal library
// in src/MyLibraryPage.tsx (Story 05), and the librarian moderation queue in
// src/ModerationPage.tsx (Story 08).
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
