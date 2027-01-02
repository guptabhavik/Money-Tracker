import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MAX_AMOUNT, MAX_NOTE } from "@/lib/finance/backup";
import { isISODate, parsePositiveAmount } from "@/lib/finance/calc";
import { UNDO_DELETE_MS, useLedger } from "@/lib/finance/store";
import {
  EXPENSE_TAGS,
  EXPENSE_TAG_LABELS,
  isExpenseTag,
  type Expense,
  type ExpenseTag,
  type Income,
} from "@/lib/finance/types";
import { cn } from "@/lib/utils";
import type { PresetDraft } from "./quick-presets";

export type EntryTarget =
  | { kind: "expense"; entry?: Expense; preset?: PresetDraft }
  | { kind: "income"; entry?: Income };

interface Props {
  target: EntryTarget;
  defaultDate: string;
  onClose: () => void;
}

export function EntryDialog({ target, defaultDate, onClose }: Props) {
  const ledger = useLedger();
  const { entry, kind } = target;
  const isExpense = kind === "expense";
  const preset = target.kind === "expense" ? target.preset : undefined;
  const [amount, setAmount] = useState(
    entry ? String(entry.amount) : preset ? String(preset.amount) : "",
  );
  const [date, setDate] = useState(entry?.date ?? defaultDate);
  const [note, setNote] = useState(entry?.note ?? preset?.note ?? "");
  const initialCategory =
    target.kind === "expense" ? (target.entry?.categoryId ?? target.preset?.categoryId) : undefined;
  const [categoryId, setCategoryId] = useState(
    initialCategory && ledger.categories.some((c) => c.id === initialCategory) ? initialCategory : "",
  );
  const initialTag = target.kind === "expense" && isExpenseTag(target.entry?.tag) ? target.entry.tag : null;
  const [tag, setTag] = useState<ExpenseTag | null>(initialTag);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const noun = isExpense ? "expense" : "salary";
  const needsCategoryPick = Boolean(preset?.missingCategory && !categoryId);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = parsePositiveAmount(amount, MAX_AMOUNT);
    if (value === null) return setError("Enter an amount above 0.");
    if (!isISODate(date)) return setError("Pick a valid date.");
    if (isExpense && !categoryId) return setError("Choose a category.");
    setError("");
    setSaving(true);
    const id = entry?.id ?? crypto.randomUUID();
    const base = { id, amount: value, date, note: note.trim().slice(0, MAX_NOTE) };
    const expenseEntry: Expense = { ...base, categoryId };
    if (tag) expenseEntry.tag = tag;
    const ok = isExpense ? await ledger.saveExpense(expenseEntry) : await ledger.saveIncome(base);
    setSaving(false);
    if (ok) {
      toast.success(entry ? "Changes saved" : isExpense ? "Expense added" : "Salary added");
      onClose();
    }
  }

  async function remove() {
    if (!entry) return;
    const ok =
      target.kind === "expense" ? await ledger.deleteExpense(entry.id) : await ledger.deleteIncome(entry.id);
    if (!ok) return;
    const deletedKind = target.kind;
    const deletedId = entry.id;
    onClose();
    toast(isExpense ? "Expense deleted" : "Salary entry deleted", {
      duration: UNDO_DELETE_MS,
      action: {
        label: "Undo",
        onClick: () => {
          const restored = ledger.undoDelete(deletedKind, deletedId);
          if (restored) toast.success(isExpense ? "Expense restored" : "Salary entry restored");
        },
      },
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{entry ? `Edit ${noun}` : `Add ${noun}`}</DialogTitle>
          <DialogDescription>
            {isExpense ? "Record something you spent." : "Record a salary payment you received."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="entry-amount">Amount</Label>
            <Input
              id="entry-amount"
              type={ledger.privacyHidden ? "password" : "number"}
              inputMode="decimal"
              min="0"
              step="0.01"
              placeholder="0"
              aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
              autoFocus={!entry}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="font-mono text-lg"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="entry-date">Date</Label>
            <Input id="entry-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          {isExpense ? (
            <div className="space-y-1.5">
              <Label htmlFor="entry-category">Category</Label>
              {ledger.categories.length === 0 ? (
                <p className="text-sm text-muted-foreground">Add a category on the More screen first.</p>
              ) : (
                <Select value={categoryId} onValueChange={setCategoryId}>
                  <SelectTrigger id="entry-category" className={cn(needsCategoryPick && "border-warning")}>
                    <SelectValue placeholder="Choose a category" />
                  </SelectTrigger>
                  <SelectContent>
                    {ledger.categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              {needsCategoryPick ? (
                <p role="alert" className="text-xs text-warning">
                  This preset&apos;s category was deleted — choose a category to continue.
                </p>
              ) : null}
            </div>
          ) : null}
          {isExpense ? (
            <div className="space-y-1.5">
              <Label id="entry-tag-label">Tag (optional)</Label>
              <div className="flex flex-wrap gap-2" role="group" aria-labelledby="entry-tag-label">
                {EXPENSE_TAGS.map((option) => {
                  const selected = tag === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setTag((prev) => (prev === option ? null : option))}
                      className={cn(
                        "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
                        selected
                          ? option === "need"
                            ? "border-chart-3/60 bg-chart-3/20 text-chart-3"
                            : option === "want"
                              ? "border-chart-2/60 bg-chart-2/20 text-chart-2"
                              : "border-primary/60 bg-primary/20 text-primary"
                          : "border-border bg-card text-muted-foreground hover:border-border/80 hover:bg-accent/50 hover:text-foreground",
                      )}
                    >
                      {EXPENSE_TAG_LABELS[option]}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="entry-note">Note (optional)</Label>
            <Input id="entry-note" maxLength={MAX_NOTE} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter className="gap-2 sm:justify-between">
            {entry ? (
              <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" onClick={remove}>
                Delete
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" disabled={saving}>
              {entry ? "Save changes" : `Save ${noun}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
