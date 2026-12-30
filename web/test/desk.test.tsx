import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { shiftSaved } from "../src/Desk";
import { examples } from "../src/data";
import { toUtf16 } from "../src/engine/offsets";

beforeEach(() => {
  window.location.hash = "#/text";
});
afterEach(cleanup);

const area = () => screen.getByLabelText<HTMLTextAreaElement>("Text to check");
const notes = () => [...document.querySelectorAll<HTMLElement>(".note")];

describe("the desk", () => {
  it("checks typed text live and says that tone was not checked", async () => {
    render(<App />);
    expect(screen.getByText(/saved answer from claude/)).toBeTruthy();
    await userEvent.clear(area());
    await userEvent.type(area(), "Die Wendelbox ist da.");
    expect(notes()).toHaveLength(1);
    expect(screen.getByText(/Tone and framing: not checked/)).toBeTruthy();
    await userEvent.click(within(notes()[0]!).getByRole("button", { name: "Accept" }));
    expect(area().value).toBe("Die WendelBox ist da.");
    expect(notes()).toHaveLength(0);
  });

  it("leaves the text alone when an edit is rejected", async () => {
    render(<App />);
    await userEvent.clear(area());
    await userEvent.type(area(), "Die Wendelbox ist da.");
    await userEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(area().value).toBe("Die Wendelbox ist da.");
    expect(notes()).toHaveLength(0);
  });

  it("drops saved model findings as soon as the text is changed by typing", async () => {
    render(<App />);
    await userEvent.selectOptions(screen.getByLabelText("Example text"), "w08");
    expect(document.querySelectorAll(".note.model").length).toBeGreaterThan(0);
    await userEvent.type(area(), " Und?");
    expect(document.querySelectorAll(".note.model")).toHaveLength(0);
  });

  it("switches brand, rules and example together", async () => {
    render(<App />);
    await userEvent.click(screen.getByRole("radio", { name: "Perlbrack" }));
    expect(area().value).toBe(examples.find((e) => e.brand === "perlbrack")!.text);
    expect(screen.getByRole("heading", { name: /Perlbrack’s rules/ })).toBeTruthy();
  });

  it("survives an empty text", async () => {
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("Nothing found")).toBeTruthy();
  });
});

it("after an accepted edit, later findings move and the repaired one goes", () => {
  const at = (start: number, end: number) => ({ start, end }) as never;
  const saved = { findings: [at(0, 3), at(5, 9), at(12, 15)], suggestions: [] };
  const moved = shiftSaved(saved, { start: 5, end: 9, replacement: "x" });
  expect(moved.findings).toEqual([at(0, 3), at(9, 12)]);
});

it("every saved finding quotes its example", () => {
  for (const e of examples) {
    for (const f of e.findings) {
      expect(e.text.slice(toUtf16(e.text, f.start), toUtf16(e.text, f.end))).toBe(f.quote);
    }
  }
});
