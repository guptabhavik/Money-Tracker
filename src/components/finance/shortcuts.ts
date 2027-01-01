import { useEffect } from "react";

let searchFocuser: (() => void) | null = null;
let pendingFocusSearch = false;

/** Registers the Expenses search input so pressing "/" anywhere can focus it. */
export function registerSearchFocuser(focus: () => void): () => void {
  searchFocuser = focus;
  if (pendingFocusSearch) {
    pendingFocusSearch = false;
    requestAnimationFrame(() => focus());
  }
  return () => {
    if (searchFocuser === focus) searchFocuser = null;
  };
}

export function focusSearchOrDefer(): boolean {
  if (searchFocuser) {
    searchFocuser();
    return true;
  }
  pendingFocusSearch = true;
  return false;
}

function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return Boolean(target.closest('[contenteditable="true"], [role="dialog"], [role="alertdialog"]'));
}

function hasOpenModal(): boolean {
  return document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
}

function isPlainKeyEvent(event: KeyboardEvent): boolean {
  return !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && !event.repeat;
}

/** Handles bare "/" globally to focus search on Expenses. */
export function useGlobalSearchShortcut(onNavigateToExpenses: () => void): void {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!isPlainKeyEvent(event) || event.key !== "/") return;
      if (isInteractiveTarget(event.target) || hasOpenModal()) return;
      event.preventDefault();
      if (!focusSearchOrDefer()) onNavigateToExpenses();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onNavigateToExpenses]);
}

/** Handles bare lowercase "n" on pages that allow creating a new entry. */
export function useNewEntryShortcut(onNewEntry: () => void): void {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!isPlainKeyEvent(event) || event.key !== "n") return;
      if (isInteractiveTarget(event.target) || hasOpenModal()) return;
      event.preventDefault();
      onNewEntry();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onNewEntry]);
}
