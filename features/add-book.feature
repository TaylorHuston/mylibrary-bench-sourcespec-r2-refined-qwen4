Feature: Adding a book by ISBN
  As a signed-in member of MyLibrary
  I want to add a book by entering its ISBN
  So that I can contribute a book I own to the shared catalog

  Rule: The shared catalog is consulted before any external lookup

    Scenario: Adding an ISBN already in the catalog succeeds even while the external lookup service is unavailable
      Given a signed-in reader
      And the external lookup service is unavailable
      When I open the catalog page
      And I add a book with ISBN "9780441172719"
      Then I am on the book page for "9780441172719"
      And the external lookup service was not queried

  Rule: A new book is added from the external lookup service

    Scenario: A new book is added from the external lookup service
      Given a signed-in reader
      When I open the catalog page
      And I add a book with ISBN "9780306406157"
      Then I am on the book page for "9780306406157"
      And I see the book metadata for "The Manual Book"

    Scenario: Adding the same ISBN twice does not duplicate the book
      Given a signed-in reader
      When I open the catalog page
      And I add a book with ISBN "9780306406157"
      Then I am on the book page for "9780306406157"
      When I open the catalog page
      And I add a book with ISBN "978-0-306-40615-7"
      Then I am on the book page for "9780306406157"
      And the catalog contains exactly one book titled "The Manual Book"

  Rule: Lookup failures fall back smoothly to manual entry

    Scenario: An ISBN the external service cannot find falls back to manual entry
      Given a signed-in reader
      When I open the catalog page
      And I add a book with ISBN "9780590353403"
      Then I see a manual book entry form
      And the manual form's ISBN is prefilled with "9780590353403"

    Scenario: A manual entry completes the book
      Given a signed-in reader
      When I open the catalog page
      And I add a book with ISBN "9780441569564"
      Then I see a manual book entry form
      When I enter the title "The Unlisted Book"
      And I enter the author "Robin Reader"
      And I enter the publication year "2011"
      And I submit the manual entry
      Then I am on the book page for "9780441569564"
      And I see the book metadata for "The Unlisted Book"

    Scenario: A slow external service falls back to manual entry
      Given a signed-in reader
      And the external lookup service is slow
      When I open the catalog page
      And I add a book with ISBN "9780441478125"
      Then I see a manual book entry form

  Rule: An invalid ISBN is rejected before any lookup

    Scenario Outline: An ISBN with a broken checksum is rejected
      Given a signed-in reader
      When I open the catalog page
      And I add a book with ISBN "<isbn>"
      Then I see an invalid ISBN error
      And the external lookup service was not queried

      Examples:
        | isbn          |
        | 9780140449137 |
        | 0306406153    |

    Scenario: An ISBN that is not ten or thirteen digits is rejected
      Given a signed-in reader
      When I open the catalog page
      And I add a book with ISBN "12345"
      Then I see an invalid ISBN error
      And the external lookup service was not queried

    Scenario: A ten-digit ISBN with a check character is accepted and normalized
      Given a signed-in reader
      When I open the catalog page
      And I add a book with ISBN "0-8044-2957-X"
      Then I see a manual book entry form
      And the manual form's ISBN is prefilled with "9780804429573"