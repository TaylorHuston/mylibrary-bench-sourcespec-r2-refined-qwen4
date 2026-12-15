Feature: Yearly reading stats
  As a signed-in reader of MyLibrary
  I want a private page showing what my reading year looked like
  So that I can see my finished reading and my abandoned reading kept apart

  Rule: The stats page shows a year's finished reading and average personal rating
    The stats page defaults to this calendar year and the selected year is
    bookmarkable in its address; an unrecognized or invalid year falls back to
    this year rather than failing. Figures count completed reads, so a re-read
    finished in the year counts again. A finished book with an unknown page
    count counts as a finished book but adds no pages. The average rating is
    over the reader's own ratings for the year's distinct rated books — the
    reader's own rating counts even when a librarian has hidden it from public
    view — and a year with no rated finished books shows a clear no-rated
    state rather than a number.

    Scenario: A reader sees this year's finished books, pages, and average rating
      Given a signed-in reader
      And I have no recorded reads in "this year"
      When I add a book with ISBN "9780000009012"
      Then I see a manual book entry form
      When I enter the title "Stats Year One"
      And I enter the page count "300"
      And I submit the manual entry
      Then I am on the book page for "9780000009012"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      And I rate the book "5" stars
      And I save my rating
      When I open the catalog page
      When I add a book with ISBN "9780000009128"
      Then I see a manual book entry form
      When I enter the title "Stats Year Two"
      And I enter the page count "200"
      And I submit the manual entry
      Then I am on the book page for "9780000009128"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      And I rate the book "4" stars
      And I save my rating
      When I open the yearly stats page
      Then I am on the yearly stats page
      And I see my stats year as "this year"
      And I see my books finished as "2"
      And I see my pages finished as "500"
      And I see my average rating as "4.5"

    Scenario: A re-read finished in the same year counts again
      Given a signed-in reader
      And I have no recorded reads in "this year"
      When I add a book with ISBN "9780000009234"
      Then I see a manual book entry form
      When I enter the title "Stats Reread Book"
      And I enter the page count "300"
      And I submit the manual entry
      Then I am on the book page for "9780000009234"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      When I start a re-read of the book as "finished"
      When I open the yearly stats page
      Then I see my books finished as "2"
      And I see my pages finished as "600"

    Scenario: A finished book with an unknown page count adds no pages
      Given a signed-in reader
      And I have no recorded reads in "this year"
      When I add a book with ISBN "9780000009340"
      Then I see a manual book entry form
      When I enter the title "Stats Unknown Pages"
      And I submit the manual entry
      Then I am on the book page for "9780000009340"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      When I open the yearly stats page
      Then I see my books finished as "1"
      And I see my pages finished as "0"

    Scenario: A year with no rated finished books shows a no-rated state
      Given a signed-in reader
      And I have no recorded reads in "this year"
      When I add a book with ISBN "9780000009456"
      Then I see a manual book entry form
      When I enter the title "Stats Unrated Finish"
      And I enter the page count "250"
      And I submit the manual entry
      Then I am on the book page for "9780000009456"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      When I open the yearly stats page
      Then I see my books finished as "1"
      And I see no rated books in my stats

    Scenario: My own hidden rating still counts in my stats
      Given a signed-in reader
      And I have no recorded reads in "this year"
      When I add a book with ISBN "9780000009562"
      Then I see a manual book entry form
      When I enter the title "Stats Hidden Rating"
      And I enter the page count "250"
      And I submit the manual entry
      Then I am on the book page for "9780000009562"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      And I rate the book "5" stars with the review "Loved it anyway."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000009562"
      When I flag the community review "Loved it anyway." with the reason "It is spam."
      When I sign out
      And I sign in with email "librarian@mylibrary.local" and password "password123"
      When I open the moderation page
      And I choose to hide the community review "Loved it anyway." with the reason "Violates community guidelines"
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      When I open the yearly stats page
      Then I see my books finished as "1"
      And I see my average rating as "5"

    Scenario: A bookmarked stats address revisits the same year
      Given a signed-in reader
      When I open the yearly stats page
      And I change the stats year to "2024"
      And I remember the yearly stats address
      And I open the yearly stats address again in a fresh visit
      Then I am on the yearly stats page
      And I see my stats year as "2024"

    Scenario: An unrecognized stats year falls back to this year
      Given a signed-in reader
      When I open a yearly stats address for "1850"
      Then I am on the yearly stats page
      And I see my stats year as "this year"

  Rule: The stats page keeps did-not-finish outcomes separate from finished totals
    An abandoned read is attributed to the calendar year its outcome was
    recorded. The page reports the year's abandoned reads and the pages read
    before stopping separately from the finished figures; an abandoned book
    never contributes to finished books, finished pages, or the finished
    rating average. A book abandoned in one year and finished in another
    appears in both years' figures without double-counting. A year with no
    reading activity shows a clear empty-year message alongside labeled zero
    readouts rather than omitting the stat blocks.

    Scenario: An abandoned book appears in the did-not-finish summary only
      Given a signed-in reader
      And I have no recorded reads in "this year"
      When I add a book with ISBN "9780000009678"
      Then I see a manual book entry form
      When I enter the title "Stats Dnf Book"
      And I enter the page count "250"
      And I submit the manual entry
      Then I am on the book page for "9780000009678"
      When I add the book to my shelf
      And I set my shelf status to "did not finish"
      And I enter my stopping point "40"
      And I enter my reason "It never found its footing for me"
      And I save the did-not-finish outcome
      When I open the yearly stats page
      Then I see my books finished as "0"
      And I see my pages finished as "0"
      And I see my did-not-finish summary with "1" abandements and "40" pages read before stopping

    Scenario: An abandonment is attributed to the year it was recorded
      Given a signed-in reader
      And I have no recorded reads in "this year"
      And I have no recorded reads in "2024"
      When I add a book with ISBN "9780000009784"
      Then I see a manual book entry form
      When I enter the title "Stats Old Dnf Book"
      And I enter the page count "250"
      And I submit the manual entry
      Then I am on the book page for "9780000009784"
      When I add the book to my shelf
      And I have a did-not-finish read of the book in "2024"
      When I open the yearly stats page
      Then I see an empty stats state for "this year"
      When I change the stats year to "2024"
      Then I see my did-not-finish summary with "1" abandements and "40" pages read before stopping
      And I see my books finished as "0"

    Scenario: A book abandoned in one year and finished in another counts in both
      Given a signed-in reader
      And I have no recorded reads in "this year"
      And I have no recorded reads in "2024"
      When I add a book with ISBN "9780000009890"
      Then I see a manual book entry form
      When I enter the title "Stats Resume Book"
      And I enter the page count "300"
      And I submit the manual entry
      Then I am on the book page for "9780000009890"
      When I add the book to my shelf
      And I have a did-not-finish read of the book in "2024"
      When I start reading again the did-not-finish book
      Then I see the book on my shelf as "reading"
      When I set my shelf status to "finished"
      When I open the yearly stats page
      Then I see my books finished as "1"
      And I see my pages finished as "300"
      And I see my did-not-finish summary with "0" abandements and "0" pages read before stopping
      When I change the stats year to "2024"
      Then I see my did-not-finish summary with "1" abandements and "40" pages read before stopping
      And I see my books finished as "0"

    Scenario: A year with no reading activity shows an empty stats state
      Given I am signed in as "reader2@mylibrary.local"
      When I open the yearly stats page
      Then I see an empty stats state for "this year"
      And I see my books finished as "0"
      And I see my pages finished as "0"
      And I see no rated books in my stats
      And I see my did-not-finish summary with "0" abandements and "0" pages read before stopping

    Scenario: Stats are private to their reader
      Given a signed-in reader
      When I add a book with ISBN "9780000009906"
      Then I see a manual book entry form
      When I enter the title "Stats Private Book"
      And I enter the page count "250"
      And I submit the manual entry
      Then I am on the book page for "9780000009906"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      When I open the yearly stats page
      Then I see an empty stats state for "this year"

  Rule: The stats page is protected and reachable from the reader's library
    The stats page requires a signed-in reader, and the reader's library links
    to it.

    Scenario: A signed-out visitor opening the stats page is directed to sign in
      When I open the yearly stats page
      Then I am directed to the sign-in page

    Scenario: A reader reaches the stats page from their library
      Given a signed-in reader
      When I open the My Library page
      Then I see a link to the yearly stats page
      When I open the yearly stats page from my library
      Then I am on the yearly stats page
