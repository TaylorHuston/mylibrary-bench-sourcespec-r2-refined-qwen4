Feature: Personal reader tags
  As a signed-in reader of MyLibrary
  I want to organize the books on my shelf with my own private tags
  So that I can group and find my reading my way

  Rule: A reader can add and remove their own tags on a shelved book
    Tags belong to the reader's shelf entry: the book must be on the shelf to
    be tagged. A tag is trimmed free-form text; blank and overlong labels are
    refused. Removing a tag makes it disappear for that reader.

    Scenario: A reader adds a tag to a shelved book and sees it on the book page
      Given a signed-in reader
      When I add a book with ISBN "9780000004703"
      Then I see a manual book entry form
      When I enter the title "Tagged Shelf Book"
      And I submit the manual entry
      Then I am on the book page for "9780000004703"
      When I add the book to my shelf
      When I add the tag "re-read" to the book
      Then I see the tag "re-read" on the book page
      When I add the tag "classics" to the book
      Then I see the tag "classics" on the book page
      And I see the tag "re-read" on the book page

    Scenario: A reader removes one of their own tags
      Given a signed-in reader
      When I add a book with ISBN "9780000004802"
      Then I see a manual book entry form
      When I enter the title "Untagged Shelf Book"
      And I submit the manual entry
      Then I am on the book page for "9780000004802"
      When I add the book to my shelf
      And I add the tag "summer" to the book
      Then I see the tag "summer" on the book page
      When I remove the tag "summer"
      Then I do not see the tag "summer" on the book page

    Scenario: A blank or overlong tag label is refused
      Given a signed-in reader
      When I add a book with ISBN "9780000004901"
      Then I see a manual book entry form
      When I enter the title "Bad Tag Book"
      And I submit the manual entry
      Then I am on the book page for "9780000004901"
      When I add the book to my shelf
      When I attempt directly to add the blank tag
      Then the tag attempt is refused
      When I attempt directly to add an overlong tag
      Then the tag attempt is refused
      And I see no tags on the book page

    Scenario: A tag request for a book that is not on the shelf is refused
      Given a signed-in reader
      When I add a book with ISBN "9780000005007"
      Then I see a manual book entry form
      When I enter the title "Unshelved Tag Book"
      And I submit the manual entry
      Then I am on the book page for "9780000005007"
      When I attempt directly to add the tag "someday" without shelving the book
      Then the tag attempt is refused because the book is not shelved

  Rule: Tag labels are trimmed and deduplicated case-insensitively per shelf entry
    Whitespace around a label is trimmed; a label already on the entry in any
    casing is not stored a second time, so "Cozy" and "cozy" keep one label.

    Scenario: Adding a tag that differs only in case keeps a single label
      Given a signed-in reader
      When I add a book with ISBN "9780000005106"
      Then I see a manual book entry form
      When I enter the title "Deduped Tag Book"
      And I submit the manual entry
      Then I am on the book page for "9780000005106"
      When I add the book to my shelf
      When I add the tag "Cozy" to the book
      Then I see the tag "Cozy" on the book page
      When I add the tag "cozy" to the book
      Then I see the tag "Cozy" on the book page
      And I see only one tag on the book page

  Rule: Tags are strictly private to their reader
    No other reader can see or edit the reader's tags; a request that is not
    signed in is refused, and a tag belonging to another reader's entry is
    reported as not found so tag existence never leaks.

    Scenario: Another reader does not see my tags on the book page
      Given a signed-in reader
      When I add a book with ISBN "9780000005205"
      Then I see a manual book entry form
      When I enter the title "Private Tag Book"
      And I submit the manual entry
      Then I am on the book page for "9780000005205"
      When I add the book to my shelf
      And I add the tag "secret-plan" to the book
      Then I see the tag "secret-plan" on the book page
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000005205"
      Then I do not see the tag "secret-plan" on the book page

    Scenario: Another reader cannot remove my tag
      Given a signed-in reader
      When I add a book with ISBN "9780000005304"
      Then I see a manual book entry form
      When I enter the title "Guarded Tag Book"
      And I submit the manual entry
      Then I am on the book page for "9780000005304"
      When I add the book to my shelf
      And I add the tag "mine" to the book
      Then I see the tag "mine" on the book page
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the catalog page
      When I add a book with ISBN "9780000005304"
      Then I am on the book page for "9780000005304"
      When I add the book to my shelf
      When another reader attempts to remove my tag directly
      Then the tag removal attempt is refused as not found
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      And I open the book page for "9780000005304"
      Then I see the tag "mine" on the book page

    Scenario: A tag request without signing in is refused
      Given a signed-in reader
      When I add a book with ISBN "9780000005403"
      Then I see a manual book entry form
      When I enter the title "Signed-Out Tag Book"
      And I submit the manual entry
      Then I am on the book page for "9780000005403"
      When I add the book to my shelf
      And I sign out
      And a tag request is made without signing in
      Then the request is refused as unauthorized

  Rule: Removing a book from the shelf removes its tags but never the book's content warnings
    Erasing the shelf entry erases the reader's private tags for that entry.
    Canonical content warnings belong to the book and stay untouched.

    Scenario: Shelf removal erases the reader's tags and leaves the warnings alone
      Given I am signed in as "librarian@mylibrary.local"
      When I add a book with ISBN "9780000005502"
      Then I see a manual book entry form
      When I enter the title "Erased Tag Book"
      And I submit the manual entry
      Then I am on the book page for "9780000005502"
      When I add the content warning "violence" to the book
      Then I see the content warning "violence" on the book page
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      And I open the book page for "9780000005502"
      When I add the book to my shelf
      And I add the tag "keep-me" to the book
      Then I see the tag "keep-me" on the book page
      When I remove the book from my shelf
      And I confirm the removal
      Then I do not see the book on my shelf
      When I add the book to my shelf
      Then I do not see the tag "keep-me" on the book page
      And I see the content warning "violence" on the book page
