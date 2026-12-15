import { useEffect, useState, type FormEvent, type MouseEvent } from "react";
import { fetchJson } from "./api.js";
import { navigate } from "./router.js";
import type { GoalResponse, LibraryResponse, ShelfStatus } from "./book-types.js";
import { SHELF_STATUS_LABELS } from "./book-types.js";
import { formatRating } from "./ReviewPanel.js";

type LibraryParams = {
  status: ShelfStatus | "all";
  search: string;
  sort: "title" | "updated" | "rating";
  // The reader's own tag filter selections (any-of), kept in the URL.
  tags: string[];
};

const STATUS_VALUES: Array<ShelfStatus | "all"> = [
  "all",
  "want-to-read",
  "reading",
  "finished",
  "dnf",
];

const STATUS_LABELS: Record<ShelfStatus | "all", string> = {
  all: "All books",
  ...SHELF_STATUS_LABELS,
};

const SORT_LABELS: Record<LibraryParams["sort"], string> = {
  title: "Title A-to-Z",
  updated: "Recently updated",
  rating: "Rating",
};

function readParams(): LibraryParams {
  const params = new URLSearchParams(window.location.search);
  const status = params.get("status");
  const sort = params.get("sort");
  return {
    // An unrecognized selection falls back to the default view, not an error.
    status: STATUS_VALUES.includes(status as ShelfStatus | "all") && status
      ? (status as ShelfStatus | "all")
      : "all",
    search: params.get("search") ?? "",
    sort: sort === "updated" || sort === "rating" ? sort : "title",
    // Tag labels are free-form: any non-blank selection is a valid filter.
    tags: params
      .getAll("tag")
      .flatMap((value) => value.split(","))
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0),
  };
}

