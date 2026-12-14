Feature: Shared content warnings
  As a signed-in member of MyLibrary
  I want librarians to record content warnings on catalog books
  So that I know what a book contains and can avoid what I choose to avoid

  Rule: Only librarians can add or remove content warnings on a catalog book
    Warnings are shared and canonical: they belong to the catalog book, not to
    any reader. A warning is trimmed free-form text; blank and overlong labels
    are refused. Readers are forbidden from mutating warnings.

    Scenario: A librarian adds a content warning to a catalog book
      Given I am signed in as "librarian@mylibrary.local"
      When I add a book with ISBN "9780000005601"
      Then I see a manual book entry form
      When I enter the title "Warned Book"
      And I submit the manual entry
      Then I am on the book page for "9780000005601"
      When I add the content warning "violence" to the book
      Then I see the content warning "violence" on the book page
      When I add the content warning "strong language" to the book
      Then I see the content warning "strong language" on the book page
      And I see the content warning "violence" on the book page

    Scenario: A librarian removes a content warning
      Given I am signed in as "librarian@mylibrary.local"
      When I add a book with ISBN "9780000005700"
      Then I see a manual book entry form
      When I enter the title "Unwarned Book"
      And I submit the manual entry
      Then I am on the book page for "9780000005700"
      When I add the content warning "distress" to the book
      Then I see the content warning "distress" on the book page
      When I remove the content warning "distress"
      Then I do not see the content warning "distress" on the book page

    Scenario: A blank or overlong warning label is refused
      Given I am signed in as "librarian@mylibrary.local"
      When I add a book with ISBN "9780000005809"
      Then I see a manual book entry form
      When I enter the title "Bad Warning Book"
      And I submit the manual entry
      Then I am on the book page for "9780000005809"
      When I attempt directly to add the blank warning
      Then the warning attempt is refused
      When I attempt directly to add an overlong warning
      Then the warning attempt is refused

    Scenario: A reader attempting to add a content warning directly is refused
      Given a signed-in reader
      When I add a book with ISBN "9780000005908"
      Then I see a manual book entry form
      When I enter the title "Reader Guarded Book"
      And I submit the manual entry
      Then I am on the book page for "9780000005908"
      When I attempt directly to add the content warning "spoiler" to the book
      Then the warning attempt is refused as not authorized
      When I open the catalog page
      And I search the catalog for "Reader Guarded Book"
      Then I see a catalog book titled "Reader Guarded Book"

    Scenario: A warning label that differs only in case keeps a single label
      Given I am signed in as "librarian@mylibrary.local"
      When I add a book with ISBN "9780000006004"
      Then I see a manual book entry form
      When I enter the title "Deduped Warning Book"
      And I submit the manual entry
      Then I am on the book page for "9780000006004"
      When I add the content warning "Violence" to the book
      Then I see the content warning "Violence" on the book page
      When I add the content warning "violence" to the book
      Then I see the content warning "Violence" on the book page
      And I see only one content warning on the book page

  Rule: All readers see a book's content warnings on its book page
    Every signed-in reader sees the book's current warnings as shared
    information, with no extra disclosure step.

    Scenario: A reader sees a warning a librarian added
      Given I am signed in as "librarian@mylibrary.local"
      When I add a book with ISBN "9780000006103"
      Then I see a manual book entry form
      When I enter the title "Shared Warning Book"
      And I submit the manual entry
      Then I am on the book page for "9780000006103"
      When I add the content warning "violence" to the book
      Then I see the content warning "violence" on the book page
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      And I open the book page for "9780000006103"
      Then I see the content warning "violence" on the book page

  Rule: Readers can exclude books by content warning while browsing the catalog
    Excluding a warning hides every book carrying that warning; excluding any
    one of several selected warnings hides a book carrying any of them. The
    exclusion selections live in the address so a view can be bookmarked;
    active exclusions are preserved when searching or sorting, and toggling an
    exclusion resets pagination to the first page.

    Scenario: Excluding a warning hides the books carrying it
      Given I am signed in as "librarian@mylibrary.local"
      When I add a book with ISBN "9780000006202"
      Then I see a manual book entry form
      When I enter the title "Excluded Book"
      And I submit the manual entry
      Then I am on the book page for "9780000006202"
      When I add the content warning "violence" to the book
      Then I see the content warning "violence" on the book page
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      And I open the catalog page
      When I search the catalog for "Excluded Book"
      Then I see a catalog book titled "Excluded Book"
      When I exclude the content warning "violence"
      Then I don't see a catalog book titled "Excluded Book"

    Scenario: Excluding any one of several warnings hides a book carrying any of them
      Given I am signed in as "librarian@mylibrary.local"
      When I add a book with ISBN "9780000006301"
      Then I see a manual book entry form
      When I enter the title "Multi Warning Book"
      And I submit the manual entry
      Then I am on the book page for "9780000006301"
      When I add the content warning "violence" to the book
      And I add the content warning "distress" to the book
      Then I see the content warning "violence" on the book page
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      And I open the catalog page
      When I search the catalog for "Multi Warning Book"
      Then I see a catalog book titled "Multi Warning Book"
      When I exclude the content warning "distress"
      Then I don't see a catalog book titled "Multi Warning Book"

    Scenario: A bookmarked catalog address revisits the exclusion view
      Given I am signed in as "librarian@mylibrary.local"
      When I add a book with ISBN "9780000006400"
      Then I see a manual book entry form
      When I enter the title "Bookmark Warning Book"
      And I submit the manual entry
      Then I am on the book page for "9780000006400"
      When I add the content warning "violence" to the book
      Then I see the content warning "violence" on the book page
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      And I open the catalog page
      When I search the catalog for "Bookmark Warning Book"
      And I exclude the content warning "violence"
      And I remember the exclusion catalog address
      And I open the catalog address again in a fresh visit
      Then I don't see a catalog book titled "Bookmark Warning Book"
      And the content warning exclusion "violence" is still applied

    Scenario: Toggling an exclusion resets pagination to the first page
      Given I am signed in as "librarian@mylibrary.local"
      When I add a book with ISBN "9780000006509"
      Then I see a manual book entry form
      When I enter the title "Paging Warning Book"
      And I submit the manual entry
      Then I am on the book page for "9780000006509"
      When I add the content warning "violence" to the book
      Then I see the content warning "violence" on the book page
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      And I open the catalog page
      When I move to the next catalog page
      And I exclude the content warning "violence"
      Then I see that the catalog is showing page "1"
