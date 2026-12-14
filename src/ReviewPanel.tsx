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

      {mine && (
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
