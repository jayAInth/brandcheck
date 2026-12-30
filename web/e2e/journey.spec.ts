import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 4962);
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
const GUIDE =
  "How we write. No sentence has more than twelve words. We never say cheap. Thank you.";
const LONG =
  "Wir haben am Sonntag und am Montag für alle Gäste aus der Stadt und dem Umland geöffnet.";

const text = (page: Page) => page.getByLabel("Text", { exact: true });
const marks = (page: Page) => page.locator(".ink mark");
const small = (page: Page) => page.viewportSize()!.width < 900;

async function go(page: Page, path: string) {
  await page.goto(path);
  // The set-up is read from the browser storage after the page is there.
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator("main [aria-busy]")).toHaveCount(0);
  await page.waitForLoadState("networkidle");
}
/** On a phone the pages are in a drawer. */
async function nav(page: Page, name: string) {
  if (page.viewportSize()!.width < 1024) await button(page, "Open the menu").click();
  await page.getByRole("navigation").filter({ visible: true }).getByRole("link", { name }).click();
}
/** The rules are beside the text, or in a sheet from below. */
async function showRules(page: Page) {
  if (!(await button(page, "Check text").isVisible())) {
    await button(page, "Rules").first().click();
  }
}
/** On a phone the sheet covers the text, so it is closed before writing. */
async function write(page: Page, value: string) {
  if (await page.getByRole("dialog").isVisible()) await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await text(page).fill(value);
}
/** The suggestions are beside the text, or in the same sheet. */
async function showSuggestions(page: Page) {
  if (small(page)) await page.locator(".dock button").first().click();
}
async function openExample(page: Page) {
  await go(page, "/examples");
  await button(page, "Open the example franchise").click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.getByText("7 locations have something that must be fixed.")).toBeVisible();
}

async function noSidewaysScroll(page: Page) {
  const [content, window] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    innerWidth,
  ]);
  expect(content).toBeLessThanOrEqual(window!);
}
async function accessible(page: Page, where: string) {
  await noSidewaysScroll(page);
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${where}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
}

