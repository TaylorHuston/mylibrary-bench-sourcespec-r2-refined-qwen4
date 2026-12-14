Feature: Route protection and clear error states
  As a visitor of MyLibrary
  I want protected pages and mistaken addresses to lead somewhere clear
  So that I never hit a dead or broken screen

  Rule: Protected pages require a signed-in visitor

    Scenario: A signed-out visitor opening My Library is directed to sign in
      When I open the My Library page
      Then I am directed to the sign-in page

    Scenario: A signed-in visitor opening the sign-in page is directed to the catalog
      Given I am signed in as "reader1@mylibrary.local"
      When I open the sign-in page
      Then I am on the catalog page

  Rule: Unknown pages show a clear not-found state

    Scenario: A signed-out visitor on an unknown page sees a not-found state
      When I open the unknown page "/definitely-not-a-page"
      Then I see a "page not found" state
      And I see a way to go to the sign-in page

    Scenario: A signed-in visitor on an unknown page sees a not-found state
      Given I am signed in as "reader1@mylibrary.local"
      When I open the unknown page "/definitely-not-a-page"
      Then I see a "page not found" state

  Rule: Views outside the signed-in user's role show a clear unauthorized state

    Scenario: A reader opening the moderation page sees an unauthorized state
      Given I am signed in as "reader1@mylibrary.local"
      When I open the moderation page
      Then I see a "not authorized" state

    Scenario: A librarian opening the moderation page sees the moderation page
      Given I am signed in as "librarian@mylibrary.local"
      When I open the moderation page
      Then I see the moderation page

  Rule: Protected app data is refused without a session

    Scenario: A signed-out request for protected app data is refused
      When a protected app data request is made without signing in
      Then the request is refused as unauthorized
