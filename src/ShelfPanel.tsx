import { useCallback, useEffect, useState, type FormEvent } from "react";
import { fetchJson } from "./api.js";
import {
  SHELF_STATUS_LABELS,
  type Book,
  type ReadSession,
  type Shelf,
  type ShelfStatus,
} from "./book-types.js";

type ShelfPanelProps = {
  book: Book;
  shelf: Shelf | null;
  onShelfChange: (shelf: Shelf | null) => void;
};

/** One line of the reader's private read history (Story 07). */
function sessionOutcome(session: ReadSession): string {
  if (session.status === "finished") {
    return session.finishedAt
      ? `Finished on ${new Date(session.finishedAt).toLocaleDateString()}`
      : "Finished";
  }
  if (session.status === "dnf") {
    const pages = session.stoppedAt === 1 ? " page" : " pages";
    return `Stopped at ${session.stoppedAt}${pages}${
      session.stoppedReason ? ` — ${session.stoppedReason}` : ""
    }`;
  }
  if (session.status === "reading") {
    return "In progress";
  }
  return "On your shelf";
}

/**
 * Personal shelf controls at /books/:isbn13: add/set status, log progress,
 * keep private notes, remove (with confirmation), and — Story 07 — the
 * reader's private read history with re-reads and per-read removal. Shelf
 * data is private to the signed-in user; the server scopes everything to
 * their session.
 */
