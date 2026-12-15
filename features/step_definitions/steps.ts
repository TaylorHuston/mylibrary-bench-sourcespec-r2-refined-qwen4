import { After, Given, Then, When } from "@cucumber/cucumber";
import { expect } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import type { MyLibraryWorld } from "../support/world.js";

const READER_EMAIL = "reader1@mylibrary.local";
const READER_PASSWORD = "password123";

const stepsRootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

// Seed a historical read record the running app cannot backdate through its
// own API (a read finished in an earlier year). Test-fixture access only —
// every behavioral step still drives the real app boundary.
const fixturePrisma = new PrismaClient({
  datasourceUrl: `file:${path.join(stepsRootDir, ".data", "bdd.sqlite")}`,
});

// The moderation queue is global across the shared disposable database, so
// clear flag state between scenarios: each scenario's queue assertions stay
// independent of earlier scenarios (Book-level state is already unique per
// scenario via its scratch ISBN).
After(async function () {
  await fixturePrisma.reviewFlag.deleteMany();
});

async function signIn(world: MyLibraryWorld, email: string, password: string) {
  world.signedInEmail = email;
  await world.page.goto(`${world.appUrl}/login`);
  await world.page.getByLabel("Email").fill(email);
  await world.page.getByLabel("Password").fill(password);
  await world.page.getByRole("button", { name: "Sign in" }).click();
}

Given("the application is running", function (this: MyLibraryWorld) {
  expect(this.appUrl).toBeTruthy();
});

When("the readiness check is requested", async function (this: MyLibraryWorld) {
  this.healthResponse = await fetch(`${this.appUrl}/health`);
});

Then("the application reports that it is healthy", async function (this: MyLibraryWorld) {
  expect(this.healthResponse?.status).toBe(200);
  const body = (await this.healthResponse?.json()) as { status?: string };
  expect(body.status).toBe("ok");
});

Given(
  "a seeded reader account with email {string}",
  function (this: MyLibraryWorld, email: string) {
    // The disposable test database is seeded by the harness before scenarios run.
    expect(email).toBe(READER_EMAIL);
    expect(this.appUrl).toBeTruthy();
  },
);

When(
  "I sign in with email {string} and password {string}",
  async function (this: MyLibraryWorld, email: string, password: string) {
    await signIn(this, email, password);
    await this.page.waitForURL(`${this.appUrl}/catalog`);
  },
);

When(
  "I attempt to sign in with email {string} and password {string}",
  async function (this: MyLibraryWorld, email: string, password: string) {
    await signIn(this, email, password);
  },
);

When(
  "I start signing in and trigger the sign-in control again while it is still working",
  async function (this: MyLibraryWorld) {
    await this.page.goto(`${this.appUrl}/login`);
    await this.page.getByLabel("Email").fill(READER_EMAIL);
    await this.page.getByLabel("Password").fill(READER_PASSWORD);
    const form = this.page.locator("form");
    const submit = this.page.getByRole("button", { name: /Sign in/ });
    // Fire the sign-in, then immediately trigger the sign-in control again
    // while the first submission is still in flight.
    await form.dispatchEvent("submit");
    // dispatchEvent ignores short timeouts, so bound the duplicate attempt manually.
    const duplicate = submit.dispatchEvent("click").catch(() => undefined);
    await Promise.race([duplicate, new Promise((resolve) => setTimeout(resolve, 1_500))]);
    await this.page.waitForURL(`${this.appUrl}/catalog`);
  },
);

Then("I am signed in", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".nav-identity")).toBeVisible();
  await expect(this.page).not.toHaveURL(/\/login$/);
});

Then("I am on the catalog page", async function (this: MyLibraryWorld) {
  await expect(this.page).toHaveURL(`${this.appUrl}/catalog`);
  await expect(this.page.getByRole("heading", { name: "Catalog" })).toBeVisible();
});

Then("I am still signed out", async function (this: MyLibraryWorld) {
  await expect(this.page).toHaveURL(`${this.appUrl}/login`);
  await expect(this.page.locator(".nav-identity")).toHaveCount(0);
});

Then(
  "I see the sign-in error {string}",
  async function (this: MyLibraryWorld, message: string) {
    await expect(this.page.getByRole("alert")).toContainText(message);
  },
);

Then(
  "I see a blank-field validation error",
  async function (this: MyLibraryWorld) {
    await expect(this.page.locator(".field-error").first()).toBeVisible();
  },
);

Then(
  "no sign-in error is shown",
  async function (this: MyLibraryWorld) {
    await expect(this.page.locator(".form-error, .field-error")).toHaveCount(0);
  },
);

Given("a signed-in reader", async function (this: MyLibraryWorld) {
  await signIn(this, READER_EMAIL, READER_PASSWORD);
  await this.page.waitForURL(`${this.appUrl}/catalog`);
});

When("I refresh the current page", async function (this: MyLibraryWorld) {
  await this.page.reload();
});

Then(
  "I remain signed in as {string}",
  async function (this: MyLibraryWorld, email: string) {
    await expect(this.page.locator(".nav-identity")).toHaveText(email);
    await expect(this.page).toHaveURL(`${this.appUrl}/catalog`);
  },
);

When("I sign out", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Sign out" }).click();
  await this.page.waitForURL(`${this.appUrl}/login`);
});

Then("I am on the sign-in page", async function (this: MyLibraryWorld) {
  await expect(this.page).toHaveURL(`${this.appUrl}/login`);
  await expect(
    this.page.getByRole("heading", { name: "Sign in to MyLibrary" }),
  ).toBeVisible();
});

Then("I am no longer signed in", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".nav-identity")).toHaveCount(0);
});

When("I open the catalog page", async function (this: MyLibraryWorld) {
  await this.page.goto(`${this.appUrl}/catalog`);
});

Then("I am directed to the sign-in page", async function (this: MyLibraryWorld) {
  await this.page.waitForURL(`${this.appUrl}/login`);
  await expect(
    this.page.getByRole("heading", { name: "Sign in to MyLibrary" }),
  ).toBeVisible();
});

Given("I am signed in as {string}", async function (this: MyLibraryWorld, email: string) {
  await signIn(this, email, READER_PASSWORD);
  await this.page.waitForURL(`${this.appUrl}/catalog`);
});

Then(
  "I see the signed-in identity {string}",
  async function (this: MyLibraryWorld, name: string) {
    await expect(this.page.locator(".nav-identity")).toHaveText(name);
  },
);

Then(
  "I see the signed-in role {string}",
  async function (this: MyLibraryWorld, role: string) {
    await expect(this.page.locator(".nav-role")).toHaveText(`(${role})`);
  },
);

Then("I see a link to the catalog page", async function (this: MyLibraryWorld) {
  await expect(this.page.getByRole("link", { name: "Catalog" })).toHaveAttribute(
    "href",
    "/catalog",
  );
});

Then("I see a link to my library page", async function (this: MyLibraryWorld) {
  await expect(this.page.getByRole("link", { name: "My Library" })).toHaveAttribute(
    "href",
    "/my-library",
  );
});

Then("I see a link to the moderation page", async function (this: MyLibraryWorld) {
  await expect(this.page.getByRole("link", { name: "Moderation" })).toHaveAttribute(
    "href",
    "/moderation",
  );
});

Then("I see a sign-out control", async function (this: MyLibraryWorld) {
  await expect(this.page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

When("I open the My Library page", async function (this: MyLibraryWorld) {
  await this.page.goto(`${this.appUrl}/my-library`);
});

When("I open the sign-in page", async function (this: MyLibraryWorld) {
  await this.page.goto(`${this.appUrl}/login`);
});

When("I open the moderation page", async function (this: MyLibraryWorld) {
  await this.page.goto(`${this.appUrl}/moderation`);
});

When(
  "I open the unknown page {string}",
  async function (this: MyLibraryWorld, unknownPath: string) {
    await this.page.goto(`${this.appUrl}${unknownPath}`);
  },
);

Then(
  "I see a {string} state",
  async function (this: MyLibraryWorld, stateName: string) {
    await expect(
      this.page.getByRole("heading", { name: new RegExp(stateName, "i") }),
    ).toBeVisible();
  },
);

Then(
  "I see a way to go to the sign-in page",
  async function (this: MyLibraryWorld) {
    await expect(this.page.getByRole("link", { name: /sign-in/i })).toBeVisible();
  },
);

Then("I see the moderation page", async function (this: MyLibraryWorld) {
  await expect(this.page.getByRole("heading", { name: "Moderation" })).toBeVisible();
  await expect(this.page).toHaveURL(`${this.appUrl}/moderation`);
});

When(
  "a protected app data request is made without signing in",
  async function (this: MyLibraryWorld) {
    this.apiResponse = await fetch(`${this.appUrl}/api/me`);
  },
);

Then("the request is refused as unauthorized", async function (this: MyLibraryWorld) {
  expect(this.apiResponse?.status).toBe(401);
});

// ---------------------------------------------------------------------------
// Story 02 — shared catalog, book detail, add by ISBN, librarian curation
// ---------------------------------------------------------------------------

Given("the external lookup service is unavailable", async function (this: MyLibraryWorld) {
  await this.isbnMock.setMode("down");
});

Given("the external lookup service is slow", async function (this: MyLibraryWorld) {
  await this.isbnMock.setMode("slow");
});

When("I add a book with ISBN {string}", async function (this: MyLibraryWorld, isbn: string) {
  await this.page.getByLabel("ISBN").fill(isbn);
  await this.page.getByRole("button", { name: "Add book" }).click();
});

Then(
  "the external lookup service was not queried",
  async function (this: MyLibraryWorld) {
    expect(await this.isbnMock.queryCount()).toBe(0);
  },
);

Then("I see catalog books", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".book-card")).not.toHaveCount(0);
});

