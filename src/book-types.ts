export type Book = {
  isbn13: string;
  title: string;
  authors: string[];
  pageCount: number | null;
  publishYear: number | null;
  description: string | null;
  coverUrl: string | null;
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