test.describe("one text", () => {
  test("own words and own rules, without any set-up", async ({ page }) => {
    await go(page, "/");
    await write(page, "Unser Rad ist gratis. Die wendel-box auch.");
    await showRules(page);
    await page.getByLabel("Words to avoid").fill("gratis");
    // The lines under the words are there while somebody types.
    await expect(marks(page)).toHaveText([/gratis/]);
    await page.getByLabel("Names, spelled right").fill("WendelBox");
    await button(page, "Check text").click();
    await expect(page.getByRole("heading", { name: "2 things to look at" })).toBeFocused();
    await expect(marks(page)).toHaveText([/gratis/, /wendel-box/]);

    // The open card belongs to the highlighted words. This one has no ready-made fix.
    await expect(page.locator("mark.active")).toHaveText("gratis");
    await expect(page.locator(".card.open")).toContainText("We do not use these words.");
    await expect(button(page, "Edit in the text")).toBeVisible();
    await button(page, /wendel-box/).click();
    await expect(page.locator("mark.active")).toHaveText("wendel-box");
    await button(page, "Accept").click();
    await expect(text(page)).toHaveValue(/Die WendelBox auch/);
    await expect(page.getByRole("heading", { name: "1 thing to look at" })).toBeVisible();
    await button(page, "Undo").click();
    await expect(text(page)).toHaveValue(/Die wendel-box auch/);
    await button(page, /wendel-box/).click();
    await button(page, "Accept").click();

    await button(page, "Dismiss").click();
    await expect(page.getByRole("heading", { name: "Nothing left to look at" })).toBeVisible();
    await expect(marks(page)).toHaveCount(0);
    await button(page, "Show again").click();
    await expect(marks(page)).toHaveText([/gratis/]);
    await page.reload();
    await expect(text(page)).toHaveValue(/WendelBox/);
    await expect(marks(page)).toHaveText([/gratis/]);
  });

  test("the cursor in marked words opens their card", async ({ page }) => {
    await go(page, "/?example=w05");
    await expect(marks(page)).toHaveText([/Wendel-Box/, /Reichweite/]);
    await marks(page).nth(1).scrollIntoViewIfNeeded();
    const box = (await marks(page).nth(1).boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator(".card.open")).toContainText("Required note");
    await expect(page.locator("mark.active")).toHaveText("Reichweite");
  });

  test("says what is missing, next to the field", async ({ page }) => {
    await go(page, "/");
    await showRules(page);
    await button(page, "Check text").click();
    await expect(page.getByText("Paste a text first.")).toBeVisible();
    await expect(text(page)).toBeFocused();
    await write(page, "x ".repeat(10_001));
    await showRules(page);
    await button(page, "Check text").click();
    await expect(page.getByText(/This text has 20001 characters/)).toBeVisible();
    await write(page, "Hallo");
    await showRules(page);
    await page.getByLabel("Most words in a sentence").fill("");
    await button(page, "Check text").click();
    await expect(page.getByText("Fill in at least one of these fields.")).toBeVisible();
    await page.getByLabel("Most words in a sentence").fill("two");
    await button(page, "Check text").click();
    await expect(page.getByText("Enter a number from 3.")).toBeVisible();
  });

  test("a clean text gets a clean answer that says what was not checked", async ({ page }) => {
    await openExample(page);
    await nav(page, "Quick check");
    await write(page, "Wir haben heute geöffnet.");
    await showRules(page);
    await button(page, "Check text").click();
    await expect(
      page.getByRole("heading", { name: "No problems found in this text" }),
    ).toBeVisible();
    await expect(page.getByText("The tone was not checked.")).toBeVisible();
    await button(page, "Check the tone").click();
    await expect(page.getByText("The tone was checked by an AI service.")).toBeVisible();
  });

  test("tone is read, unproven remarks are left out, and remarks follow edits", async ({
    page,
  }) => {
    await go(page, "/");
    await write(page, "Du fährst Auto? Peinlich ist das.");
    await showRules(page);
    await page.getByLabel(/^Tone/).fill("Do not mock people for what they drive.");
    await button(page, "Check text").click();
    await expect(page.getByText("For a person to confirm")).toBeVisible();
    await expect(page.locator(".card ins")).toHaveText("Du bist willkommen.");
    await expect(page.getByText(/1 remark was left out/)).toBeVisible();
    await write(page, "Hallo. Du fährst Auto? Peinlich ist das.");
    await expect(marks(page)).toHaveText(["Peinlich ist das."]);
    await showSuggestions(page);
    await expect(page.getByText(/You changed the text after its tone was read/)).toBeVisible();
    await button(page, "Accept").click();
    await expect(text(page)).toHaveValue("Hallo. Du fährst Auto? Du bist willkommen.");
    await expect(marks(page)).toHaveCount(0);
  });

  test("a tone check can be stopped, and a failed one keeps the text", async ({ page }) => {
    await go(page, "/");
    await write(page, "SLOW und gratis");
    await showRules(page);
    await page.getByLabel("Words to avoid").fill("gratis");
    await page.getByLabel(/^Tone/).fill("Do not mock people for what they drive.");
    let sent = 0;
    page.on("request", (r) => (sent += Number(r.method() === "POST")));
    await button(page, "Check text").dblclick();
    // The exact rules do not wait for the service.
    await expect(marks(page)).toHaveText([/gratis/]);
    await button(page, "Stop").click();
    await expect(page.getByText("Stopped. The tone was not checked.")).toBeVisible();
    expect(sent).toBe(1);
    await write(page, "BROKEN und gratis");
    await showSuggestions(page);
    await button(page, "Check the tone").click();
    await expect(page.getByText(/The AI service did not answer/)).toBeVisible();
    await expect(text(page)).toHaveValue("BROKEN und gratis");
  });

  test("an example opens at once, with saved answers", async ({ page }) => {
    await go(page, "/");
    let sent = 0;
    page.on("request", (r) => (sent += Number(r.method() === "POST")));
    await button(page, /a promise nobody can keep/).click();
    await expect(marks(page)).toHaveCount(2);
    if (small(page)) await button(page, "2 things to look at").click();
    await expect(page.getByText(/Example\. Wendelrad and its rules are made up/)).toBeVisible();
    await expect(page.getByText("For a person to confirm")).toBeVisible();
    await go(page, "/?example=w08");
    if (small(page)) await button(page, /thing to look at/).click();
    await expect(page.getByText(/saved answer from/)).toBeVisible();
    if (small(page)) await button(page, "Close").click();
    await button(page, "New text").click();
    await expect(text(page)).toHaveValue("");
    await expect(text(page)).toBeFocused();
    expect(sent).toBe(0);
  });
});

