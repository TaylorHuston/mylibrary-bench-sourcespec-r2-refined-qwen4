---
workflow: sspc-change
status: completed
---
# Change: Story 09 — Yearly Reading Stats & Revisiting DNF Books

> Approved behavioral proposal (human review, this conversation; resolutions
> recorded in its Review / approval section). Approval accepts the proposed
> behavior and authorizes implementation, BDD behavior updates, and
> verification; it does not authorize Git commits or change closeout.

## Why

Readers keep a rich private history — annual reading goals, per-read sessions,
quarter-star personal ratings, and did-not-finish records with stopping points —
but today there is no place to see what a year actually looked like.
`PRD.md` §2 already names `/my-library/stats` as a top-level reader route, yet
the page does not exist. Readers who want to answer "how much did I read this
year, and what did I abandon?" must reconstruct it by hand.

A second gap compounds this: a reader who abandoned a book (`dnf`) has no
first-class way to give it another honest try. The existing shelf form edits the
current read **in place**, so moving a did-not-finish book back to `reading`
overwrites the stopping record — the reader's earlier DNF history is erased,
which defeats the purpose of keeping DNF history at all. Readers who want to
retry a book should be able to resume it without losing the record of why and
where they stopped.

## Desired outcome

- A signed-in reader can open a **private, year-selectable stats page** at
  `/my-library/stats` (reachable from the My Library page) and see, for the
  selected calendar year:
  - **books finished** that year (each completed read counts, so a re-read
    finished that year counts again, matching the Annual Reading Goal rule);
  - **total pages finished** for those reads;
  - **average personal rating** — the reader's own rating on books finished
    that year, over rated finishes only.
- The same page shows a **separate did-not-finish summary** for the selected
  year: how many reads were abandoned and how many pages were read before
  stopping — kept strictly separate so abandoned books never inflate finished
  totals.
- The selected year is **bookmarkable** in the address (default: this year);
  an unrecognized or invalid year falls back to the default rather than failing.
- A reader whose book is currently `dnf` sees a **"Start Reading Again"**
  control. Starting again makes the book `reading` and begins a fresh read,
  while the earlier did-not-finish record **remains in the reader's read
  history**. The resumed read can then be finished normally (choosing the
  completion date, blank = today); that finish counts toward the Annual
  Reading Goal of the year it was finished. The earlier DNF record is never
  erased by resuming or by finishing.

## Behavioral baseline

- Product / app(s): MyLibrary — `/Users/taylor/mylibrary-bench-qwen4/c/mylibrary`
  (standalone run per its `AGENTS.md`; branch `main`, working tree clean).
- Idea: none — the app repository owns its Change convention
  (`docs/changes/<slug>/change.md`, archived under `docs/changes/archive/` after
  closeout; see stories 01–08).