export function ShelfPanel({ book, shelf, onShelfChange }: ShelfPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [capturingDnf, setCapturingDnf] = useState(false);
  const [capturingFinished, setCapturingFinished] = useState(false);
  const [finishedDate, setFinishedDate] = useState("");
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [stoppedAt, setStoppedAt] = useState("");
  const [stoppedReason, setStoppedReason] = useState("");
  const [progressValue, setProgressValue] = useState("");
  const [progressUnit, setProgressUnit] = useState<"pages" | "percent">("pages");
  const [notes, setNotes] = useState("");
  const [tagDraft, setTagDraft] = useState("");
  // Story 07 — private read history and re-read controls.
  const [sessions, setSessions] = useState<ReadSession[]>([]);
  const [reReadStatus, setReReadStatus] = useState<"reading" | "finished" | "dnf">("reading");
  const [reReadStoppedAt, setReReadStoppedAt] = useState("");
  const [reReadReason, setReReadReason] = useState("");
  const [reReadFinishedDate, setReReadFinishedDate] = useState("");
  const [confirmingSession, setConfirmingSession] = useState<number | null>(null);

  // Keep the note draft in step with the stored note as the shelf loads/changes.
  useEffect(() => {
    setNotes(shelf?.notes ?? "");
  }, [shelf]);

  const loadSessions = useCallback(async () => {
    const { status: httpStatus, body } = await fetchJson<{ sessions?: ReadSession[] }>(
      `/api/shelves/${book.isbn13}/sessions`,
    );
    if (httpStatus === 200 && body?.sessions) {
      setSessions(body.sessions);
    }
  }, [book.isbn13]);

  // Read history follows the shelf: reload it whenever the shelf state
  // changes (status edits, re-reads, and session removals all mirror).
  useEffect(() => {
    if (shelf) {
      void loadSessions();
    } else {
      setSessions([]);
      setConfirmingSession(null);
    }
  }, [shelf, loadSessions]);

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

  // Story 07 — confirm a finished read with the completion date the reader
  // chose. A blank date means today; the server records it on the current read.
  async function submitFinished(event: FormEvent): Promise<void> {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { status: httpStatus, body } = await fetchJson<{ shelf?: Shelf; error?: string }>(
      `/api/shelves/${book.isbn13}`,
      {
        method: "PUT",
        body: JSON.stringify({ status: "finished", finishedAt: finishedDate }),
      },
    );
    setBusy(false);
    if (httpStatus === 200 && body?.shelf) {
      onShelfChange(body.shelf);
      setCapturingFinished(false);
      setFinishedDate("");
      return;
    }
    // Validation failure: keep the capture open so the date is not lost.
    setError(body?.error ?? "Could not record the finished read. Please try again.");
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
    if (status === "finished") {
      // Finishing asks when the reader finished it first; blank means today.
      setCapturingFinished(true);
      setFinishedDate("");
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

  // Story 07 — start a re-read: append a new session without touching earlier
  // reads. DNF re-reads still ask where the reader stopped and why.
  async function submitReRead(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const payload =
      reReadStatus === "dnf"
        ? { status: "dnf", stoppedAt: reReadStoppedAt, stoppedReason: reReadReason }
        : reReadStatus === "finished"
          ? { status: "finished", finishedAt: reReadFinishedDate }
          : { status: "reading" };
    const { status: httpStatus, body } = await fetchJson<{ shelf?: Shelf; error?: string }>(
      `/api/shelves/${book.isbn13}/re-reads`,
      { method: "POST", body: JSON.stringify(payload) },
    );
    setBusy(false);
    if (httpStatus === 201 && body?.shelf) {
      onShelfChange(body.shelf);
      // The draft stays put on failure so nothing typed is lost.
      setReReadStoppedAt("");
      setReReadReason("");
      setReReadFinishedDate("");
      return;
    }
    setError(body?.error ?? "Could not start the re-read. Please try again.");
  }

  // Story 09 — start reading a did-not-finish book again: append a fresh read
  // through the read-history mechanism, keeping the earlier did-not-finish
  // record in the history.
  async function startReadingAgain(): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const { status: httpStatus, body } = await fetchJson<{ shelf?: Shelf; error?: string }>(
      `/api/shelves/${book.isbn13}/re-reads`,
      { method: "POST", body: JSON.stringify({ status: "reading" }) },
    );
    setBusy(false);
    if (httpStatus === 201 && body?.shelf) {
      onShelfChange(body.shelf);
      return;
    }
    setError(body?.error ?? "Could not start reading again. Please try again.");
  }

  // Story 07 — remove one read from the private history (with confirmation).
  async function removeSession(sessionId: number): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const { status: httpStatus, body } = await fetchJson<{ shelf?: Shelf | null; error?: string }>(
      `/api/shelves/${book.isbn13}/sessions/${sessionId}`,
      { method: "DELETE" },
    );
    setBusy(false);
    setConfirmingSession(null);
    if (httpStatus === 200) {
      if (body?.shelf) {
        onShelfChange(body.shelf);
      }
      await loadSessions();
      return;
    }
    setError(body?.error ?? "Could not remove that read. Please try again.");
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

  // Story 07 covers re-reading finished books; the re-read control appears
  // once the reader has a finished read in history.
  const canReread = sessions.some((session) => session.status === "finished");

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
          disabled={busy || capturingDnf || capturingFinished}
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

      {capturingFinished && (
        <form className="finished-capture" onSubmit={(event) => void submitFinished(event)}>
          <p>When did you finish this book?</p>
          <label>
            Completion date
            <input
              type="date"
              value={finishedDate}
              onChange={(event) => setFinishedDate(event.target.value)}
            />
          </label>
          <p className="field-hint">Leave blank to use today's date.</p>
          <div className="finished-capture-actions">
            <button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Mark as finished"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setCapturingFinished(false);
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

      <section className="read-history" aria-label="My read history">
        <h3>My read history</h3>
        {sessions.length === 0 ? (
          <p className="read-history-empty">No reads recorded yet.</p>
        ) : (
          <ol className="read-history-list">
            {sessions.map((session) => (
              <li key={session.id} className="read-history-item">
                <span className="read-history-outcome">{sessionOutcome(session)}</span>
                {confirmingSession === session.id ? (
                  <div className="read-remove-confirm" role="alert">
                    <p>Remove this read from your history? This cannot be undone.</p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void removeSession(session.id)}
                    >
                      Confirm removal
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setConfirmingSession(null)}
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label="Remove this read"
                    onClick={() => setConfirmingSession(session.id)}
                  >
                    Remove this read
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      {shelf.status === "dnf" && (
        <section className="resume-reading" aria-label="Start reading again">
          <h3>Start reading again?</h3>
          <p>
            You stopped this book earlier. Starting again keeps your record of where you
            stopped and why.
          </p>
          <button type="button" disabled={busy} onClick={() => void startReadingAgain()}>
            {busy ? "Starting…" : "Start Reading Again"}
          </button>
        </section>
      )}

      {canReread && (
        <section className="re-read" aria-label="Start a re-read">
          <h3>Start a re-read</h3>
          <form className="re-read-form" onSubmit={(event) => void submitReRead(event)}>
            <label>
              This re-read is
              <select
                value={reReadStatus}
                disabled={busy}
                onChange={(event) =>
                  setReReadStatus(event.target.value as "reading" | "finished" | "dnf")
                }
              >
                <option value="reading">Reading</option>
                <option value="finished">Finished</option>
                <option value="dnf">Did not finish</option>
              </select>
            </label>
            {reReadStatus === "dnf" && (
              <div className="re-read-dnf">
                <label>
                  Stopped at (page)
                  <input
                    value={reReadStoppedAt}
                    onChange={(event) => setReReadStoppedAt(event.target.value)}
                    inputMode="numeric"
                  />
                </label>
                <label>
                  Quick reason
                  <textarea
                    value={reReadReason}
                    onChange={(event) => setReReadReason(event.target.value)}
                  />
                </label>
              </div>
            )}
            {reReadStatus === "finished" && (
              <div className="re-read-finished">
                <label>
                  Completion date
                  <input
                    type="date"
                    value={reReadFinishedDate}
                    onChange={(event) => setReReadFinishedDate(event.target.value)}
                  />
                </label>
                <p className="field-hint">Leave blank to use today's date.</p>
              </div>
            )}
            <button type="submit" disabled={busy}>
              {busy ? "Starting…" : "Start the re-read"}
            </button>
          </form>
        </section>
      )}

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
