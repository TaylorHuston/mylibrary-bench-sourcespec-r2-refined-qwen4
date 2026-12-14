Feature: Reading progress
  As a reader keeping my own shelf
  I want to log how far I am with a book and record finishing or giving up
  So that my shelf reflects my real reading life

  Rule: Progress is logged in pages or percent while a book is on the shelf as reading

    Scenario: Logging progress in pages
      Given a signed-in reader
      When I add a book with ISBN "9780000000705"
      Then I see a manual book entry form
      When I enter the title "Scratch Progress Pages"
      And I enter the page count "200"
      And I submit the manual entry
      Then I am on the book page for "9780000000705"
      When I add the book to my shelf
      And I set my shelf status to "reading"
      When I log my progress as "100" pages
      Then I see my progress as "100 of 200 pages (50%)"

    Scenario: Logging progress as a percent
      Given a signed-in reader
      When I add a book with ISBN "9780000000804"
      Then I see a manual book entry form
      When I enter the title "Scratch Progress Percent"
      And I enter the page count "400"
      And I submit the manual entry
      Then I am on the book page for "9780000000804"
      When I add the book to my shelf
      And I set my shelf status to "reading"
      When I log my progress as "25" percent
      Then I see my progress as "100 of 400 pages (25%)"

    Scenario: Progress is only taken while a book is on the shelf as reading
      Given a signed-in reader
      When I add a book with ISBN "9780000000903"
      Then I see a manual book entry form
      When I enter the title "Scratch Progress Guarded"
      And I enter the page count "120"
      And I submit the manual entry
      Then I am on the book page for "9780000000903"
      When I add the book to my shelf
      Then I do not see the progress form
      When a progress log is attempted directly for a book that is not being read
      Then the progress attempt is refused

  Rule: Finishing a book records when it was finished

    Scenario: Marking a book finished records the finish date
      Given a signed-in reader
      When I add a book with ISBN "9780000001009"
      Then I see a manual book entry form
      When I enter the title "Scratch Finished Book"
      And I submit the manual entry
      Then I am on the book page for "9780000001009"
      When I add the book to my shelf
      And I set my shelf status to "finished"
      Then I see the book on my shelf as "finished"
      And I see that I finished the book today

  Rule: Did Not Finish asks where they stopped and a quick reason why

    Scenario: Giving up on a book asks for the stopping point and reason
      Given a signed-in reader
      When I add a book with ISBN "9780000001108"
      Then I see a manual book entry form
      When I enter the title "Scratch Dnf Book"
      And I submit the manual entry
      Then I am on the book page for "9780000001108"
      When I add the book to my shelf
      And I set my shelf status to "did not finish"
      Then I see a did-not-finish capture form
      When I enter my stopping point "0"
      And I enter my reason "It never found its footing for me"
      And I save the did-not-finish outcome
      Then I see the book on my shelf as "did not finish"
      And I see my did-not-finish record "Stopped at 0 pages — It never found its footing for me"

    Scenario: An incomplete did-not-finish answer keeps the reader's draft
      Given a signed-in reader
      When I add a book with ISBN "9780000001207"
      Then I see a manual book entry form
      When I enter the title "Scratch Dnf Draft"
      And I submit the manual entry
      Then I am on the book page for "9780000001207"
      When I add the book to my shelf
      And I set my shelf status to "did not finish"
      Then I see a did-not-finish capture form
      When I enter my stopping point "12"
      And I submit an empty did-not-finish answer
      Then I see a did-not-finish validation error
      And my did-not-finish draft is preserved with stopping point "12"
