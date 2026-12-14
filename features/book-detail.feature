Feature: Book detail page
  As a signed-in member of MyLibrary
  I want a book's full metadata on its own page
  So that I can learn everything the catalog knows about it

  Rule: Every cataloged book has a detail page

    Scenario: Opening a book shows its full metadata
      Given a signed-in reader
      When I open the catalog page
      And I open the book "Dune"
      Then I am on the book page for "9780441172719"
      And I see the book metadata for "Dune"
      And I see the book's authors "Frank Herbert"
      And I see the book's page count "688"
      And I see the book's publication year "1965"
      And I see the book's ISBN "9780441172719"

  Rule: An unknown book shows a clear not-found state

    Scenario: Opening a book page for an ISBN that is not in the catalog shows not found
      Given a signed-in reader
      When I open the book page for "9780000000002"
      Then I see a "book not found" state

  Rule: A book page shows the reader's own tags and the book's shared content warnings
    When present, the book page lists the signed-in reader's private tags on
    their shelf entry and the book's shared content warnings for every reader.

    Scenario: The book page shows my tags and the book's content warnings
      Given I am signed in as "librarian@mylibrary.local"
      When I add a book with ISBN "9780000007001"
      Then I see a manual book entry form
      When I enter the title "Showcase Book"
      And I submit the manual entry
      Then I am on the book page for "9780000007001"
      When I add the content warning "violence" to the book
      Then I see the content warning "violence" on the book page
      When I add the book to my shelf
      And I add the tag "showcase" to the book
      Then I see the tag "showcase" on the book page
      And I see the content warning "violence" on the book page