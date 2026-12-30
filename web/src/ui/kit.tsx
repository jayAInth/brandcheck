"use client";
/** The controls every page is made of. Menus, dialogs and tooltips behave as people expect. */
import {
  Check,
  ChevronRight,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  type LucideIcon,
  PanelLeft,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  AlertDialog,
  Dialog as RadixDialog,
  DropdownMenu,
  Popover as RadixPopover,
  Tooltip,
} from "radix-ui";
import {
  type ButtonHTMLAttributes,
  type ReactNode,
  type Ref,
  useCallback,
  useSyncExternalStore,
} from "react";
import type { Severity } from "@/engine/types";
import type { Group } from "@/setup/results";
import { useT } from "@/setup/store";
import { type Kind, SEVERITY } from "@/setup/words";
import { KIND_ICONS } from "./icons";
import { useUi } from "./ui";

export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (f: () => void) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", f);
      return () => m.removeEventListener("change", f);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

// --- Buttons ---------------------------------------------------------------------------------

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  look?: "plain" | "line" | "primary" | "danger";
  icon?: LucideIcon;
  ref?: Ref<HTMLButtonElement>;
};

export function Button({
  look = "line",
  icon: Icon,
  className = "",
  children,
  ...rest
}: ButtonProps) {
  return (
    <button type="button" {...rest} className={`btn ${look} ${className}`}>
      {Icon && <Icon aria-hidden="true" />}
      {children && <span>{children}</span>}
    </button>
  );
}

