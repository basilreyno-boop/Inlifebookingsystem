import { expect, test, type Page } from "@playwright/test";

/**
 * End-to-end coverage of the paths that matter most: a client booking a real
 * slot, the agent seeing and confirming it, the slot disappearing from
 * availability, and an application moving through its workflow.
 *
 * Runs against seeded data (see prisma/seed.ts) on a freshly reset database.
 */

const PASSWORD = "Password123";

const CLIENT = "jenny.lim@example.com";
const AGENT = "marco.reyes@inlife.example";
const ADMIN = "admin@inlife.example";

async function signIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
}

async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
}

/** The app's own success banner (Next renders a role="alert" route announcer too). */
function successMessage(page: Page) {
  return page.locator('[role="status"]').first();
}

function errorMessage(page: Page) {
  return page.locator('p[role="alert"]').first();
}

/** Select an <option> by partial text, which `selectOption` cannot do directly. */
async function selectByText(page: Page, label: string, optionText: string) {
  const select = page.getByLabel(label);
  const value = await select.locator("option", { hasText: optionText }).first().getAttribute("value");
  if (!value) throw new Error(`No option matching "${optionText}" in "${label}"`);
  await select.selectOption(value);
}

/**
 * Book the first free slot and return the new booking's reference. Tests share
 * one database, so each acts on the booking it created rather than on whatever
 * happens to sit at the top of a list.
 */
async function bookFirstSlot(page: Page, productName: string, agentName: string) {
  const slots = await openSlotPicker(page, productName, agentName);
  const slotCountBefore = await slots.count();
  await slots.first().click();
  await page.getByRole("button", { name: "Confirm booking" }).click();

  const message = await successMessage(page).textContent();
  const reference = message?.match(/APT-[A-Z0-9]+/)?.[0];
  if (!reference) throw new Error(`No booking reference in "${message}"`);

  return { reference, slotCountBefore };
}

/** Remove every weekly window currently shown on the availability screen. */
async function clearWeeklyHours(page: Page) {
  const removeButtons = page.getByRole("button", { name: /^Remove / });
  for (let remaining = await removeButtons.count(); remaining > 0; remaining -= 1) {
    await removeButtons.first().click();
  }
}

/** Walk the wizard as far as the slot grid and return the first free slot. */
async function openSlotPicker(page: Page, productName: string, agentName: string) {
  await page.goto("/book");
  await page.getByRole("button", { name: new RegExp(productName) }).click();
  await page.getByRole("button", { name: new RegExp(agentName) }).click();

  const slots = page.locator("button.slot");
  await expect(slots.first()).toBeVisible({ timeout: 15_000 });
  return slots;
}

