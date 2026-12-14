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