Then(
  "I see that the catalog is showing page {string}",
  async function (this: MyLibraryWorld, page: string) {
    await expect(this.page.locator(".catalog-status")).toContainText(`Page ${page} of`);
  },
);

Then("the catalog spans multiple pages", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".catalog-status")).toHaveText(/Page 1 of [2-9]/);
});

When("I move to the next catalog page", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Next page" }).click();
  await this.page.waitForURL(/page=2/);
});

When("I search the catalog for {string}", async function (this: MyLibraryWorld, text: string) {
  await this.page.getByLabel("Search").fill(text);
  await this.page.getByRole("button", { name: "Search" }).click();
  await this.page.waitForURL((url) => url.searchParams.get("search") === text);
});

Then(
  "I see a catalog book titled {string}",
  async function (this: MyLibraryWorld, title: string) {
    await expect(
      this.page.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
  },
);

Then(
  "I don't see a catalog book titled {string}",
  async function (this: MyLibraryWorld, title: string) {
    await expect(
      this.page.getByRole("link", { name: title, exact: true }),
    ).toHaveCount(0);
  },
);

Then("I see that no catalog books match", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".catalog-empty")).toBeVisible();
});

Then("the catalog books are ordered by title", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".book-title").first()).toBeVisible();
  const titles = await this.page.locator(".book-title").allTextContents();
  expect(titles.length).toBeGreaterThan(0);
  const sorted = [...titles].sort();
  expect(titles).toEqual(sorted);
});

Then(
  "the catalog books are ordered by publication year",
  async function (this: MyLibraryWorld) {
    await expect(this.page.locator(".book-year").first()).toBeVisible();
    const years = (await this.page.locator(".book-year").allTextContents()).map(Number);
    expect(years.length).toBeGreaterThan(0);
    for (let i = 1; i < years.length; i += 1) {
      expect(years[i]).toBeGreaterThanOrEqual(years[i - 1]);
    }
  },
);

When("I sort the catalog by publication year", async function (this: MyLibraryWorld) {
  await this.page.getByLabel("Sort by").selectOption("Publication year");
  await this.page.waitForURL(/sort=year/);
});

When("I remember the catalog address", async function (this: MyLibraryWorld) {
  this.catalogUrl = this.page.url();
  expect(this.catalogUrl).toContain("search=");
});

When(
  "I open the catalog address again in a fresh visit",
  async function (this: MyLibraryWorld) {
    this.page = await this.context.newPage();
    await this.page.goto(this.catalogUrl);
  },
);

Then(
  "the catalog search field contains {string}",
  async function (this: MyLibraryWorld, text: string) {
    await expect(this.page.getByLabel("Search")).toHaveValue(text);
  },
);

When("I open the book {string}", async function (this: MyLibraryWorld, title: string) {
  await this.page.getByRole("link", { name: title, exact: true }).click();
});

When("I open the book page for {string}", async function (this: MyLibraryWorld, isbn13: string) {
  await this.page.goto(`${this.appUrl}/books/${isbn13}`);
});

Then(
  "I am on the book page for {string}",
  async function (this: MyLibraryWorld, isbn13: string) {
    await this.page.waitForURL(`${this.appUrl}/books/${isbn13}`);
  },
);

Then(
  "I see the book metadata for {string}",
  async function (this: MyLibraryWorld, title: string) {
    await expect(
      this.page.getByRole("heading", { name: title, exact: true, level: 1 }),
    ).toBeVisible();
    await expect(this.page.locator(".book-detail .book-metadata")).toBeVisible();
  },
);

Then(
  "I see the book's authors {string}",
  async function (this: MyLibraryWorld, authors: string) {
    await expect(this.page.locator(".book-detail .book-authors")).toHaveText(authors);
  },
);

Then(
  "I see the book's page count {string}",
  async function (this: MyLibraryWorld, pageCount: string) {
    await expect(this.page.locator(".book-detail .book-pages")).toHaveText(pageCount);
  },
);

Then(
  "I see the book's publication year {string}",
  async function (this: MyLibraryWorld, year: string) {
    await expect(this.page.locator(".book-detail .book-year")).toHaveText(year);
  },
);

Then(
  "I see the book's ISBN {string}",
  async function (this: MyLibraryWorld, isbn13: string) {
    await expect(this.page.locator(".book-detail .book-isbn")).toHaveText(isbn13);
  },
);

When("I enter the title {string}", async function (this: MyLibraryWorld, title: string) {
  await this.page.locator(".manual-entry").getByLabel("Title").fill(title);
});

When("I enter the author {string}", async function (this: MyLibraryWorld, author: string) {
  await this.page.locator(".manual-entry").getByLabel("Authors").fill(author);
});

When("I enter the publication year {string}", async function (this: MyLibraryWorld, year: string) {
  await this.page.locator(".manual-entry").getByLabel("Published year").fill(year);
});

When("I submit the manual entry", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Add book" }).click();
});

Then("I see a manual book entry form", async function (this: MyLibraryWorld) {
  await expect(
    this.page.getByRole("heading", { name: "Enter the book details manually" }),
  ).toBeVisible();
});

Then(
  "the manual form's ISBN is prefilled with {string}",
  async function (this: MyLibraryWorld, isbn13: string) {
    await expect(this.page.getByLabel("ISBN")).toHaveValue(isbn13);
  },
);

Then("I see an invalid ISBN error", async function (this: MyLibraryWorld) {
  await expect(this.page.getByRole("alert")).toContainText("not a valid ISBN");
});

Then(
  "the catalog contains exactly one book titled {string}",
  async function (this: MyLibraryWorld, title: string) {
    await this.page.goto(
      `${this.appUrl}/catalog?search=${encodeURIComponent(title)}`,
    );
    await expect(this.page.locator(".book-card")).toHaveCount(1);
    await expect(
      this.page.getByRole("link", { name: title, exact: true }),
    ).toBeVisible();
  },
);

Then(
  "I see an {string} control",
  async function (this: MyLibraryWorld, control: string) {
    await expect(this.page.getByRole("button", { name: control })).toBeVisible();
  },
);

Then(
  "I see a {string} control",
  async function (this: MyLibraryWorld, control: string) {
    await expect(this.page.getByRole("button", { name: control })).toBeVisible();
  },
);

Then(
  "I do not see an {string} control",
  async function (this: MyLibraryWorld, control: string) {
    await expect(this.page.getByRole("button", { name: control })).toHaveCount(0);
  },
);

Then(
  "I do not see a {string} control",
  async function (this: MyLibraryWorld, control: string) {
    await expect(this.page.getByRole("button", { name: control })).toHaveCount(0);
  },
);

When(
  "I edit the book's metadata changing the title to {string}",
  async function (this: MyLibraryWorld, title: string) {
    await this.page.getByRole("button", { name: "Edit metadata" }).click();
    await this.page.locator(".edit-form").getByLabel("Title").fill(title);
  },
);

When("I save the metadata", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Save changes" }).click();
});

