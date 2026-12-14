Feature: Sign-in
  As a member of the MyLibrary community
  I want to sign in with my local account
  So that the catalog and my personal library stay private

  Rule: Only the seeded local accounts may sign in

    Scenario: A seeded reader signs in and lands on the catalog
      Given a seeded reader account with email "reader1@mylibrary.local"
      When I sign in with email "reader1@mylibrary.local" and password "password123"
      Then I am signed in
      And I am on the catalog page

    Scenario: A wrong password is refused with a clear error
      Given a seeded reader account with email "reader1@mylibrary.local"
      When I attempt to sign in with email "reader1@mylibrary.local" and password "not-the-password"
      Then I am still signed out
      And I see the sign-in error "Invalid email or password."

    Scenario: An unknown account is refused with the same clear error
      When I attempt to sign in with email "ghost@mylibrary.local" and password "password123"
      Then I am still signed out
      And I see the sign-in error "Invalid email or password."

    Scenario Outline: Blank sign-in fields are refused
      Given a seeded reader account with email "reader1@mylibrary.local"
      When I attempt to sign in with email "<email>" and password "<password>"
      Then I am still signed out
      And I see a blank-field validation error

      Examples:
        | email                      | password    |
        |                            | password123 |
        | reader1@mylibrary.local    |             |

    Scenario: An accidental duplicate sign-in attempt is handled gracefully
      Given a seeded reader account with email "reader1@mylibrary.local"
      When I start signing in and trigger the sign-in control again while it is still working
      Then I am signed in
      And I am on the catalog page
      And no sign-in error is shown

  Rule: A signed-in session persists across refreshes

    Scenario: A signed-in reader stays signed in after a refresh
      Given a signed-in reader
      When I refresh the current page
      Then I remain signed in as "reader1@mylibrary.local"

  Rule: Sign-out ends the session

    Scenario: Signing out returns to the sign-in page
      Given a signed-in reader
      When I sign out
      Then I am on the sign-in page
      And I am no longer signed in

    Scenario: A protected page is unreachable after signing out
      Given a signed-in reader
      When I sign out
      And I open the catalog page
      Then I am directed to the sign-in page