test.describe("authentication", () => {
  test("rejects a wrong password without revealing which field was wrong", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(CLIENT);
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(errorMessage(page)).toContainText("not recognised");
  });

  test("sends each role to its own home screen", async ({ page }) => {
    await signIn(page, ADMIN);
    await expect(page).toHaveURL(/\/admin/);
    await expect(page.getByRole("heading", { name: "Agency overview" })).toBeVisible();
    await signOut(page);

    await signIn(page, AGENT);
    await expect(page).toHaveURL(/\/schedule/);
    await signOut(page);

    await signIn(page, CLIENT);
    await expect(page).toHaveURL(/\/appointments/);
  });

  test("keeps signed-out visitors away from client data", async ({ page }) => {
    await page.goto("/applications");
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("booking a consultation", () => {
  test("a client can book a slot, and that slot is then gone", async ({ page }) => {
    await signIn(page, CLIENT);

    const slots = await openSlotPicker(page, "LifeSecure Term Plan", "Marco Reyes");
    const chosen = await slots.first().textContent();
    const slotCountBefore = await slots.count();
    await slots.first().click();

    await page.getByLabel("How would you like to meet?").selectOption("VIDEO");
    await page
      .getByLabel("Anything your agent should know?")
      .fill("Comparing 15 and 20 year terms.");
    await page.getByRole("button", { name: "Confirm booking" }).click();

    await expect(successMessage(page)).toContainText("Booking APT-");

    // The picker refreshes after a booking. The chosen time goes, and so does
    // anything that now falls inside the agent's buffer around it, so this
    // asserts the direction rather than an exact count.
    expect(chosen).toBeTruthy();
    await expect
      .poll(async () => page.locator("button.slot").count())
      .toBeLessThan(slotCountBefore);

    // And it shows up as pending on the client's list.
    await page.goto("/appointments");
    await expect(page.getByText("LifeSecure Term Plan").first()).toBeVisible();
    await expect(page.getByText("Pending").first()).toBeVisible();
  });

  test("a client can cancel, which frees the slot again", async ({ page }) => {
    await signIn(page, CLIENT);

    const { reference, slotCountBefore } = await bookFirstSlot(
      page,
      "LifeSecure Term Plan",
      "Marco Reyes",
    );

    await page.goto("/appointments");
    await page.getByRole("link", { name: new RegExp(reference) }).click();

    await page.getByRole("button", { name: "Cancel booking" }).click();
    await page.getByLabel("Reason (optional)").fill("Something came up");
    await page.getByRole("button", { name: "Yes, cancel it" }).click();

    // The cancel panel disappears once the booking is cancelled, so the
    // durable signal is the banner on the booking itself.
    await expect(page.getByText(/^Cancelled /)).toBeVisible();

    // Releasing the time puts exactly those slots back on offer.
    const reopened = await openSlotPicker(page, "LifeSecure Term Plan", "Marco Reyes");
    await expect(reopened).toHaveCount(slotCountBefore);
  });
});

test.describe("agent workflow", () => {
  test("an agent confirms a pending booking and records notes", async ({ page }) => {
    // A client books first so there is something waiting.
    await signIn(page, CLIENT);
    const { reference } = await bookFirstSlot(page, "LifeSecure Term Plan", "Marco Reyes");
    await signOut(page);

    await signIn(page, AGENT);
    await expect(page.getByRole("heading", { name: /Waiting on you/ })).toBeVisible();

    await page.goto("/appointments");
    await page.getByRole("link", { name: new RegExp(reference) }).click();

    await page.getByRole("button", { name: "Confirm booking" }).click();
    await expect(page.getByText(/marked confirmed/)).toBeVisible();

    await page
      .getByPlaceholder("What was discussed, what to follow up on…")
      .fill("Client leaning towards the 20-year term.");
    await page.getByRole("button", { name: "Save notes" }).click();
    await expect(page.getByText("Notes saved.")).toBeVisible();
  });

  test("an agent cannot book onto another agent's calendar", async ({ page }) => {
    await signIn(page, AGENT);
    await page.goto("/book");
    await page.getByRole("button", { name: /LifeSecure Term Plan/ }).click();

    // Only their own name is offered, even though other agents sell this product.
    await expect(page.getByRole("button", { name: /Marco Reyes/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Aileen Santos/ })).toHaveCount(0);
  });

  test("editing weekly hours changes what clients can book", async ({ page }) => {
    // Uses Dennis, whose products no other test books, and puts his hours back
    // afterwards so the suite can be re-run against the same database.
    const AGENT_HOURS = [
      { weekday: 1, start: "08:00", end: "16:00" },
      { weekday: 3, start: "08:00", end: "16:00" },
      { weekday: 4, start: "08:00", end: "16:00" },
    ];

    await signIn(page, "dennis.cruz@inlife.example");
    await page.goto("/availability");

    await clearWeeklyHours(page);
    await page.getByRole("button", { name: "Save hours" }).click();
    await expect(page.getByText(/Schedule cleared/)).toBeVisible();

    // With no working hours the agent drops out of the client-facing picker.
    await signOut(page);
    await signIn(page, CLIENT);
    await page.goto("/book");
    await page.getByRole("button", { name: /Horizon Retirement Income/ }).click();
    await expect(page.getByRole("button", { name: /Dennis Cruz/ })).toHaveCount(0);

    // Restore the seeded schedule and confirm bookings open up again.
    await signOut(page);
    await signIn(page, "dennis.cruz@inlife.example");
    await page.goto("/availability");

    for (const [index, window] of AGENT_HOURS.entries()) {
      await page.getByRole("button", { name: "Add a window" }).click();
      const row = page.locator('li:has(select[name="weekday"])').nth(index);
      await row.locator('select[name="weekday"]').selectOption(String(window.weekday));
      await row.locator('input[name="startTime"]').fill(window.start);
      await row.locator('input[name="endTime"]').fill(window.end);
    }

    await page.getByRole("button", { name: "Save hours" }).click();
    await expect(page.getByText(/Schedule saved with 3 windows/)).toBeVisible();

    await signOut(page);
    await signIn(page, CLIENT);
    const slots = await openSlotPicker(page, "Horizon Retirement Income", "Dennis Cruz");
    await expect(slots.first()).toBeVisible();
  });
});

test.describe("applications", () => {
  test("an agent files an application and drives it to approved", async ({ page }) => {
    await signIn(page, AGENT);
    await page.goto("/applications/new");

    await selectByText(page, "Client", "Grace Tan");
    await selectByText(page, "Product", "LifeSecure Term Plan");
    await page.getByLabel("Coverage amount").fill("1500000");
    await page.getByLabel("Premium").fill("2100");
    await page.getByLabel("Payment frequency").selectOption("MONTHLY");
    await page.getByLabel("Beneficiaries").fill("Daughter — Chloe Tan (100%)");

    await page.getByRole("button", { name: "Create application" }).click();
    await expect(successMessage(page)).toContainText("Application APP-");

    await page.goto("/applications?status=DRAFT");
    await page.getByRole("link", { name: /^APP-/ }).first().click();

    await page.getByRole("button", { name: "Submit for underwriting" }).click();
    await expect(successMessage(page)).toContainText("submitted");

    await page.getByRole("button", { name: "Move to review" }).click();
    await expect(successMessage(page)).toContainText("under review");

    await page.getByRole("button", { name: "Approve" }).click();
    await expect(successMessage(page)).toContainText("approved");

    // An approved application is terminal and its history is complete.
    await expect(page.getByText("no further changes are possible")).toBeVisible();
    await expect(page.getByText("Approved", { exact: true }).first()).toBeVisible();
  });

  test("coverage outside a product's limits is rejected", async ({ page }) => {
    await signIn(page, AGENT);
    await page.goto("/applications/new");

    await selectByText(page, "Client", "Grace Tan");
    await selectByText(page, "Product", "LifeSecure Term Plan");
    // The seeded minimum for this product is ₱250,000.
    await page.getByLabel("Coverage amount").fill("1000");
    await page.getByLabel("Premium").fill("100");

    await page.getByRole("button", { name: "Create application" }).click();
    await expect(errorMessage(page)).toContainText("below this product's minimum");
  });

  test("a client can see their application but not underwrite it", async ({ page }) => {
    await signIn(page, CLIENT);
    await page.goto("/applications");

    await page.getByRole("link", { name: /^APP-/ }).first().click();

    // Withdrawing is theirs; approving and declining are not.
    await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Decline" })).toHaveCount(0);
  });
});

test.describe("admin", () => {
  test("an admin can add a product and retire it", async ({ page }) => {
    await signIn(page, ADMIN);
    await page.goto("/admin/products");

    const code = `TEST-${Date.now().toString(36).toUpperCase()}`;
    const name = `Test Protection Plan ${code}`;

    await page.getByLabel("Code").fill(code);
    await page.getByLabel("Name").fill(name);
    await page.getByLabel("Description").fill("A plan created by the end-to-end suite.");
    await page.getByLabel("Minimum coverage").fill("100000");
    await page.getByLabel("Maximum coverage").fill("500000");

    await page.getByRole("button", { name: "Add product" }).click();
    await expect(successMessage(page)).toContainText(`${name} added`);

    const row = page.getByRole("row", { name: new RegExp(code) });
    await row.getByRole("button", { name: "Retire" }).click();

    await expect(row.getByText("Retired")).toBeVisible();
    await expect(row.getByRole("button", { name: "Reinstate" })).toBeVisible();
  });

  test("a duplicate product code is refused", async ({ page }) => {
    await signIn(page, ADMIN);
    await page.goto("/admin/products");

    await page.getByLabel("Code").fill("LIFE-SECURE");
    await page.getByLabel("Name").fill("Clashing Plan");
    await page.getByLabel("Description").fill("Should not be accepted.");
    await page.getByLabel("Minimum coverage").fill("0");
    await page.getByLabel("Maximum coverage").fill("0");

    await page.getByRole("button", { name: "Add product" }).click();
    await expect(errorMessage(page)).toContainText("already uses that code");
  });

  test("an admin cannot deactivate their own account", async ({ page }) => {
    await signIn(page, ADMIN);
    await page.goto("/admin/users");

    const ownRow = page.getByRole("row", { name: /admin@inlife.example/ });
    await expect(ownRow.getByRole("button", { name: "Deactivate" })).toBeDisabled();
  });
});
