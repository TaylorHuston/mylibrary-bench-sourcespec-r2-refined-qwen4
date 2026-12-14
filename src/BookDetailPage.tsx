import { useEffect, useState, type FormEvent } from "react";
import { fetchJson } from "./api.js";
import { useAuth } from "./auth.js";
import { navigate } from "./router.js";
import type { Book, Shelf } from "./book-types.js";
import { ShelfPanel } from "./ShelfPanel.js";
import { ReviewPanel } from "./ReviewPanel.js";

type EditFields = {
  title: string;
  authors: string;
  pageCount: string;
  publishYear: string;
  description: string;
  coverUrl: string;
};

function toEditFields(book: Book): EditFields {
  return {
    title: book.title,
    authors: book.authors.join(", "),
    pageCount: book.pageCount === null ? "" : String(book.pageCount),
    publishYear: book.publishYear === null ? "" : String(book.publishYear),
    description: book.description ?? "",
    coverUrl: book.coverUrl ?? "",
  };
}

/** Book detail at /books/:isbn13 with full metadata and librarian curation. */
export function BookDetailPage({ isbn13 }: { isbn13: string }) {
  const { state } = useAuth();
  const isLibrarian = state.status === "signed-in" && state.user.role === "librarian";

  const [book, setBook] = useState<Book | null>(null);
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Bumped whenever the shelf changes so the review panel's summary refreshes
  // (a switch to did-not-finish changes which ratings count publicly).
  const [reviewReloadKey, setReviewReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setEditing(false);
    setConfirmingDelete(false);
    setActionError(null);
    fetchJson<{ book?: Book }>(`/api/books/${isbn13}`).then(({ status, body }) => {
      if (!alive) {
        return;
      }
      setLoading(false);
      if (status === 200 && body?.book) {
        setBook(body.book);
        setNotFound(false);
        // The signed-in user's own shelf entry for this book (private to them).
        fetchJson<{ shelf?: Shelf | null }>(`/api/shelves/${isbn13}`).then(({ body: shelfBody }) => {
          if (alive) {
            setShelf(shelfBody?.shelf ?? null);
          }
        });
      } else {
        setBook(null);
        setNotFound(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [isbn13]);

  if (loading) {
    return (
      <div className="app-loading" role="status">
        Loading…
      </div>
    );
  }

  if (notFound || !book) {
    return (
      <section>
        <h1>Book not found</h1>
        <p>
          We couldn&apos;t find a book with ISBN <code>{isbn13}</code> in the catalog.
        </p>
        <p>
          <a href="/catalog">Go to the catalog</a>
        </p>
      </section>
    );
  }

  async function saveMetadata(event: FormEvent, fields: EditFields): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    setActionError(null);
    const { status, body } = await fetchJson<{ book?: Book; error?: string }>(
      `/api/books/${isbn13}`,
      {
        method: "PUT",
        body: JSON.stringify({
          title: fields.title,
          authors: fields.authors,
          pageCount: fields.pageCount === "" ? null : Number(fields.pageCount),
          publishYear: fields.publishYear === "" ? null : Number(fields.publishYear),
          description: fields.description,
          coverUrl: fields.coverUrl,
        }),
      },
    );
    setBusy(false);
    if (status === 200 && body?.book) {
      setBook(body.book);
      setEditing(false);
      return;
    }
    setActionError(body?.error ?? "Could not save the changes. Please try again.");
  }

  async function deleteBook(): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setActionError(null);
    const { status, body } = await fetchJson<{ error?: string }>(`/api/books/${isbn13}`, {
      method: "DELETE",
    });
    setBusy(false);
    if (status === 200) {
      navigate("/catalog");
      return;
    }
    setConfirmingDelete(false);
    setActionError(
      body?.error ?? "Could not delete the book. Please try again.",
    );
  }

  // Shared content warnings: librarian-only mutations, visible to all readers.
  async function addWarning(label: string): Promise<void> {
    if (busy || !label.trim()) {
      return;
    }
    setBusy(true);
    setActionError(null);
    const { status, body } = await fetchJson<{
      contentWarnings?: string[];
      error?: string;
    }>(`/api/books/${isbn13}/warnings`, {
      method: "POST",
      body: JSON.stringify({ label }),
    });
    setBusy(false);
    if ((status === 200 || status === 201) && body?.contentWarnings && book) {
      setBook({ ...book, contentWarnings: body.contentWarnings });
      return;
    }
    setActionError(body?.error ?? "Could not add that warning. Please try again.");
  }

  async function removeWarning(label: string): Promise<void> {
    if (busy || !book) {
      return;
    }
    setBusy(true);
    setActionError(null);
    const { status, body } = await fetchJson<{
      contentWarnings?: string[];
      error?: string;
    }>(`/api/books/${isbn13}/warnings`, {
      method: "DELETE",
      body: JSON.stringify({ label }),
    });
    setBusy(false);
    if (status === 200 && body?.contentWarnings) {
      setBook({ ...book, contentWarnings: body.contentWarnings });
      return;
    }
    setActionError(body?.error ?? "Could not remove that warning. Please try again.");
  }

  return (
    <section className="book-detail">
      {book.coverUrl && (
        <img className="book-cover" src={book.coverUrl} alt={`Cover of ${book.title}`} />
      )}
      <h1>{book.title}</h1>
      <dl className="book-metadata">
        <div>
          <dt>Authors</dt>
          <dd className="book-authors">{book.authors.join(", ") || "Unknown author"}</dd>
        </div>
        {book.pageCount !== null && (
          <div>
            <dt>Pages</dt>
            <dd className="book-pages">{book.pageCount}</dd>
          </div>
        )}
        {book.publishYear !== null && (
          <div>
            <dt>Published</dt>
            <dd className="book-year">{book.publishYear}</dd>
          </div>
        )}
        <div>
          <dt>ISBN</dt>
          <dd className="book-isbn">{book.isbn13}</dd>
        </div>
        {book.description && (
          <div>
            <dt>Description</dt>
            <dd className="book-description">{book.description}</dd>
          </div>
        )}
      </dl>

      {book.contentWarnings.length > 0 && (
        <section className="book-warnings" aria-label="Content warnings">
          <h2>Content warnings</h2>
          <ul className="book-warnings-list">
            {book.contentWarnings.map((warning) => (
              <li key={warning} className="book-warning">
                {warning}
              </li>
            ))}
          </ul>
        </section>
      )}

      {isLibrarian && (
        <ContentWarningManager
          book={book}
          busy={busy}
          onAdd={(label) => void addWarning(label)}
          onRemove={(label) => void removeWarning(label)}
        />
      )}

      <ShelfPanel
        book={book}
        shelf={shelf}
        onShelfChange={(next) => {
          setShelf(next);
          setReviewReloadKey((key) => key + 1);
        }}
      />

      <ReviewPanel book={book} reloadKey={reviewReloadKey} />

      {isLibrarian && (
        <div className="curation">
          {editing ? (
            <EditForm
              book={book}
              busy={busy}
              onCancel={() => setEditing(false)}
              onSave={(event, fields) => void saveMetadata(event, fields)}
            />
          ) : (
            <div className="curation-actions">
              <button type="button" onClick={() => setEditing(true)}>
                Edit metadata
              </button>
              <button type="button" onClick={() => setConfirmingDelete(true)}>
                Delete book
              </button>
            </div>
          )}

          {confirmingDelete && (
            <div className="delete-confirm" role="alert">
              <p>
                Delete &ldquo;{book.title}&rdquo; from the catalog? This cannot be undone.
              </p>
              <button type="button" disabled={busy} onClick={() => void deleteBook()}>
                Confirm deletion
              </button>
              <button type="button" onClick={() => setConfirmingDelete(false)}>
                Cancel
              </button>
            </div>
          )}

          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** Librarian controls for the book's shared content warnings. */
function ContentWarningManager({
  book,
  busy,
  onAdd,
  onRemove,
}: {
  book: Book;
  busy: boolean;
  onAdd: (label: string) => void;
  onRemove: (label: string) => void;
}) {
  const [label, setLabel] = useState("");

  function submit(event: FormEvent): void {
    event.preventDefault();
    if (!label.trim()) {
      return;
    }
    onAdd(label);
    setLabel("");
  }

  return (
    <section className="warning-manager" aria-label="Manage content warnings">
      <h2>Manage content warnings</h2>
      {book.contentWarnings.length > 0 && (
        <ul className="warning-manager-list">
          {book.contentWarnings.map((warning) => (
            <li key={warning} className="warning-manager-item">
              <span>{warning}</span>
              <button
                type="button"
                disabled={busy}
                aria-label={`Remove content warning ${warning}`}
                onClick={() => onRemove(warning)}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="warning-manager-form" onSubmit={submit}>
        <label>
          New content warning
          <input
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            maxLength={50}
            placeholder="e.g. violence"
          />
        </label>
        <button type="submit" disabled={busy || !label.trim()}>
          {busy ? "Adding…" : "Add warning"}
        </button>
      </form>
    </section>
  );
}

function EditForm({
  book,
  busy,
  onCancel,
  onSave,
}: {
  book: Book;
  busy: boolean;
  onCancel: () => void;
  onSave: (event: FormEvent, fields: EditFields) => void;
}) {
  const [fields, setFields] = useState<EditFields>(() => toEditFields(book));

  function set<K extends keyof EditFields>(key: K, value: string): void {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <form className="edit-form" onSubmit={(event) => onSave(event, fields)}>
      <h2>Edit metadata</h2>
      <label>
        Title
        <input value={fields.title} onChange={(event) => set("title", event.target.value)} required />
      </label>
      <label>
        Authors
        <input
          value={fields.authors}
          onChange={(event) => set("authors", event.target.value)}
          placeholder="Comma-separated"
        />
      </label>
      <label>
        Pages
        <input
          value={fields.pageCount}
          onChange={(event) => set("pageCount", event.target.value)}
          inputMode="numeric"
        />
      </label>
      <label>
        Published year
        <input
          value={fields.publishYear}
          onChange={(event) => set("publishYear", event.target.value)}
          inputMode="numeric"
        />
      </label>
      <label>
        Description
        <textarea
          value={fields.description}
          onChange={(event) => set("description", event.target.value)}
        />
      </label>
      <label>
        Cover URL
        <input value={fields.coverUrl} onChange={(event) => set("coverUrl", event.target.value)} />
      </label>
      <div className="edit-form-actions">
        <button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}