test("from nothing to a list of what to fix, with files", async ({ page }) => {
  test.setTimeout(90_000);
  const phone = small(page);
  await go(page, "/overview");
  await expect(page.getByText("Nothing was checked yet")).toBeVisible();
  await page.getByRole("link", { name: "Start with the rules" }).click();

  // Rules: by hand, with the test box under the form.
  await page.getByLabel("Company or brand").fill("Kaffee Krone");
  await button(page, /^Words to avoid/).click();
  await button(page, "Save rule").click();
  await expect(page.getByText("Enter at least one word.")).toBeVisible();
  await page.getByLabel("Word to avoid 1").fill("gratis");
  await page.getByLabel("Write instead 1").fill("ohne Aufpreis");
  await page.getByLabel("Text to try").fill("Heute gratis!");
  await expect(page.locator(".test mark")).toHaveText([/gratis/]);
  await button(page, "Save rule").click();
  const add = async (name: RegExp) => {
    await button(page, "New rule").click();
    await page.getByRole("menuitem", { name }).click();
  };
  await add(/^Sentence length/);
  await page.getByLabel("Most words in one sentence").fill("12");
  await page.getByLabel(/may get an exception/).check();
  await button(page, "Save rule").click();
  await add(/^Contact details/);
  await button(page, "Save rule").click();
  await add(/^Tone/);
  await page.getByLabel(/How should it sound/).fill("Do not mock people for what they drive.");
  await button(page, "Save rule").click();

  // Offers.
  await add(/^Offers and prices/);
  await page.getByLabel("Name of the offer").fill("Winterkaffee");
  await page.getByLabel("Price in euros").fill("vier");
  await button(page, "Add to the list").click();
  await expect(page.getByText(/Write numbers such as 89/)).toBeVisible();
  await page.getByLabel("Price in euros").fill("4,90");
  await page.getByLabel("First day").fill("2026-11-01");
  await page.getByLabel(/Last day/).fill("2026-11-15");
  await button(page, "Add to the list").click();
  await button(page, "Save rule").click();
  await expect(page.locator(".rule-list li")).toHaveCount(5);
  await page.getByRole("link", { name: "Next: locations" }).click();

  // Locations: pasted from a spreadsheet, then one more by hand.
  await button(page, "Paste from a spreadsheet").click();
  await page
    .getByLabel("Rows from your spreadsheet")
    .fill(
      "Filiale\tTelefon\tOrt\nMitte\t040 5550100\tHamburg\nHafen\t040 5550200\tHamburg\n\t040 1\tKiel",
    );
  await button(page, "Match the columns").click();
  await expect(page.getByText("1 row cannot be used")).toBeVisible();
  await button(page, "Add 2 locations").click();
  await expect(page.locator(".places .row-name")).toHaveText(["Hafen", "Mitte"]);
  await button(page, "New location").click();
  const name = page.getByLabel("Name", { exact: true });
  await name.fill("Hafen");
  await name.press("Enter");
  await expect(page.getByText("This name is in the list already.")).toBeVisible();
  await name.fill("Dom");
  await name.press("Enter");
  await button(page, "Close").last().click();
  await expect(page.locator(".places .row-name")).toHaveText(["Dom", "Hafen", "Mitte"]);

  // An exception, only for a rule that allows one.
  await button(page, "Add an exception").click();
  await page.getByLabel("Location", { exact: true }).selectOption({ label: "Hafen" });
  await page.getByLabel("Most words in a sentence").fill("9");
  await button(page, "Save exception").click();
  await expect(page.getByText("Enter a number above 12.")).toBeVisible();
  await page.getByLabel("Most words in a sentence").fill("30");
  await page.getByLabel("Reason").fill("Long opening hours");
  await page.getByLabel("Approved by").fill("Kim");
  await button(page, "Save exception").click();
  await expect(page.getByText("Long opening hours Approved by Kim.")).toBeVisible();
  await page.getByRole("link", { name: "Next: texts" }).click();

  // Texts: one by hand, the rest from a file saved by Excel on Windows.
  await button(page, "New text").click();
  await text(page).fill("Kaffee gratis. Ruf an: 040 5550199");
  await page.getByLabel("Location", { exact: true }).selectOption({ label: "Mitte" });
  await page.getByLabel("Day", { exact: true }).fill("2026-11-20");
  await button(page, "Add text").click();
  await expect(page.getByText("The text was added.")).toBeVisible();
  await button(page, "Import").click();
  const rows = [
    "Beitrag;Standort;Datum;Kanal",
    `${LONG};Hafen;12.11.2026;Website`,
    `${LONG};Mitte;12.11.2026;Website`,
    "Winterkaffee für 5,90 €.;Mitte;12.11.2026;Instagram",
    "Peinlich, dein Auto.;Neustadt;12.11.2026;Instagram",
    "ohne Tag;Mitte;31.02.2026;Instagram",
  ].join("\r\n");
  const bytes = Buffer.from(rows.replaceAll("€", "\u0080"), "latin1");
  await page
    .getByLabel("CSV file")
    .setInputFiles({ name: "posts.csv", mimeType: "text/csv", buffer: bytes });
  await expect(page.getByText(/added with it: Neustadt/)).toBeVisible();
  await expect(page.getByText("1 row cannot be used")).toBeVisible();
  await button(page, "Add 4 texts").click();
  await expect(page.locator(".row-text")).toHaveCount(5);
  await page.getByRole("link", { name: "See what to fix" }).click();

  // Overview: groups, then a tone check that says first what it sends.
  await expect(page.locator(".group.fix .row-name")).toHaveText(["Mitte"]);
  await expect(page.locator(".group.nothing .row-name")).toHaveText(["Dom"]);
  await expect(page.getByText(/This sends 5 texts and your tone rules/)).toBeVisible();
  const request = page.waitForRequest((r) => r.url().endsWith("/api/tone"));
  await button(page, "Check the tone of 5 texts").click();
  const sent = (await request).postData()!;
  for (const name of ["Mitte", "Hafen", "Neustadt", "Kaffee Krone"])
    expect(sent).not.toContain(name);
  await expect(page.getByText("5 of 5 texts read.")).toBeVisible();
  await expect(page.getByText(/1 remark was left out/)).toBeVisible();
  await expect(page.locator(".group.look .row-name")).toHaveText(["Neustadt"]);

  // One location: decide, take back, dispute with a reason, write to it.
  await page.getByRole("link", { name: "Mitte" }).click();
  await expect(page.locator(".detail h2")).toBeFocused();
  await expect(page.locator(".detail h2")).toHaveText("Mitte");
  const draft = page.getByLabel("Draft message");
  const tab = (name: string) => button(page, new RegExp(`^${name}`)).click();
  const phoneNumber = page.locator(".finding").filter({ hasText: "040 5550199" });
  await tab("Message");
  await expect(draft).toHaveValue(/„040 5550199“/);
  await tab("Findings");
  await phoneNumber.getByRole("button", { name: "Fixed" }).click();
  await tab("Message");
  await expect(draft).not.toHaveValue(/„040 5550199“/);
  await tab("Findings");
  await phoneNumber.getByRole("button", { name: "Take back" }).click();
  await phoneNumber.getByRole("button", { name: "More answers" }).click();
  await page.getByRole("menuitem", { name: /^Dispute/ }).click();
  await page.getByLabel(/Reason/).fill("New number");
  await button(page, "Save").click();
  await expect(phoneNumber.getByText("Disputed: New number")).toBeVisible();
  await tab("Message");
  await page.getByLabel("Language of the message").selectOption("en");
  await expect(draft).toHaveValue(/^Subject: Please review, Mitte/);
  await page.reload();
  await expect(page.getByText("Disputed: New number")).toBeVisible();
  await page.getByRole("link", { name: "Overview" }).filter({ visible: true }).last().click();
  await expect(page.locator(".group.fix")).toBeVisible();
  await page.goBack();
  await expect(page.locator(".detail h2")).toHaveText("Mitte");

  // The report, and everything as one file that opens again.
  await go(page, "/report");
  const csv = page.waitForEvent("download");
  await button(page, "Download as CSV").click();
  const table = readFileSync(await (await csv).path(), "utf8");
  expect(table).toContain("Dom,Nothing checked");
  expect(table).toContain(",Disputed,");
  const saved = page.waitForEvent("download");
  if (phone) await button(page, "Open the menu").click();
  await button(page, "Kaffee Krone").click();
  await page.getByRole("menuitem", { name: "Save set-up as a file" }).click();
  const file = await saved;
  expect(file.suggestedFilename()).toBe("brandcheck-kaffee-krone.json");
  const path = await file.path();
  await go(page, "/privacy");
  await button(page, "Delete everything in this browser").click();
  await button(page, "Delete").click();
  await expect(page.getByText("Deleted.")).toBeVisible();
  await go(page, "/overview");
  await expect(page.getByText("Nothing was checked yet")).toBeVisible();
  const input = page.getByLabel("Set-up file");
  await input.setInputFiles({
    name: "x.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"brand":1}'),
  });
  await expect(page.getByText("Nothing was changed.")).toBeVisible();
  await button(page, "Close").click();
  await input.setInputFiles(path);
  await expect(page.getByRole("heading", { name: "Rules", exact: true })).toBeVisible();
  await go(page, "/overview#mitte");
  await expect(page.getByText("Disputed: New number")).toBeVisible();
});

