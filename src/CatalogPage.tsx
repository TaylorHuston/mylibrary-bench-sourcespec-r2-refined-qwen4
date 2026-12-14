import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { fetchJson } from "./api.js";
import { navigate } from "./router.js";
import type { Book, CatalogResponse } from "./book-types.js";
import { formatRating } from "./ReviewPanel.js";

type CatalogParams = {
  search: string;
  sort: "title" | "year";
  dir: "asc" | "desc";
  page: number;
  // Content-warning exclusions (any match hides the book), kept in the URL.
  exclude: string[];
};

function readParams(): CatalogParams {
  const params = new URLSearchParams(window.location.search);
  const rawPage = Number(params.get("page"));
  return {
    search: params.get("search") ?? "",
    sort: params.get("sort") === "year" ? "year" : "title",
    dir: params.get("dir") === "desc" ? "desc" : "asc",
    page: Number.isInteger(rawPage) && rawPage >= 1 ? rawPage : 1,
    // Warning labels are free-form: any non-blank selection is a valid exclusion.
    exclude: params
      .getAll("exclude")
      .flatMap((value) => value.split(","))
      .map((label) => label.trim())
      .filter((label) => label.length > 0),
  };
}

function buildQuery(params: CatalogParams): string {
  const query = new URLSearchParams();
  if (params.search) {
    query.set("search", params.search);
  }
  if (params.sort !== "title") {
    query.set("sort", params.sort);
  }
  if (params.dir !== "asc") {
    query.set("dir", params.dir);
  }
  if (params.page > 1) {
    query.set("page", String(params.page));
  }
  for (const label of params.exclude) {
    query.append("exclude", label);
  }
  const text = query.toString();
  return text ? `?${text}` : "";
}

function linkTo(path: string) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) {
      return; // let the browser open it normally
    }
    event.preventDefault();
    navigate(path);
  };
}

type ManualEntry = { isbn13: string };