export function Tip({
  label,
  keys,
  children,
}: {
  label: string;
  keys?: string;
  children: ReactNode;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tip" sideOffset={6} collisionPadding={8}>
          {label}
          {keys && <kbd>{keys}</kbd>}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function IconButton({
  label,
  keys,
  icon: Icon,
  look = "plain",
  className = "",
  ...rest
}: Omit<ButtonProps, "children" | "icon"> & { label: string; icon: LucideIcon; keys?: string }) {
  return (
    <Tip label={label} keys={keys}>
      <button
        type="button"
        aria-label={label}
        {...rest}
        className={`icon-btn ${look} ${className}`}
      >
        <Icon aria-hidden="true" />
      </button>
    </Tip>
  );
}

// --- Menus -----------------------------------------------------------------------------------

export function Menu({
  trigger,
  align = "start",
  wide,
  children,
}: {
  trigger: ReactNode;
  align?: "start" | "end";
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className={wide ? "menu wide" : "menu"}
          align={align}
          sideOffset={4}
          collisionPadding={8}
          loop
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function Item({
  icon: Icon,
  hint,
  danger,
  onSelect,
  children,
}: {
  icon?: LucideIcon;
  hint?: ReactNode;
  danger?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <DropdownMenu.Item className={danger ? "menu-item danger" : "menu-item"} onSelect={onSelect}>
      {Icon && <Icon aria-hidden="true" />}
      <span>{children}</span>
      {hint !== undefined && <small>{hint}</small>}
    </DropdownMenu.Item>
  );
}

export function LinkItem({
  icon: Icon,
  href,
  children,
}: {
  icon?: LucideIcon;
  href: string;
  children: ReactNode;
}) {
  return (
    <DropdownMenu.Item className="menu-item" asChild>
      {href.startsWith("/") ? (
        <Link href={href}>
          {Icon && <Icon aria-hidden="true" />}
          <span>{children}</span>
        </Link>
      ) : (
        <a href={href}>
          {Icon && <Icon aria-hidden="true" />}
          <span>{children}</span>
        </a>
      )}
    </DropdownMenu.Item>
  );
}

export const MenuLabel = ({ children }: { children: ReactNode }) => (
  <DropdownMenu.Label className="menu-label">{children}</DropdownMenu.Label>
);
export const MenuLine = () => <DropdownMenu.Separator className="menu-line" />;

export function Choice<V extends string>({
  value,
  options,
  onChange,
}: {
  value: V;
  options: readonly (readonly [V, string, ReactNode?])[];
  onChange: (v: V) => void;
}) {
  return (
    <DropdownMenu.RadioGroup value={value} onValueChange={(v) => onChange(v as V)}>
      {options.map(([v, name, mark]) => (
        <DropdownMenu.RadioItem key={v} value={v} className="menu-item">
          {mark}
          <span>{name}</span>
          <DropdownMenu.ItemIndicator>
            <Check aria-hidden="true" />
          </DropdownMenu.ItemIndicator>
        </DropdownMenu.RadioItem>
      ))}
    </DropdownMenu.RadioGroup>
  );
}

export function SubMenu({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <DropdownMenu.Sub>
      <DropdownMenu.SubTrigger className="menu-item">
        <Icon aria-hidden="true" />
        <span>{label}</span>
        <ChevronRight aria-hidden="true" />
      </DropdownMenu.SubTrigger>
      <DropdownMenu.Portal>
        <DropdownMenu.SubContent className="menu" sideOffset={2} collisionPadding={8}>
          {children}
        </DropdownMenu.SubContent>
      </DropdownMenu.Portal>
    </DropdownMenu.Sub>
  );
}

export function Popover({ trigger, children }: { trigger: ReactNode; children: ReactNode }) {
  return (
    <RadixPopover.Root>
      <RadixPopover.Trigger asChild>{trigger}</RadixPopover.Trigger>
      <RadixPopover.Portal>
        <RadixPopover.Content className="popover" align="end" sideOffset={6} collisionPadding={8}>
          {children}
        </RadixPopover.Content>
      </RadixPopover.Portal>
    </RadixPopover.Root>
  );
}

// --- Dialogs and panels ----------------------------------------------------------------------

export function Modal({
  open,
  onClose,
  title,
  kind = "dialog",
  headless,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** A dialog in the middle, a drawer from the left, a full panel, or a sheet from below. */
  kind?: "dialog" | "drawer" | "full" | "sheet";
  headless?: boolean;
  children: ReactNode;
}) {
  const { t } = useT();
  return (
    <RadixDialog.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="overlay" />
        <RadixDialog.Content
          className={`modal ${kind}`}
          aria-describedby={undefined}
          tabIndex={-1}
          onOpenAutoFocus={(e) => {
            // A dialog starts in its first field. A panel does not, or the keyboard would cover it.
            const box = e.currentTarget as HTMLElement;
            const field = box.querySelector<HTMLElement>(
              ".modal-body :is(input:not([type=file], [type=checkbox]), select, textarea)",
            );
            e.preventDefault();
            (kind === "dialog" && field ? field : box).focus();
          }}
        >
          <div className={headless ? "modal-head headless" : "modal-head"}>
            <RadixDialog.Title>{title}</RadixDialog.Title>
            <RadixDialog.Close className="icon-btn plain" aria-label={t("Close", "Schließen")}>
              <X aria-hidden="true" />
            </RadixDialog.Close>
          </div>
          <div className="modal-body">{children}</div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}

export function Confirm({
  trigger,
  title,
  text,
  action,
  onConfirm,
}: {
  trigger: ReactNode;
  title: string;
  text: string;
  action: string;
  onConfirm: () => void;
}) {
  const { t } = useT();
  return (
    <AlertDialog.Root>
      <AlertDialog.Trigger asChild>{trigger}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="overlay" />
        <AlertDialog.Content className="modal dialog small">
          <div className="modal-body">
            <AlertDialog.Title>{title}</AlertDialog.Title>
            <AlertDialog.Description>{text}</AlertDialog.Description>
            <div className="actions end">
              <AlertDialog.Cancel className="btn line">
                {t("Cancel", "Abbrechen")}
              </AlertDialog.Cancel>
              <AlertDialog.Action className="btn danger" onClick={onConfirm}>
                {action}
              </AlertDialog.Action>
            </div>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

/** Beside the list where there is room. Elsewhere it covers the screen and can be closed. */
export function Side({
  title,
  open,
  onClose,
  actions,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useT();
  const beside = useMedia("(min-width: 1100px)");
  if (!open) return null;
  if (!beside) {
    return (
      <Modal open onClose={onClose} title={title} kind="full">
        {actions && <div className="side-actions">{actions}</div>}
        {children}
      </Modal>
    );
  }
  return (
    <aside className="side-panel" aria-label={title}>
      <div className="side-head">
        <h2>{title}</h2>
        {actions}
        <IconButton icon={X} label={t("Close", "Schließen")} onClick={onClose} />
      </div>
      <div className="side-body" tabIndex={-1}>
        {children}
      </div>
    </aside>
  );
}

// --- The frame of a page ---------------------------------------------------------------------

export function PageHead({
  icon: Icon,
  title,
  parent,
  tabs,
  children,
}: {
  icon: LucideIcon;
  title: ReactNode;
  parent?: { href: string; name: string };
  tabs?: ReactNode;
  children?: ReactNode;
}) {
  const { t } = useT();
  const { showMenu, menuHidden } = useUi();
  return (
    <header className="page-head">
      <div className={menuHidden ? "show-menu always" : "show-menu"}>
        <IconButton icon={PanelLeft} label={t("Open the menu", "Menü öffnen")} onClick={showMenu} />
      </div>
      <div className="crumbs">
        <Icon aria-hidden="true" />
        {parent && (
          <>
            <a href={parent.href}>{parent.name}</a>
            <ChevronRight aria-hidden="true" />
          </>
        )}
        <h1>{title}</h1>
      </div>
      {tabs}
      <div className="head-tools">{children}</div>
    </header>
  );
}

export function PillTabs<V extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: V;
  options: readonly (readonly [V, string, number?])[];
  onChange: (v: V) => void;
}) {
  return (
    <div className="pills" role="group" aria-label={label}>
      {options.map(([v, name, count]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {name}
          {count !== undefined && <span className="n">{count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon aria-hidden="true" />
      <h2>{title}</h2>
      {children}
    </div>
  );
}

/** Rows without words, until the browser storage was read. */
export function Skeleton({ title, icon }: { title: string; icon: LucideIcon }) {
  return (
    <div className="page">
      <PageHead icon={icon} title={title} />
      <div className="page-main" aria-busy="true">
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} className="row bone">
            <i />
            <i style={{ width: `${22 + ((i * 7) % 18)}%` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

// --- Marks -----------------------------------------------------------------------------------

const GROUP_ICONS: Record<Group, LucideIcon> = {
  fix: CircleAlert,
  look: CircleHelp,
  clear: CircleCheck,
  little: CircleDashed,
  nothing: Circle,
};
export function StatusIcon({ group }: { group: Group }) {
  const Icon = GROUP_ICONS[group];
  return <Icon className={`status ${group}`} aria-hidden="true" />;
}

const BARS = { error: 3, warning: 2, info: 1 };
export function SeverityIcon({ severity }: { severity: Severity }) {
  const { t } = useT();
  return (
    <svg
      className={`bars ${severity}`}
      viewBox="0 0 16 16"
      role="img"
      aria-label={t(...SEVERITY[severity])}
    >
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          x={1.5 + i * 4.75}
          y={9 - i * 3.25}
          width="3"
          height={5 + i * 3.25}
          rx="1"
          opacity={i < BARS[severity] ? 1 : 0.3}
        />
      ))}
    </svg>
  );
}

export function KindIcon({ kind }: { kind: string }) {
  const Icon = KIND_ICONS[kind as Kind] ?? Circle;
  return <Icon aria-hidden="true" className="kind" />;
}

export function Chip({ kind, children }: { kind?: string; children: ReactNode }) {
  return (
    <span className="chip">
      {kind && <KindIcon kind={kind} />}
      {children}
    </span>
  );
}
