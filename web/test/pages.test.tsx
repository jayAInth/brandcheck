import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it } from "vitest";
import { App } from "../src/App";
import { network } from "../src/data";

beforeEach(() => {
  localStorage.clear();
  window.location.hash = "#/";
  window.scrollTo = () => {};
});
afterEach(cleanup);

const row = (name: string) => screen.getByRole("row", { name: new RegExp(`^${name}`) });
const rows = () => screen.getAllByRole("row").length - 1;

async function go(hash: string) {
  window.location.hash = hash;
  await waitFor(() => expect(document.querySelector(".back, .lead")).toBeTruthy());
}

it("tells nothing checked, too little and nothing found apart", () => {
  render(<App />);
  expect(rows()).toBe(12);
  expect(within(row("Wendelrad Husum")).getByText("No violations found")).toBeTruthy();
  expect(within(row("Wendelrad Emden")).getByText("Not enough data")).toBeTruthy();
  expect(within(row("Wendelrad Wilhelmshaven")).getByText("Nothing checked")).toBeTruthy();
  expect(within(row("Wendelrad Lübeck")).getByText("No confirmed violations")).toBeTruthy();
  expect(within(row("Wendelrad Flensburg")).getByText("Fewer than before")).toBeTruthy();
});

it("filters by region, rule and state", async () => {
  render(<App />);
  await userEvent.selectOptions(screen.getByLabelText("Region"), "coast");
  expect(rows()).toBe(4);
  await userEvent.selectOptions(screen.getByLabelText("Finding"), "to_confirm");
  expect(rows()).toBe(1);
  await userEvent.selectOptions(screen.getByLabelText("Rule"), "contact-details");
  expect(screen.getByText("No location matches these filters.")).toBeTruthy();
});

it("lets the reader change the rule for the status", async () => {
  render(<App />);
  const least = screen.getByLabelText("Least number of texts");
  await userEvent.clear(least);
  await userEvent.type(least, "10");
  expect(within(row("Wendelrad Husum")).getByText("Not enough data")).toBeTruthy();
});

it("records a decision with name and reason, in this browser only", async () => {
  window.location.hash = "#/location/emden";
  const page = render(<App />);
  await userEvent.selectOptions(screen.getByLabelText("Decision"), "dispute");
  await userEvent.click(screen.getByRole("button", { name: "Record" }));
  expect(screen.queryByText(/Disputed by/)).toBeNull(); // name and reason are required
  await userEvent.type(screen.getByLabelText("Your name"), "Kim");
  await userEvent.type(screen.getByLabelText("Reason"), "A guest said it");
  await userEvent.click(screen.getByRole("button", { name: "Record" }));
  expect(screen.getByText("30 Nov 2026: Disputed by Kim. A guest said it")).toBeTruthy();

  page.unmount();
  render(<App />);
  expect(screen.getByText(/Disputed by Kim/)).toBeTruthy();
});

it("counts a model finding only after a person confirmed it", async () => {
  window.location.hash = "#/location/luebeck";
  render(<App />);
  const draft = () => screen.getByLabelText<HTMLTextAreaElement>("Draft message").value;
  expect(document.querySelector(".figures")!.textContent).toContain("0 of 8");
  expect(draft()).toContain("derzeit nichts offen");
  await userEvent.selectOptions(screen.getByLabelText("Decision"), "confirm");
  await userEvent.type(screen.getByLabelText("Your name"), "Kim");
  await userEvent.click(screen.getByRole("button", { name: "Record" }));
  expect(document.querySelector(".figures")!.textContent).toContain("1 of 8");
  expect(draft()).toContain("no-shaming");
});

it("shows only one location on its page", () => {
  window.location.hash = "#/location/kiel";
  render(<App />);
  const page = document.body.textContent!;
  for (const other of network.locations.filter((p) => p.id !== "kiel")) {
    expect(page).not.toContain(other.name);
    expect(page).not.toContain(other.emails[0]);
  }
});

it("checks a visitor's own file and says what it could not check", async () => {
  render(<App />);
  const file = (text: string | Uint8Array<ArrayBuffer>) =>
    new File([text], "posts.csv", { type: "text/csv" });
  const input = screen.getByLabelText("CSV file");
  await userEvent.upload(input, file("location,text\na,b"));
  expect((await screen.findByRole("alert")).textContent).toContain("missing: channel, date");
  await userEvent.upload(input, file(new Uint8Array([0x67, 0xfc, 0x6e])));
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("not UTF-8"));

  const good = [
    "location,channel,date,text",
    "my-shop,social,2026-11-02,Ein revolutionäres Lastenrad für dich",
    "my-shop,social,2026-11-03,Ruf an: 040 1234567",
    "my-shop,letter,2026-11-03,x",
  ].join("\n");
  await userEvent.upload(input, file(good));
  await screen.findByText(/Your file: posts.csv/);
  expect(rows()).toBe(1);
  expect(within(row("my-shop")).getByText("1 of 2", { exact: false })).toBeTruthy();
  expect(screen.getByText(/were not checked for locations without a record/)).toBeTruthy();
  expect(screen.getByText("1 row not checked")).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: "Back to the demo" }));
  expect(rows()).toBe(12);
});

it("has a results page and survives a wrong address", async () => {
  render(<App />);
  await go("#/results");
  expect(screen.getByRole("heading", { name: /network with 12 locations/ })).toBeTruthy();
  window.location.hash = "#/location/atlantis";
  await screen.findByText(/not in the current data/);
  window.location.hash = "#/nowhere";
  await screen.findByText(/There is nothing here/);
});