/** Browsing state (search, sort, page) lives in the URL so views are bookmarkable. */
export function CatalogPage() {
  const [params, setParams] = useState<CatalogParams>(readParams);
  const [data, setData] = useState<CatalogResponse | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [searchTerm, setSearchTerm] = useState(() => readParams().search);

  const [isbnInput, setIsbnInput] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [manual, setManual] = useState<ManualEntry | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onPop = () => {
      const next = readParams();
      setParams(next);
      setSearchTerm(next.search);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    let alive = true;
    fetchJson<CatalogResponse>(`/api/books${buildQuery(params)}`).then(({ status, body }) => {
      if (!alive) {
        return;
      }
      if (status === 200 && body) {
        setData(body);
        setLoadError(false);
      } else {
        setData(null);
        setLoadError(true);
      }
    });
    return () => {
      alive = false;
    };
  }, [params]);

  function updateParams(next: CatalogParams): void {
    navigate(`/catalog${buildQuery(next)}`);
  }

  // Toggling an exclusion changes the result set, so pagination resets to 1.
  function toggleExclusion(label: string, selected: boolean): void {
    const next = selected
      ? [...params.exclude, label]
      : params.exclude.filter((current) => current !== label);
    updateParams({ ...params, exclude: next, page: 1 });
  }

  function submitSearch(event: FormEvent): void {
    event.preventDefault();
    updateParams({ ...params, search: searchTerm.trim(), page: 1 });
  }

  async function submitIsbn(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    setAddError(null);
    const { status, body } = await fetchJson<{
      book?: Book;
      created?: boolean;
      fallback?: { isbn13: string };
      error?: string;
    }>("/api/books", { method: "POST", body: JSON.stringify({ isbn: isbnInput }) });
    setBusy(false);
    if ((status === 200 || status === 201) && body?.book) {
      // Local hit or freshly looked-up book: go straight to its page.
      navigate(`/books/${body.book.isbn13}`);
      return;
    }
    if (status === 200 && body?.fallback) {
      setManual({ isbn13: body.fallback.isbn13 });
      return;
    }
    setAddError(body?.error ?? "Could not add that book. Please try again.");
  }

  return (
    <section>
      <h1>Catalog</h1>

      <section className="add-book" aria-label="Contribute a book">
        <h2>Add a book by ISBN</h2>
        {manual ? (
          <ManualEntryForm
            isbn13={manual.isbn13}
            onCancel={() => setManual(null)}
          />
        ) : (
          <form onSubmit={(event) => void submitIsbn(event)}>
            <label>
              ISBN
              <input
                name="isbn"
                value={isbnInput}
                onChange={(event) => setIsbnInput(event.target.value)}
                placeholder="9780140449136 or 978-0-14-044913-6"
              />
            </label>
            <button type="submit" disabled={busy}>
              {busy ? "Adding…" : "Add book"}
            </button>
          </form>
        )}
        {addError && (
          <p className="form-error" role="alert">
            {addError}
          </p>
        )}
      </section>

      <form className="catalog-controls" role="search" onSubmit={submitSearch}>
        <label>
          Search
          <input
            name="search"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Title, author, or ISBN"
          />
        </label>
        <button type="submit">Search</button>
        <label>
          Sort by
          <select
            name="sort"
            value={params.sort}
            onChange={(event) =>
              updateParams({
                ...params,
                sort: event.target.value === "year" ? "year" : "title",
                page: 1,
              })
            }
          >
            <option value="title">Title</option>
            <option value="year">Publication year</option>
          </select>
        </label>
        <label>
          Direction
          <select
            name="dir"
            value={params.dir}
            onChange={(event) =>
              updateParams({ ...params, dir: event.target.value === "desc" ? "desc" : "asc", page: 1 })
            }
          >
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
        </label>
        {(data?.availableWarnings.length ?? 0) > 0 && (
          <fieldset className="catalog-warnings">
            <legend>Exclude content warnings</legend>
            {(data?.availableWarnings ?? []).map((warning) => (
              <label key={warning}>
                <input
                  type="checkbox"
                  checked={params.exclude.includes(warning)}
                  onChange={(event) => toggleExclusion(warning, event.target.checked)}
                />
                {warning}
              </label>
            ))}
          </fieldset>
        )}
      </form>

      {loadError && (
        <p className="form-error" role="alert">
          The catalog could not be loaded. Please try again.
        </p>
      )}

      {data && (
        <>
          {data.books.length === 0 ? (
            <p className="catalog-empty">No books match your search.</p>
          ) : (
            <ul className="book-list">
              {data.books.map((book) => (
                <li key={book.isbn13} className="book-card">
                  <h3>
                    <a
                      className="book-title"
                      href={`/books/${book.isbn13}`}
                      onClick={linkTo(`/books/${book.isbn13}`)}
                    >
                      {book.title}
                    </a>
                  </h3>
                  <p className="book-byline">
                    {book.authors.join(", ") || "Unknown author"}
                    {book.publishYear !== null && (
                      <>
                        {" · "}
                        <span className="book-year">{book.publishYear}</span>
                      </>
                    )}
                    {book.pageCount !== null && <> · {book.pageCount} pages</>}
                  </p>
                  <p className="book-isbn">{book.isbn13}</p>
                  {book.ratings.count === 0 ? (
                    <p className="card-rating-summary">No ratings yet</p>
                  ) : (
                    <p className="card-rating-summary">
                      <span className="card-rating-average">{formatRating(book.ratings.average as number)}</span>
                      {" "}
                      from {book.ratings.count === 1 ? "1 rating" : `${book.ratings.count} ratings`}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <nav className="catalog-pagination" aria-label="Catalog pages">
            <p className="catalog-status">
              Page {data.page} of {data.totalPages}
            </p>
            <button
              type="button"
              disabled={data.page <= 1}
              onClick={() => updateParams({ ...params, page: data.page - 1 })}
            >
              Previous page
            </button>
            <button
              type="button"
              disabled={data.page >= data.totalPages}
              onClick={() => updateParams({ ...params, page: data.page + 1 })}
            >
              Next page
            </button>
          </nav>
        </>
      )}
    </section>
  );
}

type ManualFields = {
  title: string;
  authors: string;
  pageCount: string;
  publishYear: string;
  description: string;
  coverUrl: string;
};

/** Pre-filled fallback form used when the external ISBN service can't help. */
function ManualEntryForm({ isbn13, onCancel }: { isbn13: string; onCancel: () => void }) {
  const [fields, setFields] = useState<ManualFields>({
    title: "",
    authors: "",
    pageCount: "",
    publishYear: "",
    description: "",
    coverUrl: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function set<K extends keyof ManualFields>(key: K, value: string): void {
    setFields((prev) => ({ ...prev, [key]: value }));
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const { status, body } = await fetchJson<{ book?: Book; error?: string }>("/api/books", {
      method: "POST",
      body: JSON.stringify({
        isbn13,
        title: fields.title,
        authors: fields.authors,
        pageCount: fields.pageCount === "" ? null : Number(fields.pageCount),
        publishYear: fields.publishYear === "" ? null : Number(fields.publishYear),
        description: fields.description,
        coverUrl: fields.coverUrl,
      }),
    });
    setBusy(false);
    if (status === 201 && body?.book) {
      navigate(`/books/${body.book.isbn13}`);
      return;
    }
    setError(body?.error ?? "Could not add that book. Please try again.");
  }

  return (
    <form className="manual-entry" onSubmit={(event) => void submit(event)}>
      <h3>Enter the book details manually</h3>
      <p>The lookup service couldn&apos;t find this ISBN, so you can add it yourself.</p>
      <label>
        ISBN
        <input value={isbn13} readOnly />
      </label>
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
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="manual-entry-actions">
        <button type="submit" disabled={busy}>
          {busy ? "Adding…" : "Add book"}
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}