When(
  "a reader attempts to change the title of the book {string} directly",
  async function (this: MyLibraryWorld, isbn13: string) {
    this.apiStatus = await this.page.evaluate(async (targetIsbn) => {
      const res = await fetch(`/api/books/${targetIsbn}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Tampered Title" }),
      });
      return res.status;
    }, isbn13);
  },
);

Then("the attempt is refused as not authorized", async function (this: MyLibraryWorld) {
  expect(this.apiStatus).toBe(403);
});

When("I choose to delete the book", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Delete book" }).click();
});

Then("I see a deletion confirmation", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".delete-confirm")).toBeVisible();
});

When("I confirm the deletion", async function (this: MyLibraryWorld) {
  await this.page.locator(".delete-confirm").getByRole("button", { name: "Confirm deletion" }).click();
  await this.page.waitForURL(`${this.appUrl}/catalog`);
});

When("I cancel the deletion", async function (this: MyLibraryWorld) {
  await this.page.locator(".delete-confirm").getByRole("button", { name: "Cancel" }).click();
  await expect(this.page.locator(".delete-confirm")).toHaveCount(0);
});

Then("I am back on the catalog page", async function (this: MyLibraryWorld) {
  await expect(this.page).toHaveURL(`${this.appUrl}/catalog`);
  await expect(this.page.getByRole("heading", { name: "Catalog" })).toBeVisible();
});

Then(
  "I am still on the book page for {string}",
  async function (this: MyLibraryWorld, isbn13: string) {
    await expect(this.page).toHaveURL(`${this.appUrl}/books/${isbn13}`);
  },
);

// ---------------------------------------------------------------------------
// Story 03 — personal reading shelves & progress
// ---------------------------------------------------------------------------

const SHELF_STATUS_TEXT: Record<string, string> = {
  "want-to-read": "Want to read",
  reading: "Reading",
  finished: "Finished",
  dnf: "Did not finish",
  "did not finish": "Did not finish",
};

When("I add the book to my shelf", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Add to shelf" }).click();
  await expect(this.page.locator(".shelf-status")).toBeVisible();
});

Then(
  "I see the book on my shelf as {string}",
  async function (this: MyLibraryWorld, status: string) {
    const text = SHELF_STATUS_TEXT[status] ?? status;
    await expect(this.page.locator(".shelf-status-value")).toHaveText(text);
  },
);

When(
  "I set my shelf status to {string}",
  async function (this: MyLibraryWorld, status: string) {
    const selectValue = status === "did not finish" ? "dnf" : status;
    await this.page.locator(".shelf-status-field").getByLabel("Shelf status").selectOption(selectValue);
    if (selectValue === "dnf") {
      await expect(this.page.locator(".dnf-capture")).toBeVisible();
      return;
    }
    if (selectValue === "finished") {
      // Finishing opens a completion-date capture; leave it blank for today.
      await expect(this.page.locator(".finished-capture")).toBeVisible();
      await this.page.getByRole("button", { name: "Mark as finished" }).click();
    }
    const text = SHELF_STATUS_TEXT[status] ?? status;
    await expect(this.page.locator(".shelf-status-value")).toHaveText(text);
  },
);

When("I remove the book from my shelf", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Remove from shelf" }).click();
});

Then("I see a shelf removal confirmation", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".shelf-remove-confirm")).toBeVisible();
});

When("I cancel the removal", async function (this: MyLibraryWorld) {
  await this.page
    .locator(".shelf-remove-confirm")
    .getByRole("button", { name: "Cancel" })
    .click();
  await expect(this.page.locator(".shelf-remove-confirm")).toHaveCount(0);
});

When("I confirm the removal", async function (this: MyLibraryWorld) {
  await this.page
    .locator(".shelf-remove-confirm")
    .getByRole("button", { name: "Confirm removal" })
    .click();
  await expect(this.page.locator(".shelf-remove-confirm")).toHaveCount(0);
  await expect(this.page.locator(".shelf-empty")).toBeVisible();
});

Then("I do not see the book on my shelf", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".shelf-status")).toHaveCount(0);
  await expect(this.page.getByRole("button", { name: "Add to shelf" })).toBeVisible();
});

When("a shelf request is made without signing in", async function (this: MyLibraryWorld) {
  this.apiResponse = await fetch(`${this.appUrl}/api/shelves/9780441172719`);
});

When("I enter the page count {string}", async function (this: MyLibraryWorld, count: string) {
  await this.page.locator(".manual-entry").getByLabel("Pages").fill(count);
});

When(
  "I log my progress as {string} pages",
  async function (this: MyLibraryWorld, value: string) {
    await this.page.locator(".progress-form").getByLabel("Progress").fill(value);
    await this.page.locator(".progress-form").getByLabel("Measured in").selectOption("Pages");
    await this.page.getByRole("button", { name: "Log progress" }).click();
    await expect(this.page.locator(".shelf-progress")).toBeVisible();
  },
);

When(
  "I log my progress as {string} percent",
  async function (this: MyLibraryWorld, value: string) {
    await this.page.locator(".progress-form").getByLabel("Progress").fill(value);
    await this.page.locator(".progress-form").getByLabel("Measured in").selectOption("Percent");
    await this.page.getByRole("button", { name: "Log progress" }).click();
    await expect(this.page.locator(".shelf-progress")).toBeVisible();
  },
);

Then("I see my progress as {string}", async function (this: MyLibraryWorld, text: string) {
  await expect(this.page.locator(".shelf-progress")).toContainText(text);
});

Then("I do not see the progress form", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".progress-form")).toHaveCount(0);
});

When(
  "a progress log is attempted directly for a book that is not being read",
  async function (this: MyLibraryWorld) {
    const isbn13 = this.page.url().split("/books/")[1];
    this.apiStatus = await this.page.evaluate(async (targetIsbn) => {
      const res = await fetch(`/api/shelves/${targetIsbn}/progress`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ progressPages: 10 }),
      });
      return res.status;
    }, isbn13);
  },
);

Then("the progress attempt is refused", async function (this: MyLibraryWorld) {
  expect(this.apiStatus).toBe(409);
});

Then(
  "I see that I finished the book today",
  async function (this: MyLibraryWorld) {
    await expect(this.page.locator(".shelf-finished")).toContainText("Finished on");
    const today = new Date().toLocaleDateString();
    await expect(this.page.locator(".shelf-finished")).toContainText(today);
  },
);

Then("I see a did-not-finish capture form", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".dnf-capture")).toBeVisible();
});

When("I enter my stopping point {string}", async function (this: MyLibraryWorld, point: string) {
  await this.page.locator(".dnf-capture").getByLabel("Stopped at (page)").fill(point);
});

When("I enter my reason {string}", async function (this: MyLibraryWorld, reason: string) {
  await this.page.locator(".dnf-capture").getByLabel("Quick reason").fill(reason);
});

When("I save the did-not-finish outcome", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Mark as did not finish" }).click();
  await expect(this.page.locator(".dnf-capture")).toHaveCount(0);
});

Then(
  "I see my did-not-finish record {string}",
  async function (this: MyLibraryWorld, record: string) {
    await expect(this.page.locator(".shelf-dnf")).toContainText(record);
  },
);

When("I submit an empty did-not-finish answer", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Mark as did not finish" }).click();
});

Then("I see a did-not-finish validation error", async function (this: MyLibraryWorld) {
  await expect(this.page.getByRole("alert").filter({ hasText: /reason/i })).toBeVisible();
});

Then(
  "my did-not-finish draft is preserved with stopping point {string}",
  async function (this: MyLibraryWorld, point: string) {
    await expect(this.page.locator(".dnf-capture")).toBeVisible();
    await expect(this.page.locator(".dnf-capture").getByLabel("Stopped at (page)")).toHaveValue(point);
  },
);

When("I confirm the deletion of a shelved book", async function (this: MyLibraryWorld) {
  await this.page
    .locator(".delete-confirm")
    .getByRole("button", { name: "Confirm deletion" })
    .click();
});

Then(
  "I see that the book cannot be deleted while it is shelved",
  async function (this: MyLibraryWorld) {
    await expect(this.page.getByRole("alert").filter({ hasText: /shelf/i })).toBeVisible();
  },
);

// ---------------------------------------------------------------------------
// Story 04 — quarter-star ratings & community reviews
// ---------------------------------------------------------------------------

When(
  "I rate the book {string} stars",
  async function (this: MyLibraryWorld, rating: string) {
    // Let the book page's in-flight fetches settle first: the review panel
    // fills the rating control from stored data when its fetch resolves, and
    // selecting before that could be overwritten by the late fill.
    await this.page.waitForLoadState("networkidle");
    await this.page.locator(".review-form").getByLabel("Your rating").selectOption(rating);
  },
);

When(
  "I rate the book {string} stars with the review {string}",
  async function (this: MyLibraryWorld, rating: string, review: string) {
    await this.page.waitForLoadState("networkidle");
    await this.page.locator(".review-form").getByLabel("Your rating").selectOption(rating);
    await this.page.locator(".review-form").getByLabel("Your review").fill(review);
  },
);

When(
  "I leave my rating out and write the review {string}",
  async function (this: MyLibraryWorld, review: string) {
    await this.page.locator(".review-form").getByLabel("Your rating").selectOption("");
    await this.page.locator(".review-form").getByLabel("Your review").fill(review);
  },
);

When("I save my rating", async function (this: MyLibraryWorld) {
  await this.page
    .locator(".review-form")
    .getByRole("button", { name: /Save my rating|Update my rating/ })
    .click();
  // The saved state has settled once the rating summary reflects the store.
  await this.page.locator(".rating-summary").waitFor();
});

Then(
  "I see my rating as {string}",
  async function (this: MyLibraryWorld, rating: string) {
    await expect(this.page.locator(".review-form").getByLabel("Your rating")).toHaveValue(rating);
  },
);

Then(
  "I see the community rating as {string}",
  async function (this: MyLibraryWorld, summary: string) {
    await expect(this.page.locator(".rating-summary")).toContainText(summary);
  },
);

Then("I see that there are no ratings yet", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".rating-summary")).toContainText("No ratings yet");
});

Then(
  "I see the community review {string}",
  async function (this: MyLibraryWorld, review: string) {
    await expect(this.page.locator(".community-reviews")).toContainText(review);
  },
);

Then(
  "I do not see the community review {string}",
  async function (this: MyLibraryWorld, review: string) {
    // After a deletion the whole list may be gone; either way the text is absent.
    const list = this.page.locator(".community-reviews");
    if ((await list.count()) > 0) {
      await expect(list).not.toContainText(review);
    }
  },
);

Then(
  "I see the card rating as {string}",
  async function (this: MyLibraryWorld, summary: string) {
    await expect(this.page.locator(".card-rating-summary")).toContainText(summary);
  },
);

Then(
  "I see the card rating for {string} as {string}",
  async function (this: MyLibraryWorld, title: string, summary: string) {
    const card = this.page
      .locator(".book-card")
      .filter({ has: this.page.getByRole("link", { name: title, exact: true }) });
    await expect(card.locator(".card-rating-summary")).toContainText(summary);
  },
);

When(
  "I attempt directly a rating of {string}",
  async function (this: MyLibraryWorld, rating: string) {
    const isbn13 = this.page.url().split("/books/")[1];
    this.apiStatus = await this.page.evaluate(async (target) => {
      const res = await fetch(`/api/reviews/${target.isbn}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating: Number(target.rating) }),
      });
      return res.status;
    }, { isbn: isbn13, rating });
  },
);

