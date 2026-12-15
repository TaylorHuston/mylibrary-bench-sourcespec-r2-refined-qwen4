import { useEffect, useState, type FormEvent } from "react";
import { fetchJson } from "./api.js";
import { navigate } from "./router.js";
import { formatRating } from "./ReviewPanel.js";
import type { StatsResponse } from "./book-types.js";

function currentYear(): number {
  return new Date().getFullYear();
}

/** The selected year from the address, or null when absent or unrecognized. */
function yearFromUrl(): number | null {
  const raw = new URLSearchParams(window.location.search).get("year");
  if (raw === null || raw === "") {
    return null;
  }
  const year = Number(raw);
  return Number.isInteger(year) && year >= 1900 && year <= 2200 ? year : null;
}

/**
 * The private yearly reading stats at /my-library/stats: the selected
 * calendar year's finished reads, finished pages, and average personal rating,
 * with the did-not-finish outcomes kept in a separate summary. The year lives
 * in the address so a view is bookmarkable; an unrecognized or invalid year
 * falls back to this year rather than failing.
 */
export function StatsPage() {
  const [year, setYear] = useState(() => yearFromUrl() ?? currentYear());
  const [yearInput, setYearInput] = useState(() => String(yearFromUrl() ?? currentYear()));
  const [stats, setStats] = useState<StatsResponse | null>(null);

  // Keep the selected year in step with browser navigation.
  useEffect(() => {
    const onPop = () => {
      const next = yearFromUrl() ?? currentYear();
      setYear(next);
      setYearInput(String(next));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    let alive = true;
    fetchJson<StatsResponse>(`/api/stats?year=${year}`).then(({ status, body }) => {
      if (alive && status === 200 && body) {
        setStats(body);
      }
    });
    return () => {
      alive = false;
    };
  }, [year]);

  function submitYear(event: FormEvent): void {
    event.preventDefault();
    // An unrecognized or invalid year falls back to this year, not an error.
    const typed = Number(yearInput);
    const next =
      Number.isInteger(typed) && typed >= 1900 && typed <= 2200 ? typed : currentYear();
    setYearInput(String(next));
    navigate(`/my-library/stats?year=${next}`);
  }

  return (
    <section className="reading-stats">
      <h1>Reading Stats</h1>

      <form className="stats-year-form" onSubmit={submitYear}>
        <label>
          Year
          <input
            type="number"
            value={yearInput}
            min={1900}
            max={2200}
            onChange={(event) => setYearInput(event.target.value)}
          />
        </label>
        <button type="submit">Show stats</button>
      </form>

      {stats === null ? (
        <p className="stats-loading">Loading your stats…</p>
      ) : (
        <>
          {stats.finishedReads === 0 && stats.dnfReads === 0 && (
            <p className="stats-empty">
              No reads recorded for {stats.year} yet — finish or give up on a book to see
              your stats.
            </p>
          )}

          <section className="stats-finished" aria-label="Finished reading">
            <h2>Finished reading</h2>
            <p>
              Books finished:{" "}
              <span className="stats-finished-count">{stats.finishedReads}</span>
            </p>
            <p>
              Pages finished: <span className="stats-finished-pages">{stats.finishedPages}</span>
            </p>
            <p>
              Average rating:{" "}
              <span className="stats-rating">
                {stats.averageRating === null ? "No rated books" : formatRating(stats.averageRating)}
              </span>
            </p>
          </section>

          <section className="stats-dnf" aria-label="Did not finish">
            <h2>Did not finish</h2>
            <p>
              Reads abandoned: <span className="stats-dnf-count">{stats.dnfReads}</span>
            </p>
            <p>
              Pages read before stopping:{" "}
              <span className="stats-dnf-pages">{stats.dnfPages}</span>
            </p>
          </section>
        </>
      )}
    </section>
  );
}
