# MyLibrary — Product Overview & External Contract (Round 2: Behavioral)

## 1. What We're Building

**MyLibrary** is a self-hosted personal book-tracking and community review web app (in the spirit of Goodreads and StoryGraph).

- **Readers (`reader`)** browse a shared catalog, add books by ISBN or manually, keep their own personal reading shelf and progress, rate and review books, track an annual reading goal, and flag inappropriate community reviews.
- **Librarians (`librarian`)** can do everything a reader does, plus curate canonical book metadata, manage catalog entries, and moderate flagged reviews.

Features will be delivered incrementally across sequenced behavioral User Stories. Internal architecture, API design, database schema, and visual styling are completely up to you.

---

## 2. External Testability & Route Contract

Only the external boundaries below are pinned so automated end-to-end tests can interact with the running application:

1. **Seeded Local Accounts (via `npm run db:reset`):**
   - `reader1@mylibrary.local` / `password123` (`reader`)
   - `reader2@mylibrary.local` / `password123` (`reader`)
   - `librarian@mylibrary.local` / `password123` (`librarian`)
2. **Seeded Catalog Baseline:**
   - At least 12 initial catalog books (so pagination is exercised), including at minimum:
     - `9780140449136` — *The Odyssey* by Homer (`541` pages, `1996`)
     - `9780441172719` — *Dune* by Frank Herbert (`688` pages, `1965`)
3. **Health Check:** Unauthenticated `GET /health` returning `200 OK` when the app and database are ready.
4. **External ISBN Lookup Service:** Read `ISBN_API_BASE_URL` from the environment and fetch `GET {ISBN_API_BASE_URL}/isbn/{isbn13}.json`, which returns:
   ```json
   {
     "isbn13": "9780140449136",
     "title": "The Odyssey",
     "authors": ["Homer"],
     "pageCount": 541,
     "publishYear": 1996,
     "description": "Optional synopsis text.",
     "coverUrl": "https://example.invalid/covers/9780140449136.jpg"
   }
   ```
5. **Top-Level Page Routes:** `/login`, `/catalog`, `/books/:isbn13`, `/my-library`, `/my-library/stats`, `/moderation` (introduced as their stories arrive).
6. **Accessible Semantics:** Use standard semantic HTML landmarks (`nav`, `main`, headings), labeled form controls, and confirmation dialogs for destructive actions; keep pages usable on desktop and mobile viewports.

---

## 3. Out of Scope
Public signup, password reset, third-party OAuth, social following/messaging, e-book hosting, file uploads, CSV import, AI summaries, billing, or cloud deployment.