function buildQuery(params: LibraryParams): string {
  const query = new URLSearchParams();
  if (params.status !== "all") {
    query.set("status", params.status);
  }
  if (params.search) {
    query.set("search", params.search);
  }
  if (params.sort !== "title") {
    query.set("sort", params.sort);
  }
  for (const tag of params.tags) {
    query.append("tag", tag);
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

/** Short human description of a library entry's reading detail. */
function entryDetail(entry: LibraryResponse["entries"][number]): string {
  if (entry.status === "reading") {
    if (entry.progressPages !== null && entry.progressPercent !== null && entry.pageCount !== null) {
      return `${entry.progressPages} of ${entry.pageCount} pages (${entry.progressPercent}%)`;
    }
    if (entry.progressPages !== null) {
      return `${entry.progressPages} pages logged`;
    }
    return "No progress logged yet";
  }
  if (entry.status === "dnf") {
    const stop = entry.stoppedAt !== null ? `Stopped at page ${entry.stoppedAt}` : "Stopped";
    return entry.stoppedReason ? `${stop} — ${entry.stoppedReason}` : stop;
  }
  if (entry.status === "finished" && entry.finishedAt) {
    const finishedOn = new Date(entry.finishedAt);
    return `Finished ${finishedOn.toLocaleDateString()}`;
  }
  return "";
}

function entryRating(entry: LibraryResponse["entries"][number]): string {
  return entry.rating === null ? "Not rated" : `${formatRating(entry.rating)} stars`;
}

/**
 * The personal library at /my-library: the signed-in reader's own shelf
 * entries with status, progress or DNF details, and their personal rating.
 * Filter, search, and sort live in the URL so views are bookmarkable.
 */
export function MyLibraryPage() {
  const [params, setParams] = useState<LibraryParams>(readParams);
  const [data, setData] = useState<LibraryResponse | null>(null);
  const [searchTerm, setSearchTerm] = useState(() => readParams().search);

  // Annual reading goal state.
  const [goal, setGoal] = useState<GoalResponse | null>(null);
  const [goalYear, setGoalYear] = useState(() => String(new Date().getFullYear()));
  const [goalTarget, setGoalTarget] = useState("");
  const [goalError, setGoalError] = useState<string | null>(null);
  const [goalBusy, setGoalBusy] = useState(false);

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
    fetchJson<LibraryResponse>(`/api/library${buildQuery(params)}`).then(
      ({ status, body }) => {
        if (!alive) {
          return;
        }
        setData(status === 200 && body ? body : null);
      },
    );
    return () => {
      alive = false;
    };
  }, [params]);

  function loadGoal(year: string): void {
    fetchJson<GoalResponse>(`/api/goal?year=${encodeURIComponent(year)}`).then(
      ({ status, body }) => {
        if (status === 200 && body) {
          setGoal(body);
          setGoalTarget(body.goal ? String(body.goal.target) : "");
        }
      },
    );
  }

  // Load the goal for the year shown in the goal form (default: this year).
  useEffect(() => {
    let alive = true;
    fetchJson<GoalResponse>(`/api/goal?year=${encodeURIComponent(goalYear)}`).then(
      ({ status, body }) => {
        if (alive && status === 200 && body) {
          setGoal(body);
          setGoalTarget(body.goal ? String(body.goal.target) : "");
        }
      },
    );
    return () => {
      alive = false;
    };
  }, [goalYear]);

  function updateParams(next: LibraryParams): void {
    navigate(`/my-library${buildQuery(next)}`);
  }

  function submitSearch(event: FormEvent): void {
    event.preventDefault();
    updateParams({ ...params, search: searchTerm.trim() });
  }

  async function submitGoal(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (goalBusy) {
      return;
    }
    setGoalBusy(true);
    setGoalError(null);
    const year = Number(goalYear);
    const target = Number(goalTarget);
    const { status, body } = await fetchJson<GoalResponse>("/api/goal", {
      method: "PUT",
      body: JSON.stringify({ year, target }),
    });
    setGoalBusy(false);
    if (status === 200 && body) {
      setGoal(body);
      setGoalTarget(String(body.target));
    } else {
      setGoalError(body?.error ?? "The goal could not be saved.");
      // Reload the stored goal so the previous target stays visible.
      loadGoal(String(year));
    }
  }

  const entries = data?.entries ?? [];
  const availableTags = data?.availableTags ?? [];
  const filtering =
    params.status !== "all" || params.search !== "" || params.tags.length > 0;

  function toggleTag(tag: string, selected: boolean): void {
    const next = selected
      ? [...params.tags, tag]
      : params.tags.filter((current) => current !== tag);
    updateParams({ ...params, tags: next });
  }

  return (
    <section className="my-library">
      <h1>My Library</h1>

      <p className="stats-link">
        <a href="/my-library/stats" onClick={linkTo("/my-library/stats")}>
          Reading stats
        </a>
      </p>

      <div className="reading-goal" aria-label="Annual reading goal">
        <h2>Annual Reading Goal</h2>
        <form className="goal-form" onSubmit={submitGoal}>
          <label>
            Year
            <input
              type="number"
              value={goalYear}
              min={1900}
              max={2200}
              onChange={(event) => setGoalYear(event.target.value)}
              onBlur={() => {
                // Only fall back to the current year when the field is left blank.
                if (!goalYear.trim()) {
                  setGoalYear(String(new Date().getFullYear()));
                }
              }}
            />
          </label>
          <label>
            Books to finish
            <input
              type="number"
              value={goalTarget}
              min={1}
              step={1}
              placeholder="e.g. 24"
              onChange={(event) => setGoalTarget(event.target.value)}
            />
          </label>
          <button type="submit" disabled={goalBusy}>
            Save goal
          </button>
        </form>
        {goalError && (
          <p className="goal-error" role="alert">
            {goalError}
          </p>
        )}
        {goal && (
          <p className="goal-progress">
            {goal.goal
              ? `You have finished ${goal.finished} of ${goal.goal.target} books in ${goal.year}.`
              : `No goal set for ${goal.year} — ${goal.finished} books finished so far.`}
          </p>
        )}
      </div>

      <div className="library-controls">
        <form className="library-search" onSubmit={submitSearch} role="search">
          <label>
            Search my library
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Title or author"
            />
          </label>
          <button type="submit">Search</button>
        </form>
        <label>
          Filter by status
          <select
            value={params.status}
            onChange={(event) =>
              updateParams({ ...params, status: event.target.value as ShelfStatus | "all" })
            }
          >
            {STATUS_VALUES.map((value) => (
              <option key={value} value={value}>
                {STATUS_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sort by
          <select
            value={params.sort}
            onChange={(event) =>
              updateParams({ ...params, sort: event.target.value as LibraryParams["sort"] })
            }
          >
            {(Object.keys(SORT_LABELS) as Array<LibraryParams["sort"]>).map((value) => (
              <option key={value} value={value}>
                {SORT_LABELS[value]}
              </option>
            ))}
          </select>
        </label>
        {availableTags.length > 0 && (
          <fieldset className="library-tags">
            <legend>Filter by tag</legend>
            {availableTags.map((tag) => (
              <label key={tag}>
                <input
                  type="checkbox"
                  checked={params.tags.includes(tag)}
                  onChange={(event) => toggleTag(tag, event.target.checked)}
                />
                {tag}
              </label>
            ))}
          </fieldset>
        )}
      </div>

      {data === null ? (
        <p className="library-loading">Loading your library…</p>
      ) : entries.length === 0 ? (
        <p className={filtering ? "library-filter-empty" : "library-empty"}>
          {filtering
            ? "No books on your shelf match these filters."
            : "Your shelf is empty — add books from the catalog to see them here."}
        </p>
      ) : (
        <ul className="library-list">
          {entries.map((entry) => (
            <li key={entry.isbn13} className="library-entry">
              <a href={`/books/${entry.isbn13}`} onClick={linkTo(`/books/${entry.isbn13}`)}>
                {entry.title}
              </a>
              <span className="library-entry-authors">{entry.authors.join(", ")}</span>
              <span className="library-entry-status">{SHELF_STATUS_LABELS[entry.status]}</span>
              <span className="library-entry-detail">{entryDetail(entry)}</span>
              <span className="library-entry-rating">{entryRating(entry)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}