Then("the rating attempt is refused", async function (this: MyLibraryWorld) {
  expect(this.apiStatus).toBe(400);
});

When("another reader attempts to edit my rating directly", async function (this: MyLibraryWorld) {
  const isbn13 = this.page.url().split("/books/")[1];
  this.apiStatus = await this.page.evaluate(async (targetIsbn) => {
    const list = (await (await fetch(`/api/reviews/${targetIsbn}`)).json()) as {
      reviews: Array<{ id: number; isMine: boolean }>;
    };
    const foreign = list.reviews.find((review) => !review.isMine);
    if (!foreign) {
      return 0;
    }
    const res = await fetch(`/api/reviews/${targetIsbn}/${foreign.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating: 1, text: "Tampered." }),
    });
    return res.status;
  }, isbn13);
});

When("another reader attempts to delete my rating directly", async function (this: MyLibraryWorld) {
  const isbn13 = this.page.url().split("/books/")[1];
  this.apiStatus = await this.page.evaluate(async (targetIsbn) => {
    const list = (await (await fetch(`/api/reviews/${targetIsbn}`)).json()) as {
      reviews: Array<{ id: number; isMine: boolean }>;
    };
    const foreign = list.reviews.find((review) => !review.isMine);
    if (!foreign) {
      return 0;
    }
    const res = await fetch(`/api/reviews/${targetIsbn}/${foreign.id}`, {
      method: "DELETE",
    });
    return res.status;
  }, isbn13);
});

When("I delete my rating and review", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Delete my rating and review" }).click();
});

Then("I see a rating deletion confirmation", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".review-delete-confirm")).toBeVisible();
});

When("I cancel the rating deletion", async function (this: MyLibraryWorld) {
  await this.page
    .locator(".review-delete-confirm")
    .getByRole("button", { name: "Cancel" })
    .click();
  await expect(this.page.locator(".review-delete-confirm")).toHaveCount(0);
});

When("I confirm the rating deletion", async function (this: MyLibraryWorld) {
  await this.page
    .locator(".review-delete-confirm")
    .getByRole("button", { name: "Confirm deletion" })
    .click();
  await expect(this.page.locator(".review-delete-confirm")).toHaveCount(0);
});

// --- Story 05: personal library and annual reading goal -------------------

const LIBRARY_FILTER_VALUES: Record<string, string> = {
  "All books": "all",
  "Want to read": "want-to-read",
  Reading: "reading",
  Finished: "finished",
  "Did not finish": "dnf",
};

const LIBRARY_SORT_VALUES: Record<string, string> = {
  "Title A-to-Z": "title",
  "Recently updated": "updated",
  Rating: "rating",
};

function thisYear(): string {
  return String(new Date().getFullYear());
}

/** "this year" resolves to the current calendar year; anything else is a literal year. */
function goalYearText(year: string): string {
  return year === "this year" ? thisYear() : year;
}

function libraryEntry(world: MyLibraryWorld, title: string) {
  return world.page
    .locator(".library-entry")
    .filter({ has: world.page.getByRole("link", { name: title, exact: true }) });
}

async function libraryTitles(world: MyLibraryWorld): Promise<string[]> {
  // The list loads after navigation; wait until at least one entry is on screen.
  await expect(world.page.locator(".library-entry").first()).toBeVisible();
  return world.page.locator(".library-entry > a").allTextContents();
}

async function fetchGoalCount(world: MyLibraryWorld): Promise<number> {
  const body = (await world.page.evaluate(async (year) => {
    const res = await fetch(`/api/goal?year=${year}`);
    return (await res.json()) as { finished?: number };
  }, thisYear())) as { finished?: number };
  return body.finished ?? -1;
}

Then("I am on the My Library page", async function (this: MyLibraryWorld) {
  await expect(this.page).toHaveURL(/\/my-library(\?|$)/);
  await expect(this.page.getByRole("heading", { name: "My Library" })).toBeVisible();
});

Then("I see my library as empty", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".library-empty")).toBeVisible();
});

Then("I see no books match my library filters", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".library-filter-empty")).toBeVisible();
});

When(
  "I filter my library by {string}",
  async function (this: MyLibraryWorld, label: string) {
    const value = LIBRARY_FILTER_VALUES[label];
    expect(value, `unknown library filter ${label}`).toBeDefined();
    await this.page.getByLabel("Filter by status").selectOption(value!);
    if (value !== "all") {
      await this.page.waitForURL(/status=/);
    }
  },
);

When(
  "I search my library for {string}",
  async function (this: MyLibraryWorld, text: string) {
    await this.page.getByLabel("Search my library").fill(text);
    await this.page.getByRole("button", { name: "Search" }).click();
    await this.page.waitForURL(/search=/);
  },
);

When(
  "I sort the library by {string}",
  async function (this: MyLibraryWorld, label: string) {
    const value = LIBRARY_SORT_VALUES[label];
    expect(value, `unknown library sort ${label}`).toBeDefined();
    await this.page.getByLabel("Sort by").selectOption(value!);
    await this.page.waitForURL(/sort=/);
  },
);

Then(
  "my library books are ordered by title",
  async function (this: MyLibraryWorld) {
    const titles = await libraryTitles(this);
    expect(titles.length).toBeGreaterThan(0);
    expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b)));
  },
);

Then(
  "I see {string} before {string} in my library",
  async function (this: MyLibraryWorld, first: string, second: string) {
    const titles = await libraryTitles(this);
    const firstIndex = titles.indexOf(first);
    const secondIndex = titles.indexOf(second);
    expect(firstIndex, `${first} is in my library`).toBeGreaterThanOrEqual(0);
    expect(secondIndex, `${second} is in my library`).toBeGreaterThanOrEqual(0);
    expect(firstIndex).toBeLessThan(secondIndex);
  },
);

Then(
  "I see {string} in my library",
  async function (this: MyLibraryWorld, title: string) {
    await expect(libraryEntry(this, title)).toHaveCount(1);
  },
);

Then(
  "I do not see {string} in my library",
  async function (this: MyLibraryWorld, title: string) {
    await expect(libraryEntry(this, title)).toHaveCount(0);
  },
);

Then(
  "I see {string} on my library as {string}",
  async function (this: MyLibraryWorld, title: string, status: string) {
    const text = SHELF_STATUS_TEXT[status] ?? status;
    await expect(libraryEntry(this, title).locator(".library-entry-status")).toHaveText(text);
  },
);

Then(
  "I see the progress {string} for {string}",
  async function (this: MyLibraryWorld, text: string, title: string) {
    await expect(libraryEntry(this, title).locator(".library-entry-detail")).toContainText(text);
  },
);

Then(
  "I see the did-not-finish record {string} for {string}",
  async function (this: MyLibraryWorld, text: string, title: string) {
    await expect(libraryEntry(this, title).locator(".library-entry-detail")).toContainText(text);
  },
);

Then(
  "I see my rating {string} for {string}",
  async function (this: MyLibraryWorld, text: string, title: string) {
    await expect(libraryEntry(this, title).locator(".library-entry-rating")).toHaveText(text);
  },
);

Then(
  "the My Library filter shows {string}",
  async function (this: MyLibraryWorld, label: string) {
    const value = LIBRARY_FILTER_VALUES[label];
    expect(value, `unknown library filter ${label}`).toBeDefined();
    await expect(this.page.getByLabel("Filter by status")).toHaveValue(value!);
  },
);

Then(
  "the My Library sort shows {string}",
  async function (this: MyLibraryWorld, label: string) {
    const value = LIBRARY_SORT_VALUES[label];
    expect(value, `unknown library sort ${label}`).toBeDefined();
    await expect(this.page.getByLabel("Sort by")).toHaveValue(value!);
  },
);

Then(
  "the My Library search field contains {string}",
  async function (this: MyLibraryWorld, text: string) {
    await expect(this.page.getByLabel("Search my library")).toHaveValue(text);
  },
);

When("I remember the My Library address", async function (this: MyLibraryWorld) {
  this.libraryUrl = this.page.url();
  expect(this.libraryUrl).toContain("/my-library?");
});

When(
  "I open the My Library address again in a fresh visit",
  async function (this: MyLibraryWorld) {
    this.page = await this.context.newPage();
    await this.page.goto(this.libraryUrl);
  },
);

When(
  "I open a My Library address with an unrecognized view",
  async function (this: MyLibraryWorld) {
    await this.page.goto(
      `${this.appUrl}/my-library?status=everything-else&sort=unknown`,
    );
  },
);

When(
  "I set my reading goal for {string} to {string} books",
  async function (this: MyLibraryWorld, year: string, target: string) {
    await this.page.getByLabel("Year").fill(goalYearText(year));
    await this.page.getByLabel("Books to finish").fill(target);
    await this.page.getByRole("button", { name: "Save goal" }).click();
    await expect(this.page.locator(".goal-progress")).toBeVisible();
  },
);

When(
  "I change the goal year to {string}",
  async function (this: MyLibraryWorld, year: string) {
    await this.page.getByLabel("Year").fill(goalYearText(year));
  },
);

Then(
  "I see the goal year as this year",
  async function (this: MyLibraryWorld) {
    await expect(this.page.getByLabel("Year")).toHaveValue(thisYear());
  },
);

Then(
  "I see my goal shows a target of {string} books for {string}",
  async function (this: MyLibraryWorld, target: string, year: string) {
    await expect(this.page.locator(".goal-progress")).toContainText(
      `of ${target} books in ${goalYearText(year)}`,
    );
  },
);

Then(
  "I see no goal set for {string}",
  async function (this: MyLibraryWorld, year: string) {
    await expect(this.page.locator(".goal-progress")).toContainText(
      `No goal set for ${goalYearText(year)}`,
    );
  },
);

When("I remember my goal progress", async function (this: MyLibraryWorld) {
  this.goalCount = await fetchGoalCount(this);
});

Then(
  "my goal progress has increased by one book",
  async function (this: MyLibraryWorld) {
    expect(this.goalCount).toBeDefined();
    const after = await fetchGoalCount(this);
    expect(after).toBe(this.goalCount! + 1);
  },
);

Then(
  "my goal progress has decreased by one book",
  async function (this: MyLibraryWorld) {
    expect(this.goalCount).toBeDefined();
    const after = await fetchGoalCount(this);
    expect(after).toBe(this.goalCount! - 1);
  },
);

Then("my goal progress is unchanged", async function (this: MyLibraryWorld) {
  expect(this.goalCount).toBeDefined();
  const after = await fetchGoalCount(this);
  expect(after).toBe(this.goalCount);
});

When(
  "I attempt directly a reading goal of {string} books",
  async function (this: MyLibraryWorld, target: string) {
    this.apiStatus = await this.page.evaluate(async (value) => {
      const res = await fetch("/api/goal", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ year: Number(String(new Date().getFullYear())), target: Number(value) }),
      });
      return res.status;
    }, target);
  },
);

Then("the goal attempt is refused", async function (this: MyLibraryWorld) {
  expect(this.apiStatus).toBe(400);
});

// --- Story 06: personal reader tags & canonical content warnings -----------

When(
  "I add the tag {string} to the book",
  async function (this: MyLibraryWorld, label: string) {
    await this.page.locator(".shelf-tag-form").getByLabel("New tag").fill(label);
    await this.page.getByRole("button", { name: "Add tag" }).click();
    await expect(this.page.locator(".shelf-tag-label", { hasText: label }).first()).toBeVisible();
    // Record the stored tag id so a later "another reader" step can attempt
    // to remove exactly this tag through the API.
    const isbn13 = this.page.url().split("/books/")[1];
    this.myTagId = await this.page.evaluate(
      async ({ isbn, tag }) => {
        const res = await fetch(`/api/shelves/${isbn}`);
        const body = (await res.json()) as {
          shelf?: { tags?: Array<{ id: number; label: string }> };
        };
        const found = body.shelf?.tags?.find((entry) => entry.label === tag);
        return found ? found.id : 0;
      },
      { isbn: isbn13, tag: label },
    );
  },
);

Then(
  "I see the tag {string} on the book page",
  async function (this: MyLibraryWorld, label: string) {
    await expect(
      this.page.locator(".shelf-tags").locator(".shelf-tag-label", { hasText: label }).first(),
    ).toBeVisible();
  },
);

Then(
  "I do not see the tag {string} on the book page",
  async function (this: MyLibraryWorld, label: string) {
    await expect(
      this.page.locator(".shelf-tags").locator(".shelf-tag-label", { hasText: label }),
    ).toHaveCount(0);
  },
);

Then("I see no tags on the book page", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".shelf-tags-empty")).toBeVisible();
  await expect(this.page.locator(".shelf-tag")).toHaveCount(0);
});

Then("I see only one tag on the book page", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".shelf-tag")).toHaveCount(1);
});

When("I remove the tag {string}", async function (this: MyLibraryWorld, label: string) {
  await this.page
    .locator(".shelf-tag", { has: this.page.locator(".shelf-tag-label", { hasText: label }) })
    .getByRole("button", { name: `Remove tag ${label}` })
    .click();
});

When(
  "I attempt directly to add the tag {string} without shelving the book",
  async function (this: MyLibraryWorld, label: string) {
    const isbn13 = this.page.url().split("/books/")[1];
    this.apiStatus = await this.page.evaluate(
      async ({ isbn, tag }) => {
        const res = await fetch(`/api/shelves/${isbn}/tags`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: tag }),
        });
        return res.status;
      },
      { isbn: isbn13, tag: label },
    );
  },
);

Then(
  "the tag attempt is refused because the book is not shelved",
  async function (this: MyLibraryWorld) {
    expect(this.apiStatus).toBe(409);
  },
);

When("I attempt directly to add the blank tag", async function (this: MyLibraryWorld) {
  const isbn13 = this.page.url().split("/books/")[1];
  this.apiStatus = await this.page.evaluate(async (isbn) => {
    const res = await fetch(`/api/shelves/${isbn}/tags`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "   " }),
    });
    return res.status;
  }, isbn13);
});

When("I attempt directly to add an overlong tag", async function (this: MyLibraryWorld) {
  const isbn13 = this.page.url().split("/books/")[1];
  this.apiStatus = await this.page.evaluate(async (isbn) => {
    const res = await fetch(`/api/shelves/${isbn}/tags`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "x".repeat(51) }),
    });
    return res.status;
  }, isbn13);
});

Then("the tag attempt is refused", async function (this: MyLibraryWorld) {
  expect(this.apiStatus).toBe(400);
});

When(
  "another reader attempts to remove my tag directly",
  async function (this: MyLibraryWorld) {
    const isbn13 = this.page.url().split("/books/")[1];
    this.apiStatus = await this.page.evaluate(
      async ({ isbn, tag }) => {
        const res = await fetch(`/api/shelves/${isbn}/tags/${tag}`, { method: "DELETE" });
        return res.status;
      },
      { isbn: isbn13, tag: this.myTagId },
    );
  },
);

Then(
  "the tag removal attempt is refused as not found",
  async function (this: MyLibraryWorld) {
    expect(this.apiStatus).toBe(404);
  },
);

When("a tag request is made without signing in", async function (this: MyLibraryWorld) {
  this.apiResponse = await fetch(`${this.appUrl}/api/shelves/9780441172719/tags`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ label: "sneaky" }),
  });
});

When(
  "I add the content warning {string} to the book",
  async function (this: MyLibraryWorld, label: string) {
    await this.page.locator(".warning-manager-form").getByLabel("New content warning").fill(label);
    await this.page.getByRole("button", { name: "Add warning" }).click();
    await expect(
      this.page.locator(".book-warnings").locator(".book-warning", { hasText: label }).first(),
    ).toBeVisible();
  },
);

Then(
  "I see the content warning {string} on the book page",
  async function (this: MyLibraryWorld, label: string) {
    await expect(
      this.page
        .locator(".book-warnings")
        .locator(".book-warning", { hasText: label })
        .first(),
    ).toBeVisible();
  },
);

Then(
  "I do not see the content warning {string} on the book page",
  async function (this: MyLibraryWorld, label: string) {
    const list = this.page.locator(".book-warnings");
    if ((await list.count()) > 0) {
      await expect(list.locator(".book-warning", { hasText: label })).toHaveCount(0);
    }
  },
);

Then("I see only one content warning on the book page", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".book-warning")).toHaveCount(1);
});

When("I remove the content warning {string}", async function (this: MyLibraryWorld, label: string) {
  await this.page
    .getByRole("button", { name: `Remove content warning ${label}` })
    .click();
});

When(
  "I attempt directly to add the content warning {string} to the book",
  async function (this: MyLibraryWorld, label: string) {
    const isbn13 = this.page.url().split("/books/")[1];
    this.apiStatus = await this.page.evaluate(
      async ({ isbn, warning }) => {
        const res = await fetch(`/api/books/${isbn}/warnings`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: warning }),
        });
        return res.status;
      },
      { isbn: isbn13, label },
    );
  },
);

Then("the warning attempt is refused", async function (this: MyLibraryWorld) {
  expect(this.apiStatus).toBe(400);
});

Then(
  "the warning attempt is refused as not authorized",
  async function (this: MyLibraryWorld) {
    expect(this.apiStatus).toBe(403);
  },
);

When("I attempt directly to add the blank warning", async function (this: MyLibraryWorld) {
  const isbn13 = this.page.url().split("/books/")[1];
  this.apiStatus = await this.page.evaluate(async (isbn) => {
    const res = await fetch(`/api/books/${isbn}/warnings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "" }),
    });
    return res.status;
  }, isbn13);
});