test("rules from a guide wait for a person", async ({ page }) => {
  await go(page, "/rules");
  await button(page, "From a guide").click();
  const field = page.getByLabel(/^Your guide/);
  await field.fill("Hello");
  await button(page, "Draft rules").click();
  await expect(page.getByText("Paste at least a few sentences of your guide.")).toBeVisible();
  await field.fill("Our logo is blue and has a lot of space around it, always and everywhere.");
  await button(page, "Draft rules").click();
  await expect(page.getByText(/No rule about wording was found/)).toBeVisible();
  await field.fill(GUIDE);
  await button(page, "Draft rules").click();
  await expect(page.getByRole("heading", { name: "2 drafts from your guide" })).toBeVisible();
  await expect(page.getByText("We never say cheap.")).toBeVisible();
  const tryIt = async (then: () => Promise<void>) => {
    const box = page.getByLabel("Text to try");
    if (!(await box.isVisible())) await button(page, "Try your rules").click();
    await box.fill("This is cheap.");
    await then();
    if (small(page)) await button(page, "Close").click();
  };
  await tryIt(() => expect(page.getByText("Nothing found")).toBeVisible());
  await page
    .locator(".drafts li")
    .filter({ hasText: "cheap" })
    .getByRole("button", { name: "Accept" })
    .click();
  await tryIt(() => expect(page.locator(".test mark")).toHaveText([/cheap/]));
  await button(page, "Reject").click();
  await expect(page.getByText("The rule was removed.")).toBeVisible();
  await button(page, "Undo").click();
  await expect(page.getByRole("heading", { name: "1 draft from your guide" })).toBeVisible();
});

