import { useEffect, useState, type FormEvent } from "react";
import { fetchJson } from "./api.js";
import type { Book, RatingSummary, Review } from "./book-types.js";

/** Rating options at quarter-star precision from 0.25 up to 5.00. */
const RATING_OPTIONS: number[] = Array.from({ length: 20 }, (_, i) => (i + 1) * 0.25);

/** Format a rating for display: 3.5 -> "3.5", 4 -> "4". */
export function formatRating(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0$/, "");
}

type ReviewPanelProps = {
  book: Book;
  /** Bumped after a shelf-status change so the summary refreshes (DNF exclusion is dynamic). */
  reloadKey: number;
};

type ReviewsResponse = {
  reviews?: Review[];
  summary?: RatingSummary;
};

/**
 * Ratings and community reviews at /books/:isbn13: the public rating summary,
 * the signed-in reader's own quarter-star rating and optional review (editable
 * and deletable), and the community's reviews. One record per reader per book.
 */
export function ReviewPanel({ book, reloadKey }: ReviewPanelProps) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [summary, setSummary] = useState<RatingSummary>({ average: null, count: 0 });
  const [rating, setRating] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  // Story 08: flagging another reader's review.
  const [flaggingId, setFlaggingId] = useState<number | null>(null);
  const [flagReason, setFlagReason] = useState("");
  const [flagError, setFlagError] = useState<string | null>(null);
  const [flaggedIds, setFlaggedIds] = useState<number[]>([]);

  const mine = reviews.find((review) => review.isMine) ?? null;

  useEffect(() => {
    let alive = true;
    fetchJson<ReviewsResponse>(`/api/reviews/${book.isbn13}`).then(({ body }) => {
      if (!alive || !body) {
        return;
      }
      const list = body.reviews ?? [];
      setReviews(list);
      setSummary(body.summary ?? { average: null, count: 0 });
      const own = list.find((review) => review.isMine) ?? null;
      setRating(own?.rating === null || own?.rating === undefined ? "" : String(own?.rating ?? ""));
      setText(own?.text ?? "");
      setFlaggingId(null);
      setFlagReason("");
      setFlagError(null);
    });
    return () => {
      alive = false;
    };
  }, [book.isbn13, reloadKey]);

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const { status, body } = await fetchJson<{ review?: Review; summary?: RatingSummary; error?: string }>(
      `/api/reviews/${book.isbn13}`,
      { method: "PUT", body: JSON.stringify({ rating: rating === "" ? null : Number(rating), text }) },
    );
    setBusy(false);
    if (status === 200 && body?.summary) {
      setSummary(body.summary);
      // Refresh the review list so the author and ordering stay true.
      const refreshed = await fetchJson<ReviewsResponse>(`/api/reviews/${book.isbn13}`);
      if (refreshed.body) {
        setReviews(refreshed.body.reviews ?? []);
      }
      return;
    }
    setError(body?.error ?? "Could not save your rating and review. Please try again.");
  }

  async function remove(): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    const { status, body } = await fetchJson<{ summary?: RatingSummary; error?: string }>(
      `/api/reviews/${book.isbn13}`,
      { method: "DELETE" },
    );
    setBusy(false);
    if (status === 200) {
      setConfirmingDelete(false);
      setRating("");
      setText("");
      if (body?.summary) {
        setSummary(body.summary);
      }
      const refreshed = await fetchJson<ReviewsResponse>(`/api/reviews/${book.isbn13}`);
      if (refreshed.body) {
        setReviews(refreshed.body.reviews ?? []);
      }
      return;
    }
    setConfirmingDelete(false);
    setError(body?.error ?? "Could not delete your rating and review. Please try again.");
  }

  /** Submit a flag on another reader's review with the required reason. */
  async function submitFlag(reviewId: number): Promise<void> {
    if (busy) {
      return;
    }
    setBusy(true);
    setFlagError(null);
    const { status, body } = await fetchJson<{ error?: string }>(
      `/api/reviews/${book.isbn13}/${reviewId}/flag`,
      { method: "POST", body: JSON.stringify({ reason: flagReason }) },
    );
    setBusy(false);
    if (status === 201) {
      setFlaggedIds((ids) => [...ids, reviewId]);
      setFlaggingId(null);
      setFlagReason("");
      return;
    }
    setFlagError(body?.error ?? "Could not submit the flag. Please try again.");
  }

  return (
    <section className="review-panel" aria-label="Ratings and reviews">
      <h2>Ratings &amp; reviews</h2>

      {summary.count === 0 ? (
        <p className="rating-summary">No ratings yet</p>
      ) : (
        <p className="rating-summary">
          <span className="rating-average">{formatRating(summary.average as number)}</span>
          {" "}
          from {summary.count === 1 ? "1 rating" : `${summary.count} ratings`}
        </p>
      )}

      {mine?.hidden ? (
        // Story 08: the author sees a clear notice; the hidden review cannot
        // be edited, deleted, or reposted to bypass moderation.
        <p className="hidden-review-notice" role="status">
          Your review was hidden by moderation. Reason: {mine.hiddenReason}
        </p>
      ) : (
        <form className="review-form" onSubmit={(event) => void save(event)}>
        <label>
          Your rating
          <select value={rating} onChange={(event) => setRating(event.target.value)}>
            <option value="">No rating</option>
            {RATING_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {formatRating(option)} stars
              </option>
            ))}
          </select>
        </label>
        <label>
          Your review
          <textarea value={text} onChange={(event) => setText(event.target.value)} />
        </label>
        <button type="submit" disabled={busy}>
          {busy ? "Saving…" : mine ? "Update my rating and review" : "Save my rating and review"}
        </button>
      </form>
      )}

      {mine && !mine.hidden && (
        !confirmingDelete ? (
          <button
            type="button"
            className="delete-my-review"
            disabled={busy}
            onClick={() => setConfirmingDelete(true)}
          >
            Delete my rating and review
          </button>
        ) : (
          <div className="review-delete-confirm" role="alert">
            <p>Delete your rating and review of &ldquo;{book.title}&rdquo;? This cannot be undone.</p>
            <button type="button" disabled={busy} onClick={() => void remove()}>
              Confirm deletion
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirmingDelete(false)}>
              Cancel
            </button>
          </div>
        )
      )}

      {reviews.length > 0 && (
        <ul className="community-reviews">
          {reviews.map((review) => (
            <li key={review.id} className="community-review">
              <p className="review-author">
                {review.author}
                {review.rating !== null && (
                  <>
                    {" — "}
                    <span className="review-rating">{formatRating(review.rating)} stars</span>
                  </>
                )}
              </p>
              {review.text && <p className="review-text">{review.text}</p>}
              {!review.isMine &&
                (flaggedIds.includes(review.id) ? (
                  <p className="flag-submitted">Flagged for librarian review.</p>
                ) : flaggingId === review.id ? (
                  <form
                    className="flag-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void submitFlag(review.id);
                    }}
                  >
                    <label>
                      Reason
                      <textarea
                        value={flagReason}
                        onChange={(event) => setFlagReason(event.target.value)}
                      />
                    </label>
                    <button type="submit" disabled={busy}>
                      Submit flag
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setFlaggingId(null);
                        setFlagReason("");
                        setFlagError(null);
                      }}
                    >
                      Cancel
                    </button>
                    {flagError && (
                      <p className="form-error" role="alert">
                        {flagError}
                      </p>
                    )}
                  </form>
                ) : (
                  <button
                    type="button"
                    className="flag-review"
                    disabled={busy}
                    onClick={() => {
                      setFlaggingId(review.id);
                      setFlagReason("");
                      setFlagError(null);
                    }}
                  >
                    Flag review
                  </button>
                ))}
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