- Current behavior:
  - `features/route-protection.feature` — *Protected pages require a signed-in
    visitor*; unknown pages and data requests have clear refusal states.
  - `features/app-shell.feature` — *Every signed-in page identifies the
    signed-in user and offers navigation* (catalog and My Library links today).
  - `features/my-library.feature` — *The reader keeps a personal annual reading
    goal per calendar year*: every completed read counts toward the year it was
    finished (re-reads count again); `did-not-finish` and unfinished reads never
    count; *The browsing state is captured in a bookmarkable address* with
    fallback for unrecognized selections.
  - `features/reading-progress.feature` — *Did Not Finish asks where they stopped
    and a quick reason why* (stopping point + reason; 0 is a valid stopping
    point; incomplete answers keep the reader's draft).
  - `features/re-reads.feature` — *Starting a re-read never erases or rewrites
    earlier read records*; *Every completed read counts toward the year it was
    finished*; *Read history is private to its reader*; *Finishing a read
    records the completion date*.
  - `PRD.md` §2.5 pins `/my-library/stats` in the top-level route contract
    (introduced "as their stories arrive"); no `.feature` yet covers it.
- Evidence / gaps:
  - No existing Feature, Rule, or Scenario covers the stats page; this is a
    requested addition, not documented accepted behavior.
  - The in-place status edit that overwrites a DNF stopping record is today's
    implementation behavior (shelf form edits the current read in place). It is
    not blessed by any Scenario; the only recorded guarantee in this area is the
    re-read Feature's "never erases or rewrites earlier read records".
  - `ReadSession` today records no date for *when* a read was abandoned, so the
    abandonment year is not currently an addressable fact (see Open questions).

## Proposed behavioral changes

### Add

- **Feature (proposed): Yearly reading stats** — as a signed-in reader, I want
  a private stats page for any year so I can see what my reading life looked
  like.
  - Rule: The stats page shows this year's reading outcome by default and any
    selected year on a bookmarkable address.
    - Scenario: A reader opening `/my-library/stats` sees finished reads, total
      pages finished, and the average personal rating for books finished this
      calendar year.
    - Scenario: A bookmarked stats address for another year revisits that year's
      stats; an unrecognized or invalid year shows this year rather than failing.
  - Rule: The stats page keeps did-not-finish outcomes separate from finished
    totals.
    - Scenario: For the selected year, the page separately reports the number of
      reads abandoned and the total pages read before stopping, never merged
      into the finished books, finished pages, or finished-rating figures.
    - Scenario: A reader with no reads in the selected year sees a clear empty
      stats state rather than an error.
  - Rule: Stats are private to their reader.
    - Scenario: A signed-out visitor opening the stats page is directed to sign
      in, and one reader never sees another reader's stats (extends
      *Protected pages require a signed-in visitor*).
- Rule (proposed, in Re-reads and personal read history): A reader can start
  reading a did-not-finish book again without erasing the earlier DNF record.
  - Scenario: Starting again on a did-not-finish book shows it as `reading`
    ("Start Reading Again" control) while the read history still shows the
    earlier did-not-finish read with its stopping point and reason.
  - Scenario: Finishing the resumed read records its completion date (blank =
    today), counts toward the Annual Reading Goal of the year it was finished,
    and leaves the earlier did-not-finish record in the history.

### Modify

- None. The re-read and DNF-capture outcomes themselves are unchanged; this
  Change adds a new entry point (resume) into the existing history mechanism
  rather than altering how a read is recorded once started.

### Remove

- None.

### Preserve

- Every completed read counts toward the Annual Reading Goal of the year it was
  finished, and unfinished/did-not-finish reads never count
  (`my-library.feature`, `re-reads.feature`) — stats must be consistent with,
  not a second contradictory counting, of this rule.
- Starting a re-read never erases or rewrites earlier read records; read
  history is private to its reader (`re-reads.feature`).
- DNF capture requirements — stopping point (0 valid) and non-empty quick
  reason, with draft preserved on incomplete answers (`reading-progress.feature`).
- Route protection: signed-out visitors are directed to sign in; unknown pages
  and unauthorized data requests show clear states (`route-protection.feature`).
- One row per book and one public rating per reader in the library
  (`re-reads.feature`); resuming a DNF book must not duplicate the library row.

## Constraints and non-goals

- Constraints:
  - The stats page is private; nothing on it is exposed to other readers or in
    public averages.
  - Abandoned books must never contribute to finished books/pages/rating
    figures, and finished totals must never absorb DNF pages.
  - Existing readers' saved data (shelf entries, read sessions, goals, ratings)
    must be preserved.
- Out of scope: charts or trends across years beyond the selectable stats
  themselves; community/public statistics; exporting data; changing how the
  Annual Reading Goal counts; changing DNF capture; nav-bar changes beyond what
  is needed to reach the page; anything about stories 01–08 behavior.

## Open questions and assumptions

