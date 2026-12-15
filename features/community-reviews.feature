Feature: Quarter-star ratings and community reviews
  As a signed-in member of MyLibrary
  I want to rate books at quarter-star precision and share my review
  So that my verdict is recorded and the community picture is honest

  Rule: Ratings run from 0.25 up to 5.00 stars in quarter-star steps
    A rating is any multiple of 0.25 from 0.25 through 5.00 inclusive;
    anything else is refused without altering what is already saved.

    Scenario: Rating a book with a review
      Given a signed-in reader
      When I add a book with ISBN "9780000001504"
      Then I see a manual book entry form
      When I enter the title "Scratch Rated Book"
      And I submit the manual entry
      Then I am on the book page for "9780000001504"
      When I rate the book "3.5" stars with the review "Great sandworms."
      And I save my rating
      Then I see my rating as "3.5"
      And I see the community rating as "3.5 from 1 rating"
      And I see the community review "Great sandworms."

    Scenario Outline: A rating outside quarter-star steps is refused
      Given a signed-in reader
      When I add a book with ISBN "<isbn>"
      Then I see a manual book entry form
      When I enter the title "Scratch Invalid Rating <isbn>"
      And I submit the manual entry
      Then I am on the book page for "<isbn>"
      When I rate the book "4" stars
      And I save my rating
      When I attempt directly a rating of "<rating>"
      Then the rating attempt is refused
      And I see my rating as "4"

      Examples:
        | isbn          | rating |
        | 9780000001603 | 0      |
        | 9780000001702 | -1     |
        | 9780000001801 | 3.3    |
        | 9780000001900 | 5.25   |

  Rule: Each reader keeps one rating and review per book, editable and deletable
    Deleting removes the rating and review as one unit behind a confirmation;
    nobody can change another reader's record.

    Scenario: A reader edits their own rating and review
      Given a signed-in reader
      When I add a book with ISBN "9780000002006"
      Then I see a manual book entry form
      When I enter the title "Scratch Edited Review"
      And I submit the manual entry
      Then I am on the book page for "9780000002006"
      When I rate the book "3" stars with the review "Good start."
      And I save my rating
      Then I see the community rating as "3 from 1 rating"
      When I rate the book "4.25" stars with the review "Grew on me."
      And I save my rating
      Then I see my rating as "4.25"
      And I see the community rating as "4.25 from 1 rating"
      And I see the community review "Grew on me."
      And I do not see the community review "Good start."

    Scenario: Deleting my rating asks for confirmation and erases the entry
      Given a signed-in reader
      When I add a book with ISBN "9780000002105"
      Then I see a manual book entry form
      When I enter the title "Scratch Deleted Review"
      And I submit the manual entry
      Then I am on the book page for "9780000002105"
      When I rate the book "4" stars with the review "Loved it."
      And I save my rating
      When I delete my rating and review
      Then I see a rating deletion confirmation
      When I cancel the rating deletion
      Then I see my rating as "4"
      When I delete my rating and review
      And I confirm the rating deletion
      Then I see that there are no ratings yet
      And I do not see the community review "Loved it."

    Scenario: Another reader cannot change my rating and review
      Given a signed-in reader
      When I add a book with ISBN "9780000002204"
      Then I see a manual book entry form
      When I enter the title "Scratch Guarded Review"
      And I submit the manual entry
      Then I am on the book page for "9780000002204"
      When I rate the book "4.5" stars with the review "Mine alone."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000002204"
      When another reader attempts to edit my rating directly
      Then the attempt is refused as not authorized
      When another reader attempts to delete my rating directly
      Then the attempt is refused as not authorized
      And I see the community rating as "4.5 from 1 rating"
      And I see the community review "Mine alone."

  Rule: A written review can stand on its own without a rating

    Scenario: A review without a rating leaves the rating picture untouched
      Given a signed-in reader
      When I add a book with ISBN "9780000002303"
      Then I see a manual book entry form
      When I enter the title "Scratch Review Only"
      And I submit the manual entry
      Then I am on the book page for "9780000002303"
      When I leave my rating out and write the review "No stars, just thoughts."
      And I save my rating
      Then I see that there are no ratings yet
      And I see the community review "No stars, just thoughts."

  Rule: The community rating shows on the book page and the catalog cards
    A book nobody has rated shows a clear "No ratings yet" state.
    A rating on a review hidden by moderation does not count toward the
    community rating (Story 08).

    Scenario: Two readers' ratings show as an average on the book page and catalog cards
      Given a signed-in reader
      When I add a book with ISBN "9780000002402"
      Then I see a manual book entry form
      When I enter the title "Scratch Averaged Book"
      And I submit the manual entry
      Then I am on the book page for "9780000002402"
      When I rate the book "4" stars
      And I save my rating
      Then I see the community rating as "4 from 1 rating"
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000002402"
      When I rate the book "3" stars
      And I save my rating
      Then I see the community rating as "3.5 from 2 ratings"
      When I open the catalog page
      And I search the catalog for "Scratch Averaged Book"
      Then I see the card rating for "Scratch Averaged Book" as "3.5 from 2 ratings"

    Scenario: A book nobody has rated shows the unrated state
      Given a signed-in reader
      When I add a book with ISBN "9780000002501"
      Then I see a manual book entry form
      When I enter the title "Scratch Unrated Book"
      And I submit the manual entry
      Then I am on the book page for "9780000002501"
      Then I see that there are no ratings yet
      When I open the catalog page
      And I search the catalog for "Scratch Unrated Book"
      Then I see the card rating for "Scratch Unrated Book" as "No ratings yet"

  Rule: A did-not-finish reader's rating does not count in the community picture
    The exclusion keys off the reader's current and historical reading state:
    abandoning a book removes its rating from the public summary, and
    returning restores it. A reader with a retained finished read keeps the
    rating eligible even if a later re-read was abandoned (Story 07). A reader
    who started reading a did-not-finish book again keeps the exclusion while
    that restarted attempt is still unfinished — including while it is being
    read — and becomes eligible again when the restarted attempt is finished
    (Story 09). A reader first reading the book keeps their rating counted.

    Scenario: Abandoning a rated book removes its rating, and returning restores it
      Given a signed-in reader
      When I add a book with ISBN "9780000002600"
      Then I see a manual book entry form
      When I enter the title "Scratch Dnf Review"
      And I submit the manual entry
      Then I am on the book page for "9780000002600"
      When I rate the book "5" stars with the review "Gave it a shot."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000002600"
      When I rate the book "3" stars
      And I save my rating
      Then I see the community rating as "4 from 2 ratings"
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      And I open the book page for "9780000002600"
      When I add the book to my shelf
      Then I see the book on my shelf as "want-to-read"
      When I set my shelf status to "did not finish"
      And I enter my stopping point "40"
      And I enter my reason "It never found its footing for me"
      And I save the did-not-finish outcome
      Then I see the community rating as "3 from 1 rating"
      And I see the community review "Gave it a shot."
      When I set my shelf status to "finished"
      Then I see the community rating as "4 from 2 ratings"

    Scenario: A restarted reading attempt keeps the rating excluded until it is finished
      Given a signed-in reader
      When I add a book with ISBN "9780000009029"
      Then I see a manual book entry form
      When I enter the title "Resume Rating Excluded"
      And I submit the manual entry
      Then I am on the book page for "9780000009029"
      When I rate the book "4" stars with the review "Trying again."
      And I save my rating
      When I add the book to my shelf
      And I set my shelf status to "did not finish"
      And I enter my stopping point "20"
      And I enter my reason "Saving it for a better week"
      And I save the did-not-finish outcome
      Then I see the community rating as "No ratings yet"
      When I start reading again the did-not-finish book
      Then I see the book on my shelf as "reading"
      And I see the community rating as "No ratings yet"
      When I open the catalog page
      And I search the catalog for "Resume Rating Excluded"
      Then I see the card rating for "Resume Rating Excluded" as "No ratings yet"
      When I open the book page for "9780000009029"
      When I set my shelf status to "finished"
      Then I see the community rating as "4 from 1 rating"
      When I open the catalog page
      And I search the catalog for "Resume Rating Excluded"
      Then I see the card rating for "Resume Rating Excluded" as "4 from 1 rating"

    Scenario: A reader first reading the book keeps their rating counted
      Given a signed-in reader
      When I add a book with ISBN "9780000009135"
      Then I see a manual book entry form
      When I enter the title "First Read Rating"
      And I submit the manual entry
      Then I am on the book page for "9780000009135"
      When I add the book to my shelf
      And I set my shelf status to "reading"
      And I rate the book "3" stars
      And I save my rating
      Then I see the community rating as "3 from 1 rating"

