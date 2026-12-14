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
