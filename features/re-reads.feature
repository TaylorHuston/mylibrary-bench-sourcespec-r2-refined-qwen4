Feature: Re-reads and personal read history
  As a reader who loves a book
  I want to read it again and keep my history of every time I read it
  So that my past reads survive my next read

  Rule: Starting a re-read never erases or rewrites earlier read records
    A reader may start a re-read of a book they have read before, making the new
    read in progress, finished, or did-not-finish. Each read of a book is a
    separate read session in the reader's private read history, recorded with its
    outcome: a finished read shows when it was finished, a did-not-finish read
    shows where it stopped and why, and an in-progress read shows as in progress.
    Starting a re-read leaves every earlier read untouched.

    Scenario: Starting a re-read of a finished book keeps the earlier finish
      Given a signed-in reader
      When I add a book with ISBN "9780000008107"
      Then I see a manual book entry form
      When I enter the title "Reread Keeps History"
      And I submit the manual entry
      Then I am on the book page for "9780000008107"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      And I remember my goal progress
      When I start a re-read of the book as "reading"
      Then I see the book on my shelf as "reading"
      And I see my read history with "2" reads
      And I see a finished read in my history
      And my goal progress is unchanged

    Scenario: Finishing a re-read in the same year counts the book again
      Given a signed-in reader
      When I add a book with ISBN "9780000007100"
      Then I see a manual book entry form
      When I enter the title "Reread Counts Again"
      And I submit the manual entry
      Then I am on the book page for "9780000007100"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      And I remember my goal progress
      When I start a re-read of the book as "finished"
      Then my goal progress has increased by one book
      And I see my read history with "2" reads
      And I see "2" finished reads in my history

    Scenario: A did-not-finish re-read asks where the reader stopped and why
      Given a signed-in reader
      When I add a book with ISBN "9780000007209"
      Then I see a manual book entry form
      When I enter the title "Reread Dnf Capture"
      And I submit the manual entry
      Then I am on the book page for "9780000007209"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      When I start a re-read of the book as "did not finish"
      Then I see a re-read did-not-finish capture form
      When I enter my re-read stopping point "12"
      And I submit an empty re-read did-not-finish answer
      Then I see a did-not-finish validation error
      And my re-read did-not-finish draft is preserved with stopping point "12"
      When I enter my re-read reason "I wanted to savor it but life happened"
      And I save the re-read did-not-finish outcome
      Then I see the book on my shelf as "did not finish"
      And I see my did-not-finish record "Stopped at 12 pages — I wanted to savor it but life happened"
      And I see my read history with "2" reads

  Rule: Every completed read counts toward the year it was finished
    Each completed read is counted toward the calendar year in which it was
    finished. A re-read of the same book counts again in each year a read was
    finished. did-not-finish and unfinished reads never count.

    Scenario: Reads count toward the year each was finished
      Given a signed-in reader
      When I add a book with ISBN "9780000007407"
      Then I see a manual book entry form
      When I enter the title "Reread Year Split"
      And I submit the manual entry
      Then I am on the book page for "9780000007407"
      When I add the book to my shelf
      And I have a finished read of the book in "2025"
      Then the goal for "2025" counts "1" finished read
      And I remember my goal progress
      When I start a re-read of the book as "finished"
      Then my goal progress has increased by one book
      And the goal for "2025" counts "1" finished read
      And I see my read history with "2" reads

  Rule: A reader can remove an individual read
    A reader can remove a single read session, for example one logged by
    mistake, with the same confirmation-before-effect guardrail as shelf
    removal. Removing one read leaves all other reads untouched.

    Scenario: Removing the re-read leaves the earlier read counted
      Given a signed-in reader
      When I add a book with ISBN "9780000007506"
      Then I see a manual book entry form
      When I enter the title "Reread Remove Newest"
      And I submit the manual entry
      Then I am on the book page for "9780000007506"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      When I start a re-read of the book as "finished"
      And I remember my goal progress
      When I remove the newest read from my history
      Then my goal progress has decreased by one book
      And I see the book on my shelf as "finished"
      And I see my read history with "1" read

    Scenario: Removing an earlier read drops that year's count and keeps the newer read
      Given a signed-in reader
      When I add a book with ISBN "9780000007605"
      Then I see a manual book entry form
      When I enter the title "Reread Remove Earlier"
      And I submit the manual entry
      Then I am on the book page for "9780000007605"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      When I start a re-read of the book as "finished"
      And I remember my goal progress
      When I remove the earlier read from my history
      Then my goal progress has decreased by one book
      And I see the book on my shelf as "finished"
      And I see my read history with "1" read

    Scenario: Removing the book from the shelf erases its read history
      Given a signed-in reader
      When I add a book with ISBN "9780000007704"
      Then I see a manual book entry form
      When I enter the title "Reread Erased History"
      And I submit the manual entry
      Then I am on the book page for "9780000007704"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      When I start a re-read of the book as "finished"
      And I see my read history with "2" reads
      When I remove the book from my shelf
      And I confirm the removal
      Then I do not see the book on my shelf
      When I add the book to my shelf
      Then I see no reads in my history

  Rule: Read history is private to its reader
    The read history belongs to the signed-in reader. Another reader sees no
    part of it.

    Scenario: Another reader sees none of my read history
      Given a signed-in reader
      When I add a book with ISBN "9780000007803"
      Then I see a manual book entry form
      When I enter the title "Reread Private History"
      And I submit the manual entry
      Then I am on the book page for "9780000007803"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      When I start a re-read of the book as "finished"
      And I see my read history with "2" reads
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000007803"
      Then I do not see a read history
      When I add the book to my shelf
      Then I see no reads in my history

  Rule: Re-reads keep one rating per book and one library row
    A re-read never creates an additional public rating, and the personal
    library keeps showing one row per book.

    Scenario: A re-read keeps my one public rating
      Given a signed-in reader
      When I add a book with ISBN "9780000007902"
      Then I see a manual book entry form
      When I enter the title "Reread One Rating"
      And I submit the manual entry
      Then I am on the book page for "9780000007902"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      And I rate the book "4" stars
      And I save my rating
      And I see the community rating as "4 from 1 rating"
      When I start a re-read of the book as "finished"
      Then I see the community rating as "4 from 1 rating"
      And I see my rating as "4"

    Scenario: A re-read does not duplicate my library row
      Given a signed-in reader
      When I add a book with ISBN "9780000008008"
      Then I see a manual book entry form
      When I enter the title "Reread Single Row"
      And I submit the manual entry
      Then I am on the book page for "9780000008008"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      When I start a re-read of the book as "finished"
      When I open the My Library page
      Then I see "Reread Single Row" in my library
      And I see "Reread Single Row" on my library as "finished"

  Rule: Finishing a read records the completion date
    When a reader marks a read finished — on the shelf or on a re-read — they
    can record the completion date; leaving it blank records today. Each
    completed read counts toward the Annual Reading Goal of its completion
    date's calendar year, and the read history shows the date recorded.

    Scenario: Finishing a book records the completion date I choose
      Given a signed-in reader
      When I add a book with ISBN "9780000008206"
      Then I see a manual book entry form
      When I enter the title "Chosen Finish Date"
      And I submit the manual entry
      Then I am on the book page for "9780000008206"
      When I add the book to my shelf
      And I finish the book on "2023-11-10"
      Then I see my read history with a finished read on "2023-11-10"
      And the goal for "2023" counts "1" finished read

    Scenario: A finished re-read records the completion date I choose
      Given a signed-in reader
      When I add a book with ISBN "9780000008305"
      Then I see a manual book entry form
      When I enter the title "Reread Chosen Date"
      And I submit the manual entry
      Then I am on the book page for "9780000008305"
      When I add the book to my shelf
      And I finish the book on "2021-05-01"
      And I start a finished re-read on "2022-05-01"
      Then I see my read history with "2" reads
      And I see my read history with a finished read on "2021-05-01"
      And I see my read history with a finished read on "2022-05-01"
      And the goal for "2021" counts "1" finished read
      And the goal for "2022" counts "1" finished read

    Scenario: Leaving the completion date blank records today
      Given a signed-in reader
      When I add a book with ISBN "9780000008404"
      Then I see a manual book entry form
      When I enter the title "Blank Date Finish"
      And I submit the manual entry
      Then I am on the book page for "9780000008404"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      Then I see my read history with a finished read dated today

  Rule: An abandoned re-read keeps a retained finished read's rating eligible
    A reader with a retained finished read keeps their public rating eligible
    and counted even if a later re-read was abandoned. Only a reader with no
    retained finished read has their rating excluded from the public average.

    Scenario: A retained finished read keeps the rating eligible after an abandoned re-read
      Given a signed-in reader
      When I add a book with ISBN "9780000008503"
      Then I see a manual book entry form
      When I enter the title "Eligible After Dnf Reread"
      And I submit the manual entry
      Then I am on the book page for "9780000008503"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      And I rate the book "4" stars
      And I save my rating
      When I start a re-read of the book as "did not finish"
      And I enter my re-read stopping point "20"
      And I enter my re-read reason "Wanted to try once more"
      And I save the re-read did-not-finish outcome
      Then I see the book on my shelf as "did not finish"
      And I see the community rating as "4 from 1 rating"
      When I open the catalog page
      And I search the catalog for "Eligible After Dnf Reread"
      Then I see the card rating for "Eligible After Dnf Reread" as "4 from 1 rating"

  Rule: A reader can start reading a did-not-finish book again without erasing the earlier record
    A reader whose book is currently did-not-finish can start reading it again.
    Starting again makes the book reading and begins a fresh read, while the
    earlier did-not-finish record remains in the reader's read history. The
    resumed read can then be finished normally; that finish counts toward the
    Annual Reading Goal of the year it was finished. The earlier
    did-not-finish record is never erased by starting again or by finishing.

    Scenario: Starting again on a did-not-finish book keeps the earlier record
      Given a signed-in reader
      When I add a book with ISBN "9780000009142"
      Then I see a manual book entry form
      When I enter the title "Resume Keeps History"
      And I submit the manual entry
      Then I am on the book page for "9780000009142"
      When I add the book to my shelf
      And I set my shelf status to "did not finish"
      And I enter my stopping point "35"
      And I enter my reason "I will try again someday"
      And I save the did-not-finish outcome
      Then I see a "Start Reading Again" control
      When I start reading again the did-not-finish book
      Then I see the book on my shelf as "reading"
      And I see my read history with "2" reads
      And I see a did-not-finish read in my history

    Scenario: Finishing the resumed read keeps the record and counts the finish
      Given a signed-in reader
      When I add a book with ISBN "9780000009258"
      Then I see a manual book entry form
      When I enter the title "Resume Then Finish"
      And I enter the page count "300"
      And I submit the manual entry
      Then I am on the book page for "9780000009258"
      When I add the book to my shelf
      And I set my shelf status to "did not finish"
      And I enter my stopping point "35"
      And I enter my reason "I will try again someday"
      And I save the did-not-finish outcome
      And I remember my goal progress
      When I start reading again the did-not-finish book
      And I set my shelf status to "finished"
      Then my goal progress has increased by one book
      And I see my read history with "2" reads
      And I see a finished read in my history
      And I see a did-not-finish read in my history

    Scenario: A reader with a book that is not did-not-finish does not see the control
      Given a signed-in reader
      When I add a book with ISBN "9780000009364"
      Then I see a manual book entry form
      When I enter the title "Resume Not Offered"
      And I submit the manual entry
      Then I am on the book page for "9780000009364"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      Then I do not see a "Start Reading Again" control
