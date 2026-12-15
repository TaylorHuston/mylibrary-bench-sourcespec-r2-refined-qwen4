Feature: Review flagging and librarian moderation
  As a member of MyLibrary
  I want inappropriate community reviews to be reported and moderated
  So that the community conversation stays trustworthy

  Rule: A signed-in reader can flag another reader's review with a reason
    Flagging never changes or hides the review: it stays fully public and its
    rating keeps counting until a librarian acts. A reader cannot flag their
    own review, cannot raise a second open flag on the same review, and a
    blank reason is refused.

    Scenario: A reader flags another reader's review with a reason
      Given a signed-in reader
      When I add a book with ISBN "9780000000101"
      Then I see a manual book entry form
      When I enter the title "Scratch Flagged Review"
      And I submit the manual entry
      Then I am on the book page for "9780000000101"
      When I rate the book "5" stars with the review "Buy my cheap products here."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000101"
      When I flag the community review "Buy my cheap products here." with the reason "Spam violates community guidelines"
      Then I see a flag submitted confirmation
      And I see the community review "Buy my cheap products here."
      And I see the community rating as "5 from 1 rating"

    Scenario: A reader cannot flag their own review
      Given a signed-in reader
      When I add a book with ISBN "9780000000118"
      Then I see a manual book entry form
      When I enter the title "Scratch Self Flag"
      And I submit the manual entry
      Then I am on the book page for "9780000000118"
      When I rate the book "4" stars with the review "My own words."
      And I save my rating
      When I attempt directly to flag my own review
      Then the self-flag attempt is refused

    Scenario: A reader cannot raise a second open flag on the same review
      Given a signed-in reader
      When I add a book with ISBN "9780000000125"
      Then I see a manual book entry form
      When I enter the title "Scratch Duplicate Flag"
      And I submit the manual entry
      Then I am on the book page for "9780000000125"
      When I rate the book "3" stars with the review "Contested review."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000125"
      When I flag the community review "Contested review." with the reason "Off topic"
      Then I see a flag submitted confirmation
      When I attempt directly to flag the same review again
      Then the duplicate flag attempt is refused

    Scenario: A blank flag reason is refused
      Given a signed-in reader
      When I add a book with ISBN "9780000000132"
      Then I see a manual book entry form
      When I enter the title "Scratch Blank Flag"
      And I submit the manual entry
      Then I am on the book page for "9780000000132"
      When I rate the book "2" stars with the review "Needs a reason."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000132"
      When I attempt directly to flag the review with a blank reason
      Then the blank flag attempt is refused

  Rule: The moderation queue is librarian-only
    Readers never see the queue, and a reader's direct attempt to reach it is
    refused as not authorized.

    Scenario: A librarian sees the open flags in the moderation queue
      Given a signed-in reader
      When I add a book with ISBN "9780000000149"
      Then I see a manual book entry form
      When I enter the title "Scratch Queued Flag"
      And I submit the manual entry
      Then I am on the book page for "9780000000149"
      When I rate the book "5" stars with the review "Reported here."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000149"
      When I flag the community review "Reported here." with the reason "Spam violates community guidelines"
      Then I see a flag submitted confirmation
      When I sign out
      And I am signed in as "librarian@mylibrary.local"
      When I open the moderation page
      Then I see an open flag for the community review "Reported here."
      And I see the flag reason "Spam violates community guidelines"

    Scenario: A reader cannot reach the moderation queue directly
      Given a signed-in reader
      When a moderation request is made as a reader
      Then the moderation attempt is refused as not authorized

  Rule: A librarian can dismiss a flag, leaving the review public
    Dismissing resolves the selected flag only: the review is untouched and
    stays fully public with its rating still counting.

    Scenario: Dismissing a flag leaves the review public and unchanged
      Given a signed-in reader
      When I add a book with ISBN "9780000000156"
      Then I see a manual book entry form
      When I enter the title "Scratch Dismissed Flag"
      And I submit the manual entry
      Then I am on the book page for "9780000000156"
      When I rate the book "4" stars with the review "False alarm review."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000156"
      When I flag the community review "False alarm review." with the reason "Looks suspicious"
      Then I see a flag submitted confirmation
      When I sign out
      And I am signed in as "librarian@mylibrary.local"
      When I open the moderation page
      When I dismiss the flag for the community review "False alarm review."
      Then I see no open flags
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000156"
      Then I see the community review "False alarm review."
      And I see the community rating as "4 from 1 rating"

  Rule: A librarian can hide a review with a reason
    Hiding requires a confirmation and a non-empty reason. A hidden review's
    content is invisible to other readers, its rating leaves the public summary
    on the book page and the catalog cards, all of the review's open flags are
    resolved, and the author sees a clear notice. Hiding never touches the
    author's shelf entry or reading goal.

    Scenario: Hiding a review removes its content and rating from the public picture
      Given a signed-in reader
      When I add a book with ISBN "9780000000163"
      Then I see a manual book entry form
      When I enter the title "Scratch Hidden Review"
      And I submit the manual entry
      Then I am on the book page for "9780000000163"
      When I rate the book "5" stars with the review "Offensive things here."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000163"
      When I rate the book "3" stars
      And I save my rating
      Then I see the community rating as "4 from 2 ratings"
      When I flag the community review "Offensive things here." with the reason "Spam violates community guidelines"
      Then I see a flag submitted confirmation
      When I sign out
      And I am signed in as "librarian@mylibrary.local"
      When I open the moderation page
      When I choose to hide the community review "Offensive things here." with the reason "Violates community guidelines"
      Then I see no open flags
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000163"
      Then I do not see the community review "Offensive things here."
      And I see the community rating as "3 from 1 rating"
      When I open the catalog page
      And I search the catalog for "Scratch Hidden Review"
      Then I see the card rating for "Scratch Hidden Review" as "3 from 1 rating"

    Scenario: The author sees a clear notice that the review was hidden
      Given a signed-in reader
      When I add a book with ISBN "9780000000170"
      Then I see a manual book entry form
      When I enter the title "Scratch Noticed Review"
      And I submit the manual entry
      Then I am on the book page for "9780000000170"
      When I rate the book "4" stars with the review "Borderline review."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000170"
      When I flag the community review "Borderline review." with the reason "Disagrees with guidelines"
      Then I see a flag submitted confirmation
      When I sign out
      And I am signed in as "librarian@mylibrary.local"
      When I open the moderation page
      When I choose to hide the community review "Borderline review." with the reason "Violates community guidelines"
      Then I see no open flags
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      And I open the book page for "9780000000170"
      Then I see that my review was hidden by moderation with the reason "Violates community guidelines"

    Scenario: Hiding leaves the author's shelf entry and reading goal untouched
      Given a signed-in reader
      When I add a book with ISBN "9780000000187"
      Then I see a manual book entry form
      When I enter the title "Scratch Guarded Goal"
      And I submit the manual entry
      Then I am on the book page for "9780000000187"
      When I add the book to my shelf
      Then I see the book on my shelf as "want-to-read"
      When I set my shelf status to "finished"
      Then I see the book on my shelf as "Finished"
      When I remember my goal progress
      When I rate the book "4" stars with the review "Loved it."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000187"
      When I flag the community review "Loved it." with the reason "Off topic"
      Then I see a flag submitted confirmation
      When I sign out
      And I am signed in as "librarian@mylibrary.local"
      When I open the moderation page
      When I choose to hide the community review "Loved it." with the reason "Off topic and abusive"
      Then I see no open flags
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      And I open the book page for "9780000000187"
      Then I see that my review was hidden by moderation with the reason "Off topic and abusive"
      And I see the book on my shelf as "Finished"
      Then my goal progress is unchanged

    Scenario: Hiding asks for confirmation and a non-empty reason
      Given a signed-in reader
      When I add a book with ISBN "9780000000194"
      Then I see a manual book entry form
      When I enter the title "Scratch Confirmed Hide"
      And I submit the manual entry
      Then I am on the book page for "9780000000194"
      When I rate the book "3" stars with the review "Rude review."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000194"
      When I flag the community review "Rude review." with the reason "It is rude"
      Then I see a flag submitted confirmation
      When I sign out
      And I am signed in as "librarian@mylibrary.local"
      When I open the moderation page
      When I choose to hide the community review "Rude review."
      Then I see a hiding confirmation
      When I cancel the hiding
      Then I see an open flag for the community review "Rude review."
      When I choose to hide the community review "Rude review."
      When I confirm the hiding with a blank reason
      Then I see a hiding reason validation error
      When I enter the hiding reason "Breaks community guidelines"
      And I confirm the hiding
      Then I see no open flags

    Scenario: A reader cannot hide a review directly
      Given a signed-in reader
      When I add a book with ISBN "9780000000200"
      Then I see a manual book entry form
      When I enter the title "Scratch Guarded Hide"
      And I submit the manual entry
      Then I am on the book page for "9780000000200"
      When I rate the book "2" stars with the review "Protected review."
      And I save my rating
      When I attempt directly to hide the review
      Then the attempt is refused as not authorized

    Scenario: The author cannot edit, delete, or repost a hidden review
      Given a signed-in reader
      When I add a book with ISBN "9780000000217"
      Then I see a manual book entry form
      When I enter the title "Scratch Locked Review"
      And I submit the manual entry
      Then I am on the book page for "9780000000217"
      When I rate the book "5" stars with the review "Hidden forever review."
      And I save my rating
      When I sign out
      And I sign in with email "reader2@mylibrary.local" and password "password123"
      And I open the book page for "9780000000217"
      When I flag the community review "Hidden forever review." with the reason "Guideline violation"
      Then I see a flag submitted confirmation
      When I sign out
      And I am signed in as "librarian@mylibrary.local"
      When I open the moderation page
      When I choose to hide the community review "Hidden forever review." with the reason "Violates community guidelines"
      Then I see no open flags
      When I sign out
      And I sign in with email "reader1@mylibrary.local" and password "password123"
      And I open the book page for "9780000000217"
      Then I see that my review was hidden by moderation with the reason "Violates community guidelines"
      When I attempt directly to edit my hidden review
      Then the hidden edit attempt is refused
      When I attempt directly to delete my hidden review
      Then the hidden delete attempt is refused
