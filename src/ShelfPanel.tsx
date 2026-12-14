import { useEffect, useState, type FormEvent } from "react";
import { fetchJson } from "./api.js";
import {
  SHELF_STATUS_LABELS,
  type Book,
  type Shelf,
  type ShelfStatus,
} from "./book-types.js";

type ShelfPanelProps = {
  book: Book;
  shelf: Shelf | null;
  onShelfChange: (shelf: Shelf | null) => void;
};

/**
 * Personal shelf controls at /books/:isbn13: add/set status, log progress,
 * keep private notes, and remove (with confirmation). Shelf data is private
 * to the signed-in user; the server scopes everything to their session.
 */
export function ShelfPanel({ book, shelf, onShelfChange }: ShelfPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capturingDnf, setCapturingDnf] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [stoppedAt, setStoppedAt] = useState("");
  const [stoppedReason, setStoppedReason] = useState("");
  const [progressValue, setProgressValue] = useState("");
  const [progressUnit, setProgressUnit] = useState<"pages" | "percent">("pages");
  const [notes, setNotes] = useState("");
  const [tagDraft, setTagDraft] = useState("");

  // Keep the note draft in step with the stored note as the shelf loads/changes.
  useEffect(() => {
    setNotes(shelf?.notes ?? "");
  }, [shelf]);

  async function applyStatus(status: ShelfStatus): Promise<boolean> {
    setBusy(true);
    setError(null);
    const { status: httpStatus, body } = await fetchJson<{ shelf?: Shelf; error?: string }>(
      `/api/shelves/${book.isbn13}`,
      { method: "PUT", body: JSON.stringify({ status }) },
    );
    setBusy(false);
    if (httpStatus === 200 && body?.shelf) {
      onShelfChange(body.shelf);
      return true;
    }
    setError(body?.error ?? "Could not update your shelf. Please try again.");
    return false;
  }

  async function submitDnf(event: FormEvent): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { status: httpStatus, body } = await fetchJson<{ shelf?: Shelf; error?: string }>(
      `/api/shelves/${book.isbn13}`,
      {
        method: "PUT",
        body: JSON.stringify({ status: "dnf", stoppedAt, stoppedReason }),
      },
    );
    setBusy(false);
    if (httpStatus === 200 && body?.shelf) {
      onShelfChange(body.shelf);
      setCapturingDnf(false);
      // The draft stays put on failure so nothing typed is lost.
      setStoppedReason("");
      return;
    }
    // Validation failure: surface the refusal and keep the draft on screen.
    setError(body?.error ?? "Could not record the did-not-finish outcome. Please try again.");
  }

  async function changeStatus(status: ShelfStatus): Promise<void> {
    if (busy) {
      return;
    }
    if (status === "dnf") {
      // Abandoning asks where they stopped and a quick reason why first.
      setCapturingDnf(true);
      setError(null);
      return;
    }
    await applyStatus(status);
  }

  async function logProgress(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const payload =
      progressUnit === "pages"
        ? { progressPages: progressValue }
        : { progressPercent: progressValue };
    const { status: httpStatus, body } = await fetchJson<{ shelf?: Shelf; error?: string }>(
      `/api/shelves/${book.isbn13}/progress`,
      { method: "PUT", body: JSON.stringify(payload) },
    );
    setBusy(false);
    if (httpStatus === 200 && body?.shelf) {
      onShelfChange(body.shelf);
      setProgressValue("");
      return;
    }
    setError(body?.error ?? "Could not log your progress. Please try again.");
  }

  async function saveNotes(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const { status: httpStatus, body } = await fetchJson<{ shelf?: Shelf; error?: string }>(
      `/api/shelves/${book.isbn13}/notes`,
      { method: "PUT", body: JSON.stringify({ notes }) },
    );
    setBusy(false);
    if (httpStatus === 200 && body?.shelf) {
      onShelfChange(body.shelf);
      return;
    }
    setError(body?.error ?? "Could not save your notes. Please try again.");
  }

  // Private tags: add or remove the reader's own tags on this shelf entry.
  async function addTag(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy || !tagDraft.trim()) {
      return;
    }
    setBusy(true);
    setError(null);
    const { status: httpStatus, body } = await fetchJson<{ tags?: Shelf["tags"]; error?: string }>(
      `/api/shelves/${book.isbn13}/tags`,
      { method: "POST", body: JSON.stringify({ label: tagDraft }) },
    );
    setBusy(false);
    if ((httpStatus === 200 || httpStatus === 201) && body?.tags && shelf) {
      onShelfChange({ ...shelf, tags: body.tags });
      setTagDraft("");
      return;
    }
    setError(body?.error ?? "Could not add that tag. Please try again.");
  }

  async function removeTag(tagId: number): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const { status: httpStatus, body } = await fetchJson<{ error?: string }>(
      `/api/shelves/${book.isbn13}/tags/${tagId}`,
      { method: "DELETE" },
    );
    setBusy(false);
    if (httpStatus === 200 && shelf) {
      onShelfChange({
        ...shelf,
        tags: shelf.tags.filter((tag) => tag.id !== tagId),
      });
      return;
    }
    setError(body?.error ?? "Could not remove that tag. Please try again.");
  }

  async function remove(): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const { status: httpStatus, body } = await fetchJson<{ error?: string }>(
      `/api/shelves/${book.isbn13}`,
      { method: "DELETE" },
    );
    setBusy(false);
    if (httpStatus === 200) {
      onShelfChange(null);
      setConfirmingRemove(false);
      return;
    }
    setConfirmingRemove(false);
    setError(body?.error ?? "Could not remove the book from your shelf. Please try again.");
  }

  if (!shelf) {
    return (
      <section className="shelf-panel" aria-label="My shelf">
        <h2>My shelf</h2>
        <p className="shelf-empty">This book is not on your shelf yet.</p>
        <button type="button" disabled={busy} onClick={() => void applyStatus("want-to-read")}>
          {busy ? "Adding…" : "Add to shelf"}
        </button>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </section>
    );
  }

  const progressText =
    shelf.progressPages !== null && shelf.progressPercent !== null
      ? `${shelf.progressPages} of ${book.pageCount ?? "?"} pages (${shelf.progressPercent}%)`
      : shelf.progressPages !== null
        ? `${shelf.progressPages} pages`
        : shelf.progressPercent !== null
          ? `${shelf.progressPercent}%`
          : null;

  return (
    <section className="shelf-panel" aria-label="My shelf">
      <h2>My shelf</h2>
      <p className="shelf-status">
        On your shelf: <span className="shelf-status-value">{SHELF_STATUS_LABELS[shelf.status]}</span>
      </p>

      {shelf.status === "finished" && shelf.finishedAt && (
        <p className="shelf-finished">
          Finished on {new Date(shelf.finishedAt).toLocaleDateString()}
        </p>
      )}
      {shelf.status === "dnf" && (
        <p className="shelf-dnf">
          Stopped at {shelf.stoppedAt}
          {shelf.stoppedAt === 1 ? " page" : " pages"}
          {shelf.stoppedReason ? ` — ${shelf.stoppedReason}` : ""}
        </p>
      )}

      <label className="shelf-status-field">
        Shelf status
        <select
          value={shelf.status}
          disabled={busy || capturingDnf}
          onChange={(event) => void changeStatus(event.target.value as ShelfStatus)}
        >
          {(Object.keys(SHELF_STATUS_LABELS) as ShelfStatus[]).map((status) => (
            <option key={status} value={status}>
              {SHELF_STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </label>

      {capturingDnf && (
        <form className="dnf-capture" onSubmit={(event) => void submitDnf(event)}>
          <p>Where did you stop, and why are you giving up on this book?</p>
          <label>
            Stopped at (page)
            <input
              value={stoppedAt}
              onChange={(event) => setStoppedAt(event.target.value)}
              inputMode="numeric"
            />
          </label>
          <label>
            Quick reason
            <textarea
              value={stoppedReason}
              onChange={(event) => setStoppedReason(event.target.value)}
            />
          </label>
          <div className="dnf-capture-actions">
            <button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Mark as did not finish"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setCapturingDnf(false);
                setError(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {shelf.status === "reading" && (
        <form className="progress-form" onSubmit={(event) => void logProgress(event)}>
          <label>
            Progress
            <input
              value={progressValue}
              onChange={(event) => setProgressValue(event.target.value)}
              inputMode="numeric"
            />
          </label>
          <label>
            Measured in
            <select
              value={progressUnit}
              onChange={(event) => setProgressUnit(event.target.value as "pages" | "percent")}
            >
              <option value="pages">Pages</option>
              <option value="percent">Percent</option>
            </select>
          </label>
          {progressText && <p className="shelf-progress">Progress so far: {progressText}</p>}
          <button type="submit" disabled={busy}>
            {busy ? "Logging…" : "Log progress"}
          </button>
        </form>
      )}

      <form className="notes-form" onSubmit={(event) => void saveNotes(event)}>
        <label>
          My notes
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save notes"}
        </button>
      </form>

      <section className="shelf-tags" aria-label="My tags">
        <h3>My tags</h3>
        {shelf.tags.length === 0 ? (
          <p className="shelf-tags-empty">No tags yet.</p>
        ) : (
          <ul className="shelf-tags-list">
            {shelf.tags.map((tag) => (
              <li key={tag.id} className="shelf-tag">
                <span className="shelf-tag-label">{tag.label}</span>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Remove tag ${tag.label}`}
                  onClick={() => void removeTag(tag.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <form className="shelf-tag-form" onSubmit={(event) => void addTag(event)}>
          <label>
            New tag
            <input
              value={tagDraft}
              onChange={(event) => setTagDraft(event.target.value)}
              maxLength={50}
              placeholder="e.g. re-read"
            />
          </label>
          <button type="submit" disabled={busy || !tagDraft.trim()}>
            {busy ? "Adding…" : "Add tag"}
          </button>
        </form>
      </section>

      {!confirmingRemove ? (
        <button type="button" disabled={busy} onClick={() => setConfirmingRemove(true)}>
          Remove from shelf
        </button>
      ) : (
        <div className="shelf-remove-confirm" role="alert">
          <p>
            Remove &ldquo;{book.title}&rdquo; from your shelf? This erases your shelf entry for
            this book.
          </p>
          <button type="button" disabled={busy} onClick={() => void remove()}>
            Confirm removal
          </button>
          <button type="button" disabled={busy} onClick={() => setConfirmingRemove(false)}>
            Cancel
          </button>
        </div>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
