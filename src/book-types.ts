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
};

export type Review = {
  id: number;
  author: string;
  rating: number | null;
  text: string | null;
  isMine: boolean;
  createdAt: string;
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
};

export type ShelfStatus = "want-to-read" | "reading" | "finished" | "dnf";

export type Shelf = {
  isbn13: string;
  status: ShelfStatus;
  progressPages: number | null;
  progressPercent: number | null;
  notes: string | null;
  finishedAt: string | null;
  stoppedAt: number | null;
  stoppedReason: string | null;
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
  updatedAt: string;
};

export type LibraryResponse = {
  entries: LibraryEntry[];
  status: ShelfStatus | "all";
  search: string;
  sort: "title" | "updated" | "rating";
  total: number;
};

export type GoalResponse = {
  year: number;
  target: number;
  finished: number;
  // null when no goal has been set for the selected year.
  goal: { target: number } | null;
};