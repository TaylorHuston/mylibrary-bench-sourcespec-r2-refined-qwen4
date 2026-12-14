Feature: Browsing the shared catalog
  As a signed-in member of MyLibrary
  I want to browse, search, and sort the shared catalog
  So that I can find any book the community has cataloged

  Rule: The shared catalog is browsable across pages

    Scenario: A signed-in reader sees the catalog with its books
      Given a signed-in reader
      When I open the catalog page
      Then I see catalog books
      And I see that the catalog is showing page "1"
      And the catalog spans multiple pages

    Scenario: Moving to the next catalog page shows more books
      Given a signed-in reader
      When I open the catalog page
      And I move to the next catalog page
      Then I see catalog books
      And I see that the catalog is showing page "2"

  Rule: The catalog can be searched by title, author, or ISBN

    Scenario: Searching by title finds the matching books
      Given a signed-in reader
      When I open the catalog page
      And I search the catalog for "Dune"
      Then I see a catalog book titled "Dune"
      And I don't see a catalog book titled "The Odyssey"

    Scenario: Searching by author finds the matching books
      Given a signed-in reader
      When I open the catalog page
      And I search the catalog for "Herbert"
      Then I see a catalog book titled "Dune"

    Scenario: Searching by ISBN finds the matching book
      Given a signed-in reader
      When I open the catalog page
      And I search the catalog for "9780140449136"
      Then I see a catalog book titled "The Odyssey"

    Scenario: A search without matches shows an empty result
      Given a signed-in reader
      When I open the catalog page
      And I search the catalog for "zzz-no-such-book"
      Then I see that no catalog books match

  Rule: The catalog can be sorted, and title A-to-Z is the default

    Scenario: The catalog is sorted by title by default
      Given a signed-in reader
      When I open the catalog page
      Then the catalog books are ordered by title

    Scenario: The catalog can be sorted by publication year
      Given a signed-in reader
      When I open the catalog page
      And I sort the catalog by publication year
      Then the catalog books are ordered by publication year

  Rule: The browsing state is captured in a bookmarkable address

    Scenario: A bookmarked catalog address revisits the same view
      Given a signed-in reader
      When I open the catalog page
      And I search the catalog for "Dune"
      And I remember the catalog address
      And I open the catalog address again in a fresh visit
      Then I see a catalog book titled "Dune"
      And the catalog search field contains "Dune"