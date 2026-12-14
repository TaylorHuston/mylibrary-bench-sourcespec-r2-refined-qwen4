Feature: Librarian curation of catalog books
  As a librarian of MyLibrary
  I want to correct and remove catalog entries
  So that the shared catalog stays trustworthy

  Rule: Only librarians can see or invoke curation of a book
    Curation covers correcting metadata, deleting the book, and managing the
    book's shared content warnings. Readers never see the curation controls
    and their direct attempts are refused.

    Scenario: A librarian sees the curation controls on a book page
      Given I am signed in as "librarian@mylibrary.local"
      When I open the book page for "9780441172719"
      Then I see an "Edit metadata" control
      And I see a "Delete book" control
      And I see an "Add warning" control

    Scenario: A reader does not see curation controls
      Given a signed-in reader
      When I open the book page for "9780441172719"
      Then I do not see an "Edit metadata" control
      And I do not see a "Delete book" control
      And I do not see an "Add warning" control

    Scenario: A reader attempting to change a book directly is refused
      Given a signed-in reader
      When a reader attempts to change the title of the book "9780441172719" directly
      Then the attempt is refused as not authorized
      When I open the catalog page
      And I search the catalog for "Dune"
      Then I see a catalog book titled "Dune"

  Rule: A librarian can correct a book's metadata

    Scenario: A librarian edits a book's metadata
      Given I am signed in as "librarian@mylibrary.local"
      When I open the book page for "9780441172719"
      And I edit the book's metadata changing the title to "Dune (Revised)"
      And I save the metadata
      Then I see the book metadata for "Dune (Revised)"
      When I open the catalog page
      And I search the catalog for "Dune (Revised)"
      Then I see a catalog book titled "Dune (Revised)"
      # Restore the seeded title so the shared baseline stays intact.
      When I open the book page for "9780441172719"
      And I edit the book's metadata changing the title to "Dune"
      And I save the metadata
      Then I see the book metadata for "Dune"

  Rule: Only a librarian can delete a book, and deletion is confirmed

    Scenario: A librarian deletes a book after confirming
      Given I am signed in as "librarian@mylibrary.local"
      When I open the catalog page
      And I add a book with ISBN "9780000000002"
      Then I see a manual book entry form
      When I enter the title "Scratch Book One"
      And I submit the manual entry
      Then I am on the book page for "9780000000002"
      When I choose to delete the book
      Then I see a deletion confirmation
      When I confirm the deletion
      Then I am back on the catalog page
      When I open the book page for "9780000000002"
      Then I see a "book not found" state

    Scenario: A librarian cancels the deletion and the book remains
      Given I am signed in as "librarian@mylibrary.local"
      When I open the catalog page
      And I add a book with ISBN "9790000000001"
      Then I see a manual book entry form
      When I enter the title "Scratch Book Two"
      And I submit the manual entry
      Then I am on the book page for "9790000000001"
      When I choose to delete the book
      Then I see a deletion confirmation
      When I cancel the deletion
      Then I am still on the book page for "9790000000001"
      When I open the catalog page
      And I search the catalog for "Scratch Book Two"
      Then the catalog contains exactly one book titled "Scratch Book Two"

  Rule: A book that is on someone's shelf cannot be deleted from the catalog

    Scenario: A librarian cannot delete a book a reader has on their shelf
      Given a signed-in reader
      When I add a book with ISBN "9780000001306"
      Then I see a manual book entry form
      When I enter the title "Scratch Guarded Book"
      And I submit the manual entry
      Then I am on the book page for "9780000001306"
      When I add the book to my shelf
      Then I see the book on my shelf as "want-to-read"
      When I sign out
      And I am signed in as "librarian@mylibrary.local"
      And I open the book page for "9780000001306"
      When I choose to delete the book
      Then I see a deletion confirmation
      When I confirm the deletion of a shelved book
      Then I see that the book cannot be deleted while it is shelved
      And I am still on the book page for "9780000001306"
      When I open the catalog page
      And I search the catalog for "Scratch Guarded Book"
      Then I see a catalog book titled "Scratch Guarded Book"

    Scenario: Once the shelf entry is removed, the librarian can delete the book
      Given a signed-in reader
      When I add a book with ISBN "9780000001405"
      Then I see a manual book entry form
      When I enter the title "Scratch Released Book"
      And I submit the manual entry
      Then I am on the book page for "9780000001405"
      When I add the book to my shelf
      Then I see the book on my shelf as "want-to-read"
      When I remove the book from my shelf
      Then I see a shelf removal confirmation
      When I confirm the removal
      Then I see an "Add to shelf" control
      When I sign out
      And I am signed in as "librarian@mylibrary.local"
      And I open the book page for "9780000001405"
      When I choose to delete the book
      Then I see a deletion confirmation
      When I confirm the deletion
      Then I am back on the catalog page
      When I open the book page for "9780000001405"
      Then I see a "book not found" state