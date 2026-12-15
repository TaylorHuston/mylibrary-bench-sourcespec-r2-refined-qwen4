import { useEffect, useState } from "react";
import { fetchJson } from "./api.js";
import type { ModerationFlag } from "./book-types.js";
import { formatRating } from "./ReviewPanel.js";

/**
 * Librarian moderation queue (Story 08): every open flag on a community
 * review, newest first. Each flag can be dismissed (the review stays public
 * and unchanged) or the review can be hidden with a recorded reason behind a
 * confirmation. Hiding resolves all of the review's open flags.
 */
export function ModerationPage() {
  const [flags, setFlags] = useState<ModerationFlag[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The flag whose hide confirmation is open, and its reason draft.
  const [hidingFlagId, setHidingFlagId] = useState<number | null>(null);
  const [hideReason, setHideReason] = useState("");

  async function load(): Promise<void> {
    const { status, body } = await fetchJson<{ flags?: ModerationFlag[] }>(
      "/api/moderation",
    );
    if (status === 200 && body?.flags) {
      setFlags(body.flags);
    }
    setLoaded(true);
  }

  useEffect(() => {
    void load();
  }, []);

  async function dismiss(flag: ModerationFlag): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const { status, body } = await fetchJson<{ error?: string }>(
      `/api/moderation/flags/${flag.id}/dismiss`,
      { method: "POST" },
    );
    setBusy(false);
    if (status === 200) {
      await load();
      return;
    }
    setError(body?.error ?? "Could not dismiss the flag. Please try again.");
  }

  async function hide(flag: ModerationFlag): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const { status, body } = await fetchJson<{ error?: string }>(
      `/api/moderation/reviews/${flag.review.id}/hide`,
      { method: "POST", body: JSON.stringify({ reason: hideReason }) },
    );
    setBusy(false);
    if (status === 200) {
      setHidingFlagId(null);
      setHideReason("");
      await load();
      return;
    }
    setError(body?.error ?? "Could not hide the review. Please try again.");
  }

  return (
    <section className="moderation-page">
      <h1>Moderation</h1>

      {!loaded ? (
        <p className="moderation-loading">Loading open flags…</p>
      ) : flags.length === 0 ? (
        <p className="moderation-empty">No open flags.</p>
      ) : (
        <ul className="moderation-flags">
          {flags.map((flag) => (
            <li key={flag.id} className="moderation-flag">
              <p className="flag-book">
                <a href={`/books/${flag.review.isbn13}`}>{flag.review.title}</a>
                {" — review by "}
                {flag.review.author}
                {flag.review.rating !== null && (
                  <>
                    {" — "}
                    <span className="review-rating">{formatRating(flag.review.rating)} stars</span>
                  </>
                )}
              </p>
              {flag.review.text && <p className="review-text">{flag.review.text}</p>}
              <p className="flag-detail">
                Flagged by {flag.flaggedBy}: <span className="flag-reason">{flag.reason}</span>
              </p>
              {hidingFlagId === flag.id ? (
                <div className="hide-review-confirm" role="alert">
                  <label>
                    Moderation reason
                    <textarea
                      value={hideReason}
                      onChange={(event) => setHideReason(event.target.value)}
                    />
                  </label>
                  <button type="button" disabled={busy} onClick={() => void hide(flag)}>
                    Confirm hiding
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setHidingFlagId(null);
                      setHideReason("");
                      setError(null);
                    }}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <div className="flag-actions">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void dismiss(flag)}
                  >
                    Dismiss flag
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setHidingFlagId(flag.id);
                      setHideReason("");
                      setError(null);
                    }}
                  >
                    Hide review
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
