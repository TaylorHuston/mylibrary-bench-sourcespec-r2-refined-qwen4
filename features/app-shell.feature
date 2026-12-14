Feature: Authenticated app shell
  As a signed-in member of MyLibrary
  I want every page to show who I am and where I can go
  So that I always know my identity, my role, and my options

  Rule: Every signed-in page identifies the signed-in user and offers navigation

    Scenario: A reader sees their identity, role, and navigation
      Given I am signed in as "reader1@mylibrary.local"
      Then I see the signed-in identity "reader1@mylibrary.local"
      And I see the signed-in role "reader"
      And I see a link to the catalog page
      And I see a link to my library page
      And I see a sign-out control

    Scenario: A librarian additionally sees the moderation link
      Given I am signed in as "librarian@mylibrary.local"
      Then I see the signed-in identity "librarian@mylibrary.local"
      And I see the signed-in role "librarian"
      And I see a link to the moderation page
      And I see a sign-out control