test("the example does not touch your own set-up", async ({ page }) => {
  await go(page, "/rules");
  await button(page, "Start with five common rules").click();
  await expect(page.locator(".rule-list li")).toHaveCount(5);
  await openExample(page);
  await nav(page, "Rules");
  await expect(page.locator(".rule-list li")).toHaveCount(17);
  await button(page, "Use my own").click();
  await expect(page.locator(".rule-list li")).toHaveCount(5);
});

test("a location shows nothing about the others", async ({ page }) => {
  await openExample(page);
  await page.getByRole("link", { name: "Wendelrad Kiel" }).click();
  const detail = page.locator("main .desk");
  await expect(detail.locator(".detail h2")).toHaveText("Wendelrad Kiel");
  for (const other of ["Husum", "Flensburg", "Sylt", "Bremen", "Altona"]) {
    await expect(detail).not.toContainText(`Wendelrad ${other}`);
  }
  await button(page, "Next location").click();
  await expect(detail.locator(".detail h2")).toHaveText("Wendelrad Lüneburg");
});

test("filters narrow the lists, and say so", async ({ page }) => {
  await openExample(page);
  const names = page.locator(".places-by-result .row-name");
  await expect(names).toHaveCount(12);
  await button(page, /^Fix first/)
    .first()
    .click();
  await expect(names).toHaveCount(7);
  if (small(page)) await button(page, "Summary").click();
  await button(page, /^Contact details/).click();
  if (small(page)) await button(page, "Close").click();
  await expect(names).toHaveText([/Flensburg/, /Kiel/, /Oldenburg/]);
  await button(page, "Remove the filter Rule").click();
  await button(page, "Remove the filter Result").click();
  await expect(names).toHaveCount(12);

  await nav(page, "Texts");
  await expect(page.locator(".row-text")).toHaveCount(175);
  await page.getByLabel("Find words").fill("herbst");
  await expect(page.locator(".row-text").first()).toContainText(/herbst/i);
  await page.locator(".row-text").first().click();
  await expect(page.getByRole("link", { name: /^Decide at the location/ })).toBeVisible();
});