When("I attempt directly to add an overlong warning", async function (this: MyLibraryWorld) {
  const isbn13 = this.page.url().split("/books/")[1];
  this.apiStatus = await this.page.evaluate(async (isbn) => {
    const res = await fetch(`/api/books/${isbn}/warnings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "y".repeat(51) }),
    });
    return res.status;
  }, isbn13);
});

When(
  "I filter my library by the tag {string}",
  async function (this: MyLibraryWorld, label: string) {
    await this.page.locator(".library-tags").getByLabel(label).check();
    await this.page.waitForURL((url) => url.searchParams.getAll("tag").includes(label));
  },
);

Then(
  "the My Library tag filter shows {string}",
  async function (this: MyLibraryWorld, label: string) {
    await expect(this.page.locator(".library-tags").getByLabel(label)).toBeChecked();
  },
);

When(
  "I open a My Library address filtered by an unused tag",
  async function (this: MyLibraryWorld) {
    await this.page.goto(`${this.appUrl}/my-library?tag=${encodeURIComponent("zzz-unused-tag")}`);
  },
);

When(
  "I exclude the content warning {string}",
  async function (this: MyLibraryWorld, label: string) {
    await this.page.locator(".catalog-warnings").getByLabel(label).check();
    // The stored label may differ in casing (dedupe keeps the first spelling),
    // and exclusions are matched case-insensitively, so compare case-insensitively.
    await this.page.waitForURL(
      (url) =>
        url.searchParams
          .getAll("exclude")
          .some((value) => value.toLowerCase() === label.toLowerCase()),
    );
  },
);

Then(
  "the content warning exclusion {string} is still applied",
  async function (this: MyLibraryWorld, label: string) {
    await expect(this.page.locator(".catalog-warnings").getByLabel(label)).toBeChecked();
  },
);

When("I remember the exclusion catalog address", async function (this: MyLibraryWorld) {
  this.catalogUrl = this.page.url();
  expect(this.catalogUrl).toContain("exclude=");
});

// --- Story 07: re-reads & personal read history ----------------------------

When(
  "I start a re-read of the book as {string}",
  async function (this: MyLibraryWorld, status: string) {
    // Reload so any read history recorded server-side is picked up before the
    // re-read outcome is chosen.
    await this.page.reload();
    await expect(this.page.locator(".shelf-status")).toBeVisible();
    const value = status === "did not finish" ? "dnf" : status;
    await this.page.locator(".re-read-form").getByLabel("This re-read is").selectOption(value);
    if (value === "dnf") {
      await expect(this.page.locator(".re-read-dnf")).toBeVisible();
      return;
    }
    await this.page.getByRole("button", { name: "Start the re-read" }).click();
    const text = SHELF_STATUS_TEXT[status] ?? status;
    await expect(this.page.locator(".shelf-status-value")).toHaveText(text);
    // Let the read-history reload settle so the next step acts on a stable
    // list (the same in-flight-fetch race the rating steps guard against).
    await this.page.waitForLoadState("networkidle");
  },
);

Then(
  "I see a re-read did-not-finish capture form",
  async function (this: MyLibraryWorld) {
    await expect(this.page.locator(".re-read-dnf")).toBeVisible();
  },
);

When(
  "I enter my re-read stopping point {string}",
  async function (this: MyLibraryWorld, point: string) {
    await this.page.locator(".re-read-form").getByLabel("Stopped at (page)").fill(point);
  },
);

When(
  "I enter my re-read reason {string}",
  async function (this: MyLibraryWorld, reason: string) {
    await this.page.locator(".re-read-form").getByLabel("Quick reason").fill(reason);
  },
);

When("I submit an empty re-read did-not-finish answer", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Start the re-read" }).click();
});

Then(
  "my re-read did-not-finish draft is preserved with stopping point {string}",
  async function (this: MyLibraryWorld, point: string) {
    await expect(this.page.locator(".re-read-dnf")).toBeVisible();
    await expect(
      this.page.locator(".re-read-form").getByLabel("Stopped at (page)"),
    ).toHaveValue(point);
  },
);

When("I save the re-read did-not-finish outcome", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Start the re-read" }).click();
  await expect(this.page.locator(".shelf-dnf")).toBeVisible();
});

const readHistoryCount = async function (this: MyLibraryWorld, count: string) {
  await expect(this.page.locator(".read-history-item")).toHaveCount(Number(count));
};
Then("I see my read history with {string} reads", readHistoryCount);
Then("I see my read history with {string} read", readHistoryCount);

Then(
  "I see {string} finished reads in my history",
  async function (this: MyLibraryWorld, count: string) {
    await expect(
      this.page.locator(".read-history-item").filter({ hasText: "Finished" }),
    ).toHaveCount(Number(count));
  },
);

Then("I see a finished read in my history", async function (this: MyLibraryWorld) {
  await expect(
    this.page.locator(".read-history-item").filter({ hasText: "Finished" }).first(),
  ).toBeVisible();
});

const removeReadFromHistory = async function (this: MyLibraryWorld, which: "newest" | "earlier") {
  // Wait for the history list to settle before snapshotting its size.
  await expect(this.page.locator(".read-history-list")).toBeVisible();
  const before = await this.page.locator(".read-history-item").count();
  const item =
    which === "newest"
      ? this.page.locator(".read-history-item").first()
      : this.page.locator(".read-history-item").last();
  await item.getByRole("button", { name: "Remove this read" }).click();
  const confirm = item.getByRole("button", { name: "Confirm removal" });
  await expect(confirm).toBeVisible();
  await confirm.click();
  await expect(this.page.locator(".read-history-item")).toHaveCount(before - 1);
};

When("I remove the newest read from my history", async function (this: MyLibraryWorld) {
  await removeReadFromHistory.call(this, "newest");
});

When("I remove the earlier read from my history", async function (this: MyLibraryWorld) {
  await removeReadFromHistory.call(this, "earlier");
});

Then("I do not see a read history", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".read-history")).toHaveCount(0);
});

Then("I see no reads in my history", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".read-history-empty")).toBeVisible();
});

const goalCountsReads = async function (this: MyLibraryWorld, year: string, count: string) {
  const body = await this.page.evaluate(async (targetYear) => {
    const res = await fetch(`/api/goal?year=${targetYear}`);
    return (await res.json()) as { finished?: number };
  }, goalYearText(year));
  expect(body.finished).toBe(Number(count));
};
Then("the goal for {string} counts {string} finished read", goalCountsReads);
Then("the goal for {string} counts {string} finished reads", goalCountsReads);

When(
  "I have a finished read of the book in {string}",
  async function (this: MyLibraryWorld, year: string) {
    const isbn13 = this.page.url().split("/books/")[1];
    const finishedAt = new Date(Number(year), 5, 15);
    const entry = await fixturePrisma.shelfEntry.findFirst({ where: { isbn13 } });
    if (!entry) {
      throw new Error("The book must be on the shelf before an earlier read is recorded.");
    }
    await fixturePrisma.readSession.create({
      data: { userId: entry.userId, isbn13, status: "FINISHED", finishedAt },
    });
    await fixturePrisma.shelfEntry.update({
      where: { userId_isbn13: { userId: entry.userId, isbn13 } },
      data: { status: "FINISHED", finishedAt },
    });
  },
);

// --- Story 07 UAT: completion dates & DNF rating eligibility ---------------

When(
  "I finish the book on {string}",
  async function (this: MyLibraryWorld, date: string) {
    await this.page
      .locator(".shelf-status-field")
      .getByLabel("Shelf status")
      .selectOption("finished");
    await expect(this.page.locator(".finished-capture")).toBeVisible();
    await this.page.locator(".finished-capture").getByLabel("Completion date").fill(date);
    await this.page.getByRole("button", { name: "Mark as finished" }).click();
    await expect(this.page.locator(".shelf-status-value")).toHaveText("Finished");
  },
);

When(
  "I start a finished re-read on {string}",
  async function (this: MyLibraryWorld, date: string) {
    await this.page.reload();
    await expect(this.page.locator(".shelf-status")).toBeVisible();
    await this.page
      .locator(".re-read-form")
      .getByLabel("This re-read is")
      .selectOption("finished");
    await this.page.locator(".re-read-form").getByLabel("Completion date").fill(date);
    await this.page.getByRole("button", { name: "Start the re-read" }).click();
    await expect(this.page.locator(".shelf-status-value")).toHaveText("Finished");
    await this.page.waitForLoadState("networkidle");
  },
);

Then(
  "I see my read history with a finished read on {string}",
  async function (this: MyLibraryWorld, date: string) {
    const [year, month, day] = date.split("-").map(Number);
    const expected = new Date(year, month - 1, day).toLocaleDateString();
    await expect(
      this.page
        .locator(".read-history-item")
        .filter({ hasText: `Finished on ${expected}` })
        .first(),
    ).toBeVisible();
  },
);

Then(
  "I see my read history with a finished read dated today",
  async function (this: MyLibraryWorld) {
    const expected = new Date().toLocaleDateString();
    await expect(
      this.page
        .locator(".read-history-item")
        .filter({ hasText: `Finished on ${expected}` })
        .first(),
    ).toBeVisible();
  },
);

// --- Story 08: review flagging & librarian moderation ----------------------

When(
  "I flag the community review {string} with the reason {string}",
  async function (this: MyLibraryWorld, reviewText: string, reason: string) {
    const item = this.page.locator(".community-review").filter({ hasText: reviewText });
    await item.getByRole("button", { name: "Flag review" }).click();
    await item.locator(".flag-form").getByLabel("Reason").fill(reason);
    await item.getByRole("button", { name: "Submit flag" }).click();
    await expect(item.locator(".flag-submitted")).toBeVisible();
  },
);

Then("I see a flag submitted confirmation", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".flag-submitted")).toBeVisible();
});

When("I attempt directly to flag my own review", async function (this: MyLibraryWorld) {
  const isbn13 = this.page.url().split("/books/")[1];
  this.apiStatus = await this.page.evaluate(async (isbn) => {
    const list = (await (await fetch(`/api/reviews/${isbn}`)).json()) as {
      reviews: Array<{ id: number; isMine: boolean }>;
    };
    const own = list.reviews.find((review) => review.isMine);
    if (!own) {
      return 0;
    }
    const res = await fetch(`/api/reviews/${isbn}/${own.id}/flag`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Self-reported for testing." }),
    });
    return res.status;
  }, isbn13);
});

Then("the self-flag attempt is refused", async function (this: MyLibraryWorld) {
  expect(this.apiStatus).toBe(403);
});

When("I attempt directly to flag the same review again", async function (this: MyLibraryWorld) {
  const isbn13 = this.page.url().split("/books/")[1];
  this.apiStatus = await this.page.evaluate(async (isbn) => {
    const list = (await (await fetch(`/api/reviews/${isbn}`)).json()) as {
      reviews: Array<{ id: number; isMine: boolean }>;
    };
    const foreign = list.reviews.find((review) => !review.isMine);
    if (!foreign) {
      return 0;
    }
    const res = await fetch(`/api/reviews/${isbn}/${foreign.id}/flag`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "A second, different reason." }),
    });
    return res.status;
  }, isbn13);
});

Then("the duplicate flag attempt is refused", async function (this: MyLibraryWorld) {
  expect(this.apiStatus).toBe(409);
});

When(
  "I attempt directly to flag the review with a blank reason",
  async function (this: MyLibraryWorld) {
    const isbn13 = this.page.url().split("/books/")[1];
    this.apiStatus = await this.page.evaluate(async (isbn) => {
      const list = (await (await fetch(`/api/reviews/${isbn}`)).json()) as {
        reviews: Array<{ id: number; isMine: boolean }>;
      };
      const foreign = list.reviews.find((review) => !review.isMine);
      if (!foreign) {
        return 0;
      }
      const res = await fetch(`/api/reviews/${isbn}/${foreign.id}/flag`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "   " }),
      });
      return res.status;
    }, isbn13);
  },
);

Then("the blank flag attempt is refused", async function (this: MyLibraryWorld) {
  expect(this.apiStatus).toBe(400);
});

Then(
  "I see an open flag for the community review {string}",
  async function (this: MyLibraryWorld, reviewText: string) {
    await expect(
      this.page.locator(".moderation-flag").filter({ hasText: reviewText }).first(),
    ).toBeVisible();
  },
);

Then(
  "I see the flag reason {string}",
  async function (this: MyLibraryWorld, reason: string) {
    await expect(this.page.locator(".flag-reason").filter({ hasText: reason }).first()).toBeVisible();
  },
);

When("a moderation request is made as a reader", async function (this: MyLibraryWorld) {
  this.apiStatus = await this.page.evaluate(async () => {
    const res = await fetch("/api/moderation");
    return res.status;
  });
});

Then(
  "the moderation attempt is refused as not authorized",
  async function (this: MyLibraryWorld) {
    expect(this.apiStatus).toBe(403);
  },
);

When(
  "I dismiss the flag for the community review {string}",
  async function (this: MyLibraryWorld, reviewText: string) {
    const item = this.page.locator(".moderation-flag").filter({ hasText: reviewText }).first();
    await item.getByRole("button", { name: "Dismiss flag" }).click();
    await expect(item).toHaveCount(0);
  },
);

Then("I see no open flags", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".moderation-empty")).toBeVisible();
});

When(
  "I choose to hide the community review {string}",
  async function (this: MyLibraryWorld, reviewText: string) {
    const item = this.page.locator(".moderation-flag").filter({ hasText: reviewText }).first();
    await item.getByRole("button", { name: "Hide review" }).click();
    await expect(item.locator(".hide-review-confirm")).toBeVisible();
  },
);

When(
  "I choose to hide the community review {string} with the reason {string}",
  async function (this: MyLibraryWorld, reviewText: string, reason: string) {
    const item = this.page.locator(".moderation-flag").filter({ hasText: reviewText }).first();
    await item.getByRole("button", { name: "Hide review" }).click();
    await item.locator(".hide-review-confirm").getByLabel("Moderation reason").fill(reason);
    await item.getByRole("button", { name: "Confirm hiding" }).click();
    await expect(item).toHaveCount(0);
  },
);

Then("I see a hiding confirmation", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".hide-review-confirm")).toBeVisible();
});

When("I cancel the hiding", async function (this: MyLibraryWorld) {
  await this.page.locator(".hide-review-confirm").getByRole("button", { name: "Cancel" }).click();
  await expect(this.page.locator(".hide-review-confirm")).toHaveCount(0);
});

When("I confirm the hiding with a blank reason", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Confirm hiding" }).click();
});

Then(
  "I see a hiding reason validation error",
  async function (this: MyLibraryWorld) {
    await expect(this.page.locator(".form-error")).toBeVisible();
    await expect(this.page.locator(".hide-review-confirm")).toBeVisible();
  },
);

When("I enter the hiding reason {string}", async function (this: MyLibraryWorld, reason: string) {
  await this.page.locator(".hide-review-confirm").getByLabel("Moderation reason").fill(reason);
});

When("I confirm the hiding", async function (this: MyLibraryWorld) {
  await this.page.getByRole("button", { name: "Confirm hiding" }).click();
  await expect(this.page.locator(".hide-review-confirm")).toHaveCount(0);
});

When("I attempt directly to hide the review", async function (this: MyLibraryWorld) {
  const isbn13 = this.page.url().split("/books/")[1];
  this.apiStatus = await this.page.evaluate(async (isbn) => {
    const list = (await (await fetch(`/api/reviews/${isbn}`)).json()) as {
      reviews: Array<{ id: number }>;
    };
    const own = list.reviews[0];
    if (!own) {
      return 0;
    }
    const res = await fetch(`/api/moderation/reviews/${own.id}/hide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: "Reader trying to moderate." }),
    });
    return res.status;
  }, isbn13);
});

