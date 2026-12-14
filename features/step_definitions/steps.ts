import { Given, Then, When } from "@cucumber/cucumber";
import { expect } from "@playwright/test";
import type { MyLibraryWorld } from "../support/world.js";

const READER_EMAIL = "reader1@mylibrary.local";
const READER_PASSWORD = "password123";

async function signIn(world: MyLibraryWorld, email: string, password: string) {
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