- Questions / conflicts:
  1. **Which year an abandonment belongs to.** Today no read session records a
     date for when it was abandoned, so the DNF summary has no year to key on.
     Proposed: an abandoned read is attributed to the calendar year the reader
     recorded giving up (i.e., the DNF outcome records a date, defaulting to
     today). Please confirm.
  2. **A book abandoned in one year and finished in another.** Proposed: it
     appears in the finished stats of the year it was finished **and** remains
     in the abandoned summary of the year it was abandoned — history is never
     rewritten. The alternative (a later finish removes it from the earlier
     year's DNF summary) was rejected as contradicting "without erasing their
     earlier DNF history". Please confirm.
  3. **Books with unknown page count.** Proposed: a finished book without a
     known page count still counts as a finished book but contributes no pages
     to the total; likewise an abandonment with a recorded stopping point
     contributes its stopped pages. Please confirm.
  4. **Average rating scope.** Proposed: the average is over the reader's own
     ratings for books finished in the selected year (each finished read's
     current personal rating), excluding unrated finishes; if no rated
     finishes exist, the page shows "not rated" rather than 0. If a rated book
     was finished twice in the year, please confirm whether it is averaged once
     or once per finish (proposal: once per rated book, not per read).
  5. **Entry point.** Request says reachable "from `/my-library` or the nav".
     Proposed: a link from the My Library page only; the app-shell nav is
     unchanged. Confirm if a nav link is wanted.
- Assumptions:
  - "Start Reading Again" is offered when the book's current shelf status is
    `did not finish`, and it uses the existing read-history mechanism (a new
    read as `reading`), so no new counting rules are invented for resumes.
  - The stats figures are derived from read sessions (the same source as goal
    counting), not from shelf status, so they stay correct for re-reads and
    removed reads.
- Baseline gaps: no `.feature` coverage exists for the stats page; the in-place
  DNF overwrite is an undocumented implementation behavior, treated here as the
  gap to close rather than accepted behavior.

## Review / approval

**Approved** (human review, this conversation). All five open questions were
resolved and confirmed by the human reviewer:

1. **Abandonment year attribution — confirmed.** Record when a did-not-finish
   session was recorded (default today) so DNF sessions attribute to the year
   recorded; undated legacy DNFs are not counted in a specific year unless
   dated.
2. **Abandoned in year X, finished in year Y — confirmed.** The book counts in
   year Y's finished stats (matching that year's Annual Reading Goal) while the
   historical DNF session is preserved in year X's separate DNF summary,
   without double-counting into finished books or finished pages.
3. **Unknown page counts — confirmed.** Sum canonical book page counts across
   finished sessions in that year (each finished session adds the book's page
   count; unknown page counts add 0 without NaN), and convert percentage-recorded
   DNF stops consistently to whole pages using the canonical page count (0 if
   the page count is unknown).
4. **Average-rating scope — confirmed.** Average across distinct rated books
   finished in that year, with a clear "No rated books" state and no NaN when
   there are none; the owner's own personal rating counts even if hidden from
   public view.
5. **Entry point — confirmed.** Linking to `/my-library/stats` from
   `/my-library`, with a bookmarkable `?year=YYYY` selector defaulting to the
   current year.

Approval accepts the proposed behavior and authorizes implementation, BDD
behavior updates, and verification; it does not authorize Git commits or change
closeout (hold before close; no commits).

**UAT revisions (approved, human reviewer, this conversation).** UAT passed
44/46 with zero regressions across Stories 01–08 and surfaced two behavioral
refinements, both approved for implementation within this Change:

1. **Public rating eligibility while a re-started DNF book is still
   'reading'.** When a reader previously marked a book DNF (with no prior
   finished read) and clicks 'Start Reading Again', their rating stays
   excluded from the public rating summary on both `/books/:isbn13` and
   `/catalog` while the restarted attempt is still 'reading' (and they have no
   retained finished read); once they mark the restarted attempt 'finished',
   their rating (if not hidden by moderation) becomes eligible and counts in
   the public summary. Story 04's direct dnf -> finished toggle behavior is
   kept intact.