When("I attempt directly to edit my hidden review", async function (this: MyLibraryWorld) {
  const isbn13 = this.page.url().split("/books/")[1];
  this.apiStatus = await this.page.evaluate(async (isbn) => {
    const res = await fetch(`/api/reviews/${isbn}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating: 1, text: "Reposted to bypass moderation." }),
    });
    return res.status;
  }, isbn13);
});

When("I attempt directly to delete my hidden review", async function (this: MyLibraryWorld) {
  const isbn13 = this.page.url().split("/books/")[1];
  this.apiStatus = await this.page.evaluate(async (isbn) => {
    const res = await fetch(`/api/reviews/${isbn}`, { method: "DELETE" });
    return res.status;
  }, isbn13);
});

Then("the hidden edit attempt is refused", async function (this: MyLibraryWorld) {
  expect(this.apiStatus).toBe(409);
});

Then("the hidden delete attempt is refused", async function (this: MyLibraryWorld) {
  expect(this.apiStatus).toBe(409);
});

Then(
  "I see that my review was hidden by moderation with the reason {string}",
  async function (this: MyLibraryWorld, reason: string) {
    await expect(this.page.locator(".hidden-review-notice")).toContainText("hidden by moderation");
    await expect(this.page.locator(".hidden-review-notice")).toContainText(reason);
  },
);

// --- Story 09: yearly reading stats & revisiting DNF books -----------------

When("I open the yearly stats page", async function (this: MyLibraryWorld) {
  await this.page.goto(`${this.appUrl}/my-library/stats`);
});

When("I open the yearly stats page from my library", async function (this: MyLibraryWorld) {
  await this.page.getByRole("link", { name: "Reading stats" }).click();
  await this.page.waitForURL(`${this.appUrl}/my-library/stats`);
});

Then("I am on the yearly stats page", async function (this: MyLibraryWorld) {
  await expect(this.page).toHaveURL(/\/my-library\/stats(\?|$)/);
  await expect(this.page.getByRole("heading", { name: "Reading Stats" })).toBeVisible();
});

Then("I see a link to the yearly stats page", async function (this: MyLibraryWorld) {
  await expect(this.page.getByRole("link", { name: "Reading stats" })).toHaveAttribute(
    "href",
    "/my-library/stats",
  );
});

Then("I see my stats year as {string}", async function (this: MyLibraryWorld, year: string) {
  await expect(this.page.getByLabel("Year")).toHaveValue(goalYearText(year));
});

When("I change the stats year to {string}", async function (this: MyLibraryWorld, year: string) {
  await this.page.getByLabel("Year").fill(goalYearText(year));
  await this.page.getByRole("button", { name: "Show stats" }).click();
  await this.page.waitForURL(
    (url) => url.searchParams.get("year") === goalYearText(year),
  );
});

When("I remember the yearly stats address", async function (this: MyLibraryWorld) {
  this.statsUrl = this.page.url();
  expect(this.statsUrl).toContain("/my-library/stats?");
});

When("I open the yearly stats address again in a fresh visit", async function (this: MyLibraryWorld) {
  this.page = await this.context.newPage();
  await this.page.goto(this.statsUrl);
});

When("I open a yearly stats address for {string}", async function (this: MyLibraryWorld, year: string) {
  await this.page.goto(`${this.appUrl}/my-library/stats?year=${goalYearText(year)}`);
});

Then("I see my books finished as {string}", async function (this: MyLibraryWorld, count: string) {
  await expect(this.page.locator(".stats-finished-count")).toHaveText(count);
});

Then("I see my pages finished as {string}", async function (this: MyLibraryWorld, count: string) {
  await expect(this.page.locator(".stats-finished-pages")).toHaveText(count);
});

Then("I see my average rating as {string}", async function (this: MyLibraryWorld, rating: string) {
  await expect(this.page.locator(".stats-rating")).toHaveText(rating);
});

Then("I see no rated books in my stats", async function (this: MyLibraryWorld) {
  await expect(this.page.locator(".stats-rating")).toHaveText("No rated books");
});

Then(
  "I see my did-not-finish summary with {string} abandements and {string} pages read before stopping",
  async function (this: MyLibraryWorld, reads: string, pages: string) {
    await expect(this.page.locator(".stats-dnf-count")).toHaveText(reads);
    await expect(this.page.locator(".stats-dnf-pages")).toHaveText(pages);
  },
);

Then("I see an empty stats state for {string}", async function (this: MyLibraryWorld, year: string) {
  await expect(this.page.locator(".stats-empty")).toContainText(
    `No reads recorded for ${goalYearText(year)} yet`,
  );
});

// The stats page reports aggregate yearly figures, so a scenario asserting
// absolute figures first clears the signed-in reader's recorded reads inside
// the years it checks. Test-fixture access only — every behavioral step still
// drives the real app boundary.
Given("I have no recorded reads in {string}", async function (this: MyLibraryWorld, year: string) {
  const text = goalYearText(year);
  const start = new Date(Number(text), 0, 1);
  const end = new Date(Number(text) + 1, 0, 1);
  const user = await fixturePrisma.user.findUnique({ where: { email: this.signedInEmail } });
  expect(user, "the scenario must sign in before clearing recorded reads").not.toBeNull();
  await fixturePrisma.readSession.deleteMany({
    where: {
      userId: user!.id,
      OR: [
        { status: "FINISHED", finishedAt: { gte: start, lt: end } },
        { status: "DNF", abandonedAt: { gte: start, lt: end } },
      ],
    },
  });
});

When(
  "I have a did-not-finish read of the book in {string}",
  async function (this: MyLibraryWorld, year: string) {
    const isbn13 = this.page.url().split("/books/")[1];
    const abandonedAt = new Date(Number(goalYearText(year)), 5, 15);
    const entry = await fixturePrisma.shelfEntry.findFirst({ where: { isbn13 } });
    if (!entry) {
      throw new Error("The book must be on the shelf before an earlier read is recorded.");
    }
    await fixturePrisma.readSession.create({
      data: {
        userId: entry.userId,
        isbn13,
        status: "DNF",
        stoppedAt: 40,
        stoppedReason: "Fixture abandonment",
        abandonedAt,
      },
    });
    await fixturePrisma.shelfEntry.update({
      where: { userId_isbn13: { userId: entry.userId, isbn13 } },
      data: { status: "DNF", stoppedAt: 40, stoppedReason: "Fixture abandonment" },
    });
  },
);

When("I start reading again the did-not-finish book", async function (this: MyLibraryWorld) {
  // Reload so the mirrored did-not-finish state is picked up before resuming.
  await this.page.reload();
  await expect(this.page.locator(".shelf-status")).toBeVisible();
  await this.page.getByRole("button", { name: "Start Reading Again" }).click();
  await expect(this.page.locator(".shelf-status-value")).toHaveText("Reading");
  // Let the read-history reload settle so the next step acts on a stable list.
  await this.page.waitForLoadState("networkidle");
});

Then("I see a did-not-finish read in my history", async function (this: MyLibraryWorld) {
  await expect(
    this.page.locator(".read-history-item").filter({ hasText: "Stopped at" }).first(),
  ).toBeVisible();
});