test("everything by keyboard, from any page", async ({ page }) => {
  await openExample(page);
  await page.keyboard.press("ControlOrMeta+k");
  const search = page.getByPlaceholder("Search or do something");
  await expect(search).toBeFocused();
  await search.fill("husum");
  await page.keyboard.press("Enter");
  await expect(page.locator(".detail h2")).toHaveText("Wendelrad Husum");
  await page.keyboard.press("ControlOrMeta+k");
  await search.fill("sentence length");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Most words in one sentence")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.press("Escape");
  await expect(search).toHaveCount(0);
});

test("the appearance is remembered", async ({ page }) => {
  await go(page, "/");
  if (page.viewportSize()!.width < 1024) await button(page, "Open the menu").click();
  await button(page, "Appearance").click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const ground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(ground).toBe("rgb(11, 11, 12)");
});

test("German", async ({ page }) => {
  await openExample(page);
  if (small(page)) await button(page, "Open the menu").click();
  await button(page, "Language / Sprache").click();
  await page.getByRole("menuitemradio", { name: "Deutsch" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "de");
  if (small(page)) await button(page, "Schließen").click();
  await expect(page.getByText("7 Standorte haben etwas, das geändert werden muss.")).toBeVisible();
  await page.getByRole("link", { name: "Wendelrad Kiel" }).click();
  await expect(
    page.getByText("Im Standortverzeichnis steht", { exact: false }).first(),
  ).toBeVisible();
  await page.reload();
  await expect(button(page, "Nächster Standort")).toBeVisible();
});

test("limit reached: the rest keeps working", async ({ page }) => {
  await go(page, `http://localhost:${PORT + 1}/`);
  await write(page, "Alles gratis.");
  await showRules(page);
  await page.getByLabel("Words to avoid").fill("gratis");
  await page.getByLabel(/^Tone/).fill("Do not mock people for what they drive.");
  await button(page, "Check text").click();
  await expect(marks(page)).toHaveText([/gratis/]);
  // The other project may have used the one free request already.
  await expect(page.getByText(/checked by an AI service|today’s free requests/)).toBeVisible();
  await write(page, "Alles heute gratis.");
  await showSuggestions(page);
  await button(page, "Check the tone").click();
  await expect(page.getByText(/You have used today’s free requests/)).toBeVisible();
  await expect(page.getByText("0 requests left today.")).toBeVisible();
  await expect(marks(page)).toHaveText([/gratis/]);
});

test("tone switched off: one line, and everything else works", async ({ page }) => {
  await go(page, `http://localhost:${PORT + 2}/`);
  await write(page, "Alles gratis.");
  await showRules(page);
  await expect(page.getByText(/Tone checks are switched off/)).toBeVisible();
  await page.getByLabel("Words to avoid").fill("gratis");
  await page.getByLabel(/^Tone/).fill("Do not mock people for what they drive.");
  await button(page, "Check text").click();
  await expect(marks(page)).toHaveText([/gratis/]);
  await expect(page.getByText(/Tone checks are switched off/)).toBeVisible();
  await expect(button(page, "Check the tone")).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test(`accessible and without sideways scrolling, ${scheme}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    for (const path of ["/", "/overview", "/rules", "/locations", "/texts", "/nowhere"]) {
      await go(page, path);
      await accessible(page, path);
    }
    await go(page, "/?example=w05");
    await expect(marks(page)).toHaveCount(2);
    await accessible(page, "a text with remarks");
    if (small(page)) await button(page, "2 things to look at").click();
    await accessible(page, "a result");
    await openExample(page);
    const pages = [
      "/overview",
      "/overview#luebeck",
      "/rules",
      "/rules#add:offers",
      "/rules#add:guide",
      "/locations",
      "/locations#kiel",
      "/texts",
      "/texts#kiel-11-04",
      "/report",
      "/examples",
      "/how-it-works",
      "/privacy",
    ];
    for (const path of pages) {
      await go(page, "/privacy");
      await go(page, path);
      await accessible(page, `example ${path}`);
    }
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByPlaceholder("Search or do something")).toBeVisible();
    await accessible(page, "search");
    await page.keyboard.press("Escape");
    await go(page, "/texts");
    await button(page, "Import").click();
    await accessible(page, "import");
    await page.keyboard.press("Escape");
    await button(page, "New text").click();
    await accessible(page, "a new text");
  });
}
