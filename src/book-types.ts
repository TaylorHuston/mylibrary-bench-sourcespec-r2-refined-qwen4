export type RatingSummary = {
  average: number | null;
  count: number;
};

export type Book = {
  isbn13: string;
  title: string;
  authors: string[];
  pageCount: number | null;
  publishYear: number | null;
  description: string | null;
  coverUrl: string | null;
  ratings: RatingSummary;
  // Shared content warnings on the book: free-form librarian-managed labels.
  contentWarnings: string[];
};

export type Review = {
  id: number;
  author: string;
  rating: number | null;
  text: string | null;
  isMine: boolean;
  // Story 08: a librarian hid this review. Only the author ever receives a
  // hidden review, together with the moderation reason.
  hidden: boolean;
  hiddenReason: string | null;
  createdAt: string;
};

// One open flag in the librarian moderation queue (Story 08).
export type ModerationFlag = {
  id: number;
  reason: string;
  createdAt: string;
  flaggedBy: string;
  review: {
    id: number;
    author: string;
    rating: number | null;
    text: string | null;
    isbn13: string;
    title: string;
  };
};

export type CatalogResponse = {
  books: Book[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  sort: string;
  dir: string;
  search: string;
  // Content-warning exclusions applied to this view.
  exclude: string[];
  // Every distinct warning label in the catalog, for the exclusion controls.
  availableWarnings: string[];
};

export type ShelfStatus = "want-to-read" | "reading" | "finished" | "dnf";

// One read of a book by the signed-in reader (Story 07). Re-reads append a
// session; finished sessions are what the annual goal counts.
export type ReadSession = {
  id: number;
  status: ShelfStatus;
  finishedAt: string | null;
  stoppedAt: number | null;
  stoppedReason: string | null;
};

export type Shelf = {
  isbn13: string;
  status: ShelfStatus;
  progressPages: number | null;
  progressPercent: number | null;
  notes: string | null;
  finishedAt: string | null;
  stoppedAt: number | null;
  stoppedReason: string | null;
  // The reader's own private tags on this shelf entry.
  tags: Array<{ id: number; label: string }>;
};

export const SHELF_STATUS_LABELS: Record<ShelfStatus, string> = {
  "want-to-read": "Want to read",
  reading: "Reading",
  finished: "Finished",
  dnf: "Did not finish",
};

export type LibraryEntry = {
  isbn13: string;
  title: string;
  authors: string[];
  status: ShelfStatus;
  pageCount: number | null;
  progressPages: number | null;
  progressPercent: number | null;
  stoppedAt: number | null;
  stoppedReason: string | null;
  finishedAt: string | null;
  // The reader's own rating, shown as recorded (even on dnf entries).
  rating: number | null;
  // The reader's own private tags on this shelf entry.
  tags: string[];
  updatedAt: string;
};

export type LibraryResponse = {
  entries: LibraryEntry[];
  status: ShelfStatus | "all";
  search: string;
  sort: "title" | "updated" | "rating";
  // The reader's selected tag filters (any-of).
  tags: string[];
  // Every distinct tag across the reader's entries, for the filter controls.
  availableTags: string[];
  total: number;
};

export type GoalResponse = {
  year: number;
  target: number;
  finished: number;
  // null when no goal has been set for the selected year.
  goal: { target: number } | null;
};

// The private yearly reading stats for one calendar year (Story 09).
export type StatsResponse = {
  year: number;
  finishedReads: number;
  finishedPages: number;
  // null when no rated books were finished in the year.
  averageRating: number | null;
  dnfReads: number;
  dnfPages: number;
};