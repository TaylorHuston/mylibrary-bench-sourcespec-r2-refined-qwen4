Feature: Personal library and annual reading goal
  As a signed-in reader of MyLibrary
  I want one page showing my own books and my reading goal for the year
  So that I can see my reading life at a glance and hold myself to a target

  Rule: My library shows each of my books with its status, progress or did-not-finish details, and my personal rating
    The personal library shows only the signed-in reader's own shelf entries. A book
    being read shows its logged progress; an abandoned book shows where it was stopped
    and why; every entry shows the reader's own rating as recorded, including on
    did-not-finish books (the did-not-finish exclusion applies only to public averages).

    Scenario: A reading book shows its progress and my rating
      Given a signed-in reader
      When I add a book with ISBN "9780000002709"
      Then I see a manual book entry form
      When I enter the title "Library Show One"
      And I enter the page count "300"
      And I submit the manual entry
      Then I am on the book page for "9780000002709"
      When I add the book to my shelf
      And I set my shelf status to "reading"
      And I log my progress as "150" pages
      And I rate the book "3.5" stars
      And I save my rating
      When I open the My Library page
      Then I am on the My Library page
      And I see "Library Show One" on my library as "reading"
      And I see the progress "150 of 300 pages (50%)" for "Library Show One"
      And I see my rating "3.5 stars" for "Library Show One"

    Scenario: A did-not-finish book shows where it was stopped and why
      Given a signed-in reader
      When I add a book with ISBN "9780000002808"
      Then I see a manual book entry form
      When I enter the title "Library Dnf Book"
      And I enter the page count "250"
      And I submit the manual entry
      Then I am on the book page for "9780000002808"
      When I add the book to my shelf
      And I set my shelf status to "did not finish"
      And I enter my stopping point "40"
      And I enter my reason "It never found its footing for me"
      And I save the did-not-finish outcome
      When I open the My Library page
      Then I am on the My Library page
      And I see "Library Dnf Book" on my library as "did not finish"
      And I see the did-not-finish record "Stopped at page 40 — It never found its footing for me" for "Library Dnf Book"
      And I see my rating "Not rated" for "Library Dnf Book"

    Scenario: Another reader does not see my books in their library
      Given a signed-in reader
      When I add a book with ISBN "9780000002907"
      Then I see a manual book entry form
      When I enter the title "Library Private Book"
      And I submit the manual entry
      Then I am on the book page for "9780000002907"
      When I add the book to my shelf
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the My Library page
      Then I do not see "Library Private Book" in my library
      And I see my library as empty

    Scenario: A reader whose shelf is empty sees an empty library state
      Given I am signed in as "reader2@mylibrary.local"
      When I open the My Library page
      Then I am on the My Library page
      And I see my library as empty

  Rule: The library can be filtered by reading status
    Filtering narrows the list to one shelf status; a filter without matches shows a
    clear empty state rather than an error.

    Scenario: Filtering by status shows only books with that status
      Given a signed-in reader
      When I add a book with ISBN "9780000003003"
      Then I see a manual book entry form
      When I enter the title "Filter Want Book"
      And I submit the manual entry
      Then I am on the book page for "9780000003003"
      When I add the book to my shelf
      When I open the catalog page
      When I add a book with ISBN "9780000003102"
      Then I see a manual book entry form
      When I enter the title "Filter Done Book"
      And I submit the manual entry
      Then I am on the book page for "9780000003102"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      When I open the My Library page
      And I filter my library by "Finished"
      Then I see "Filter Done Book" on my library as "finished"
      And I do not see "Filter Want Book" in my library

    Scenario: A filter without matches shows an empty state
      Given I am signed in as "reader2@mylibrary.local"
      When I open the My Library page
      And I filter my library by "Finished"
      Then I see no books match my library filters

  Rule: The library can be searched by title or author
    A search without matches shows a clear empty result state rather than an error.

    Scenario: Searching by title or author finds the book
      Given a signed-in reader
      When I add a book with ISBN "9780000003201"
      Then I see a manual book entry form
      When I enter the title "Library Search Me"
      And I enter the author "Miranda Meridian"
      And I submit the manual entry
      Then I am on the book page for "9780000003201"
      When I add the book to my shelf
      When I open the My Library page
      And I search my library for "Library Search Me"
      Then I see "Library Search Me" in my library
      When I search my library for "Meridian"
      Then I see "Library Search Me" in my library

    Scenario: A search without matches shows an empty result
      Given a signed-in reader
      When I add a book with ISBN "9780000003300"
      Then I see a manual book entry form
      When I enter the title "Library Unmatched Book"
      And I submit the manual entry
      Then I am on the book page for "9780000003300"
      When I add the book to my shelf
      When I open the My Library page
      And I search my library for "Zzzz No Such Title"
      Then I see no books match my library filters

  Rule: The library can be sorted, and title A-to-Z is the default
    Sorting options include title, recently updated, and rating. When sorting by
    rating, books without a rating come after rated ones.

    Scenario: The library is sorted by title by default
      Given a signed-in reader
      When I add a book with ISBN "9780000003409"
      Then I see a manual book entry form
      When I enter the title "Zephyr Library Book"
      And I submit the manual entry
      Then I am on the book page for "9780000003409"
      When I add the book to my shelf
      When I open the catalog page
      When I add a book with ISBN "9780000003508"
      Then I see a manual book entry form
      When I enter the title "Alpha Library Book"
      And I submit the manual entry
      Then I am on the book page for "9780000003508"
      When I add the book to my shelf
      When I open the My Library page
      Then my library books are ordered by title

    Scenario: The library can be sorted by recently updated
      Given a signed-in reader
      When I add a book with ISBN "9780000003607"
      Then I see a manual book entry form
      When I enter the title "Zebra Update Book"
      And I submit the manual entry
      Then I am on the book page for "9780000003607"
      When I add the book to my shelf
      When I open the catalog page
      When I add a book with ISBN "9780000003706"
      Then I see a manual book entry form
      When I enter the title "Apple Update Book"
      And I submit the manual entry
      Then I am on the book page for "9780000003706"
      When I add the book to my shelf
      When I open the book page for "9780000003607"
      And I set my shelf status to "reading"
      When I open the My Library page
      And I sort the library by "Recently updated"
      Then I see "Zebra Update Book" before "Apple Update Book" in my library

    Scenario: The library can be sorted by rating with unrated books last
      Given a signed-in reader
      When I add a book with ISBN "9780000003805"
      Then I see a manual book entry form
      When I enter the title "Rated High Book"
      And I submit the manual entry
      Then I am on the book page for "9780000003805"
      When I add the book to my shelf
      And I rate the book "5" stars
      And I save my rating
      When I open the catalog page
      When I add a book with ISBN "9780000003904"
      Then I see a manual book entry form
      When I enter the title "Rated Low Book"
      And I submit the manual entry
      Then I am on the book page for "9780000003904"
      When I add the book to my shelf
      And I rate the book "3" stars
      And I save my rating
      When I open the catalog page
      When I add a book with ISBN "9780000004000"
      Then I see a manual book entry form
      When I enter the title "Unrated Library Book"
      And I submit the manual entry
      Then I am on the book page for "9780000004000"
      When I add the book to my shelf
      When I open the My Library page
      And I sort the library by "Rating"
      Then I see "Rated High Book" before "Rated Low Book" in my library
      And I see "Rated Low Book" before "Unrated Library Book" in my library

  Rule: The library can be filtered by the reader's own tags
    A tag filter narrows the list to shelf entries carrying a selected tag;
    selecting several tags keeps entries carrying any of them (any-of). Tag
    filters combine with the status filter, search, and sort; a tag filter
    without matches shows the same clear empty state rather than an error.

    Scenario: Filtering by a tag shows only the tagged books
      Given a signed-in reader
      When I add a book with ISBN "9780000006608"
      Then I see a manual book entry form
      When I enter the title "Tag Filter One"
      And I submit the manual entry
      Then I am on the book page for "9780000006608"
      When I add the book to my shelf
      And I add the tag "favorites" to the book
      When I open the catalog page
      When I add a book with ISBN "9780000006707"
      Then I see a manual book entry form
      When I enter the title "Tag Filter Two"
      And I submit the manual entry
      Then I am on the book page for "9780000006707"
      When I add the book to my shelf
      When I open the My Library page
      And I filter my library by the tag "favorites"
      Then I see "Tag Filter One" in my library
      And I do not see "Tag Filter Two" in my library

    Scenario: A tag filter combines with the status filter
      Given a signed-in reader
      When I add a book with ISBN "9780000006806"
      Then I see a manual book entry form
      When I enter the title "Combo Tag Book"
      And I submit the manual entry
      Then I am on the book page for "9780000006806"
      When I add the book to my shelf
      And I add the tag "favorites" to the book
      And I set my shelf status to "finished"
      When I open the My Library page
      And I filter my library by the tag "favorites"
      And I filter my library by "Reading"
      Then I see no books match my library filters
      When I open the My Library page
      And I filter my library by the tag "favorites"
      Then I see "Combo Tag Book" in my library

    Scenario: A tag filter without matches shows an empty state
      Given I am signed in as "reader2@mylibrary.local"
      When I open the My Library page
      And I open a My Library address filtered by an unused tag
      Then I see no books match my library filters

  Rule: The browsing state is captured in a bookmarkable address
    The chosen filter, tag selection, search, and sort are captured in the
    address so a view can be bookmarked and revisited; an unrecognized
    selection falls back to the default view rather than failing.

    Scenario: A bookmarked library address revisits the same view
      Given a signed-in reader
      When I add a book with ISBN "9780000004109"
      Then I see a manual book entry form
      When I enter the title "Library Bookmark One"
      And I submit the manual entry
      Then I am on the book page for "9780000004109"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      When I open the My Library page
      And I filter my library by "Finished"
      And I search my library for "Library Bookmark One"
      And I remember the My Library address
      And I open the My Library address again in a fresh visit
      Then I am on the My Library page
      And I see "Library Bookmark One" on my library as "finished"
      And the My Library filter shows "Finished"
      And the My Library search field contains "Library Bookmark One"

    Scenario: An unrecognized view selection falls back to the default view
      Given a signed-in reader
      When I open a My Library address with an unrecognized view
      Then I am on the My Library page
      And the My Library filter shows "All books"
      And the My Library sort shows "Title A-to-Z"

    Scenario: A bookmarked library address revisits the tag-filtered view
      Given a signed-in reader
      When I add a book with ISBN "9780000006905"
      Then I see a manual book entry form
      When I enter the title "Bookmark Tag Book"
      And I submit the manual entry
      Then I am on the book page for "9780000006905"
      When I add the book to my shelf
      And I add the tag "bookmarked" to the book
      When I open the My Library page
      And I filter my library by the tag "bookmarked"
      And I remember the My Library address
      And I open the My Library address again in a fresh visit
      Then I am on the My Library page
      And I see "Bookmark Tag Book" in my library
      And the My Library tag filter shows "bookmarked"

  Rule: The reader keeps a personal annual reading goal per calendar year
    Each calendar year has its own goal, defaulting to the current calendar year. The
    target must be a whole number of books of at least 1; an attempt outside those
    bounds is refused and leaves the reader's previous goal for that year unchanged.
    Every completed read counts toward the year it was finished, so a re-read of a
    book counts again in the year the re-read was finished. did-not-finish and
    unfinished reads never count. A goal is private to its reader.

    Scenario: Setting a goal shows progress toward the target
      Given a signed-in reader
      When I open the My Library page
      Then I am on the My Library page
      And I see the goal year as this year
      When I set my reading goal for "this year" to "12" books
      Then I see my goal shows a target of "12" books for "this year"

    Scenario: Only finished books count toward the goal
      Given a signed-in reader
      When I remember my goal progress
      When I add a book with ISBN "9780000004307"
      Then I see a manual book entry form
      When I enter the title "Goal Counter Book"
      And I submit the manual entry
      Then I am on the book page for "9780000004307"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      Then my goal progress has increased by one book

    Scenario: Unfinished and abandoned books do not count toward the goal
      Given a signed-in reader
      When I remember my goal progress
      When I add a book with ISBN "9780000004406"
      Then I see a manual book entry form
      When I enter the title "Goal Reading Book"
      And I submit the manual entry
      Then I am on the book page for "9780000004406"
      When I add the book to my shelf
      And I set my shelf status to "reading"
      When I open the catalog page
      When I add a book with ISBN "9780000004505"
      Then I see a manual book entry form
      When I enter the title "Goal Dnf Book"
      And I submit the manual entry
      Then I am on the book page for "9780000004505"
      When I add the book to my shelf
      And I set my shelf status to "did not finish"
      And I enter my stopping point "10"
      And I enter my reason "I would rather read something else"
      And I save the did-not-finish outcome
      Then my goal progress is unchanged

    Scenario: Giving up on a finished book lowers the goal progress
      Given a signed-in reader
      When I add a book with ISBN "9780000004604"
      Then I see a manual book entry form
      When I enter the title "Goal Lower Book"
      And I submit the manual entry
      Then I am on the book page for "9780000004604"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      And I remember my goal progress
      When I set my shelf status to "did not finish"
      And I enter my stopping point "0"
      And I enter my reason "I will try again someday"
      And I save the did-not-finish outcome
      Then my goal progress has decreased by one book

    Scenario Outline: An invalid goal is refused and the previous goal stays
      Given a signed-in reader
      When I open the My Library page
      And I set my reading goal for "this year" to "5" books
      Then I see my goal shows a target of "5" books for "this year"
      When I attempt directly a reading goal of "<target>" books
      Then the goal attempt is refused
      And I see my goal shows a target of "5" books for "this year"

      Examples: target
        | 0   |
        | -2  |
        | 2.5 |

    Scenario: Goals are kept per year and switching years shows that year's goal
      Given a signed-in reader
      When I open the My Library page
      And I set my reading goal for "this year" to "5" books
      And I change the goal year to "2024"
      Then I see no goal set for "2024"
      When I set my reading goal for "2024" to "2" books
      Then I see my goal shows a target of "2" books for "2024"
      When I change the goal year to "this year"
      Then I see my goal shows a target of "5" books for "this year"

    Scenario: Another reader does not see my goal
      Given a signed-in reader
      When I open the My Library page
      And I set my reading goal for "this year" to "9" books
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the My Library page
      Then I see no goal set for "this year"