2. **Empty-year stat readouts on /my-library/stats.** For a year with no
   activity, the page still renders the labeled zero stat readouts (0 books
   finished, 0 pages finished, No rated books, 0 DNF count, 0 DNF pages)
   alongside the empty-year message, rather than omitting the stat blocks
   entirely.

<!--
Home: docs/changes/story-09-.../change.md per the repo's declared convention
(stories 01–08 archive the same shape after closeout). Current .feature files,
tests, code, and the database are unchanged by this proposal.
-->

## Closeout

- **Date / outcome:** 2026-12-14 — `completed`.
- **Implementation / behavioral baseline updates:**
  - `features/yearly-stats.feature` (new) — Yearly reading stats: default and
    bookmarkable `?year=YYYY` selection with fallback, separate DNF summary,
    empty-year state with labeled zero readouts, rating scope ("No rated
    books"), privacy, and the cross-year abandonment/finish attribution rules
    from the approval.
  - `features/re-reads.feature` — new Rule "A reader can start reading a
    did-not-finish book again without erasing the earlier record" with three
    scenarios (resume keeps history, resumed finish counts and keeps the DNF
    record, control not offered when not DNF).
  - `features/community-reviews.feature` — DNF rating-exclusion Rule extended
    (approved UAT revision 1) with two scenarios: a restarted reading attempt
    keeps the rating excluded until finished; a first-reading reader keeps the
    rating counted.
  - Supporting changes: `prisma/schema.prisma` (`ReadSession.abandonedAt`),
    `server/stats.ts` (new), `server/shelves.ts`, `server/reviews.ts`,
    `server/app.ts`, `src/StatsPage.tsx` (new), `src/ShelfPanel.tsx`,
    `src/MyLibraryPage.tsx`, `src/App.tsx`, `src/book-types.ts`, plus BDD
    step/world support and `server/story09.test.ts`.
- **Scenario-diff audit:** `git diff` on existing `features/*.feature` and
  existing tests shows additions only, plus two authorized changes: (1) the
  `community-reviews.feature` DNF-exclusion Rule narrative extended with the
  approved UAT-revision resume semantics — no existing scenario, step, or
  assertion weakened or deleted; (2) `server/story07.test.ts` in-place-edit
  expectation updated from 1 to 2 sessions because the approved Change
  explicitly replaces the in-place DNF overwrite with append-on-resume.
  Both fall within the approved Add/UAT-revision deltas; no unauthorized
  regression found.
- **Fresh full verification (this run):**
  - `npm run bdd` (fresh full build + full cucumber-js suite): **161
    scenarios, 2487 steps — all passed** (includes the UAT revisions; the
    earlier 44/46 UAT gaps are closed, latest UAT 46/46).
  - `npm test` (vitest unit/integration): **138/138 passed** (11 files).
  - `npm run typecheck`: passed.
  - `npm run lint`: passed, no findings.
- **ADR check:** the only schema move is the additive `ReadSession.abandonedAt`
  date, whose year-attribution semantics were resolved and approved inside this
  Change's Review section; no consequential architectural or security tradeoff
  was made, so no ADR candidate is recorded.
- **SourceSpec:** local graph cache (`.sourcespec/cache/`, gitignored) refreshed
  via `sourcespec list`/`inspect`; 14 new `yearly-stats.feature` behaviors plus
  the new review-exclusion scenarios are discovered, runtime edges loaded from
  the full BDD run. No committed YAML catalogs exist or require reconciliation.
- **Working tree:** `git status` shows only Story 09 implementation files and
  this Change folder; scratch databases under `.data/` are gitignored.
- **Accepted gaps:** none reported.

Archived to `docs/changes/archive/story-09-yearly-reading-stats-and-revisiting-dnf/`.
No Git commits made (closeout is left staged for human review/commit).
