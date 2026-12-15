Feature: Personal reading shelves
  As a signed-in member of MyLibrary
  I want my own shelf of books with where I am in each one
  So that the shared catalog becomes my personal reading tracker

  Rule: Any signed-in user can add a book to their own shelf and set where they are with it
    Shelf statuses are want-to-read, reading, finished, and did-not-finish (dnf). A
    book's current shelf status reflects its latest read session; earlier reads stay
    in the reader's private read history rather than becoming separate shelf rows.

    Scenario: Adding a book to my shelf and marking it reading
      Given a signed-in reader
      When I add a book with ISBN "9780000000309"
      Then I see a manual book entry form
      When I enter the title "Scratch Shelf One"
      And I submit the manual entry
      Then I am on the book page for "9780000000309"
      When I add the book to my shelf
      Then I see the book on my shelf as "want-to-read"
      When I set my shelf status to "reading"
      Then I see the book on my shelf as "reading"

    Scenario: Removing a book from my shelf requires confirmation and erases the entry
      Given a signed-in reader
      When I add a book with ISBN "9780000000408"
      Then I see a manual book entry form
      When I enter the title "Scratch Shelf Two"
      And I submit the manual entry
      Then I am on the book page for "9780000000408"
      When I add the book to my shelf
      Then I see the book on my shelf as "want-to-read"
      When I remove the book from my shelf
      Then I see a shelf removal confirmation
      When I cancel the removal
      Then I see the book on my shelf as "want-to-read"
      When I remove the book from my shelf
      And I confirm the removal
      Then I see an "Add to shelf" control
      And I do not see the book on my shelf

  Rule: Each person's shelf is strictly private to them

    Scenario: Another reader cannot see my shelf entry
      Given a signed-in reader
      When I add a book with ISBN "9780000000507"
      Then I see a manual book entry form
      When I enter the title "Scratch Shelf Private"
      And I submit the manual entry
      Then I am on the book page for "9780000000507"
      When I add the book to my shelf
      And I set my shelf status to "reading"
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000507"
      Then I see an "Add to shelf" control
      And I do not see the book on my shelf
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      And I open the book page for "9780000000507"
      Then I see the book on my shelf as "reading"

    Scenario: A shelf request without signing in is refused
      Given a signed-in reader
      When I add a book with ISBN "9780000000606"
      Then I see a manual book entry form
      When I enter the title "Scratch Shelf Guarded"
      And I submit the manual entry
      Then I am on the book page for "9780000000606"
      When I add the book to my shelf
      And I sign out
      And a shelf request is made without signing in
      Then the request is refused as unauthorized
