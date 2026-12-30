import type { Action, LocationStatus, State, Trend } from "./engine/network";

export const STATUS: Record<LocationStatus, string> = {
  nothing_checked: "Nothing checked",
  not_enough_data: "Not enough data",
  none_found: "No violations found",
  none_confirmed: "No confirmed violations",
  some_found: "Some violations",
  frequent: "Frequent violations",
};

export const TREND: Record<Trend, string> = {
  fewer: "Fewer than before",
  more: "More than before",
  no_clear_change: "No clear change",
  not_enough_data: "Too little to compare",
  no_earlier_run: "Nothing to compare with",
};

export const STATE: Record<State | "to_confirm" | "overdue", string> = {
  to_confirm: "To confirm",
  open: "Open",
  overdue: "Overdue",
  accepted: "Accepted",
  disputed: "Disputed",
  fixed: "Fixed",
  waived: "Waived",
  withdrawn: "Withdrawn",
};

export const ACTION: Record<Action, string> = {
  found: "Found",
  confirm: "Confirm: this is a violation",
  accept: "Accept: the location agrees",
  dispute: "Dispute: the location disagrees",
  fix: "Fixed: the text was changed",
  waive: "Waive until a date",
  withdraw: "Withdraw: the finding is wrong",
  reopen: "Reopen",
};

export const PAST: Record<Action, string> = {
  found: "Found",
  confirm: "Confirmed",
  accept: "Accepted",
  dispute: "Disputed",
  fix: "Marked as fixed",
  waive: "Waived",
  withdraw: "Withdrawn",
  reopen: "Reopened",
};

const FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export const day = (iso: string) => FORMAT.format(new Date(`${iso}T00:00:00Z`));
export const percent = (n: number) => `${Math.round(n * 100)}%`;
