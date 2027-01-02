import { AlertTriangle, Pencil, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useMoney } from "@/components/finance/parts";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MAX_NOTE } from "@/lib/finance/backup";
import { MAX_PRESETS, MAX_PRESET_LABEL, validatePresetInput } from "@/lib/finance/presets";
import { useLedger } from "@/lib/finance/store";
import type { QuickPreset } from "@/lib/finance/types";
import { cn } from "@/lib/utils";

export interface PresetDraft {
  amount: number;
  categoryId: string;
  note?: string;
  missingCategory?: boolean;
}

export function QuickPresets({ onSelect }: { onSelect: (draft: PresetDraft) => void }) {
  const ledger = useLedger();
  const money = useMoney();
  const [manageOpen, setManageOpen] = useState(false);

  const known = new Map(ledger.categories.map((c) => [c.id, c]));

  function handleTap(preset: QuickPreset) {
    const categoryExists = known.has(preset.categoryId);
    const draft: PresetDraft = {
      amount: preset.amount,
      categoryId: categoryExists ? preset.categoryId : "",
      missingCategory: !categoryExists,
    };
    if (preset.note) draft.note = preset.note;
    onSelect(draft);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
          Quick add
        </span>
        {ledger.presets.map((preset) => {
          const category = known.get(preset.categoryId);
          const missing = !category;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleTap(preset)}
              title={
                missing
                  ? "Category was deleted — choose one when adding"
                  : preset.note || preset.label
              }
              className={cn(
                "group inline-flex max-w-full cursor-pointer items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs transition-colors hover:border-primary/60 hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden",
                missing && "border-warning/60",
              )}
            >
              {missing ? (
                <AlertTriangle className="size-3 shrink-0 text-warning" aria-hidden />
              ) : (
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: category.color }}
                  aria-hidden
                />
              )}
              <span className="truncate font-medium text-foreground">{preset.label}</span>
              <span
                className="shrink-0 font-mono text-muted-foreground tabular-nums transition-colors group-hover:text-foreground"
                aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
              >
                {money(preset.amount)}
              </span>
            </button>
          );
        })}

        {ledger.presets.length === 0 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 rounded-full text-xs"
            onClick={() => setManageOpen(true)}
          >
            <Plus className="size-3.5" /> Add preset
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => setManageOpen(true)}
            aria-label="Manage quick-add presets"
          >
            <SlidersHorizontal className="size-3.5" /> Manage
          </Button>
        )}
      </div>

      {manageOpen ? <PresetsDialog onClose={() => setManageOpen(false)} /> : null}
    </div>
  );
}

function PresetsDialog({ onClose }: { onClose: () => void }) {
  const ledger = useLedger();
  const money = useMoney();
  const known = new Map(ledger.categories.map((c) => [c.id, c]));

  const [editingId, setEditingId] = useState<string | null>(null);
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const atLimit = editingId === null && ledger.presets.length >= MAX_PRESETS;

  function resetForm() {
    setEditingId(null);
    setLabel("");
    setAmount("");
    setCategoryId("");
    setNote("");
    setError("");
  }

  function startEdit(preset: QuickPreset) {
    setEditingId(preset.id);
    setLabel(preset.label);
    setAmount(String(preset.amount));
    setCategoryId(known.has(preset.categoryId) ? preset.categoryId : "");
    setNote(preset.note ?? "");
    setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (atLimit) return setError(`You can save up to ${MAX_PRESETS} quick-add presets.`);
    const result = validatePresetInput({
      id: editingId ?? crypto.randomUUID(),
      label,
      amountRaw: amount,
      categoryId,
      noteRaw: note,
    });
    if (!result.ok) return setError(result.error);
    if (!known.has(result.preset.categoryId)) return setError("Choose an existing category.");

    setError("");
    setSaving(true);
    const ok = await ledger.savePreset(result.preset);
    setSaving(false);
    if (ok) {
      toast.success(editingId ? "Preset updated" : "Preset added");
      resetForm();
    }
  }

  async function remove(preset: QuickPreset) {
    const ok = await ledger.deletePreset(preset.id);
    if (ok) {
      if (editingId === preset.id) resetForm();
      toast("Preset deleted");
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">Quick-add presets</DialogTitle>
          <DialogDescription>
            Save up to {MAX_PRESETS} frequent expenses ({ledger.presets.length} / {MAX_PRESETS}{" "}
            used). Tapping a chip pre-fills the expense form.
          </DialogDescription>
        </DialogHeader>

        {ledger.presets.length > 0 ? (
          <ul className="divide-y divide-dashed divide-border rounded-md border border-border px-3">
            {ledger.presets.map((preset) => {
              const category = known.get(preset.categoryId);
              return (
                <li
                  key={preset.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {category ? (
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: category.color }}
                          aria-hidden
                        />
                      ) : (
                        <AlertTriangle className="size-3.5 shrink-0 text-warning" aria-hidden />
                      )}
                      <span className="truncate font-medium">{preset.label}</span>
                      <span
                        className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums"
                        aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                      >
                        {money(preset.amount)}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {category ? category.name : "Category deleted — tap edit to pick one"}
                      {preset.note ? ` · ${preset.note}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Edit ${preset.label} preset`}
                      onClick={() => startEdit(preset)}
                    >
                      <Pencil className="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground hover:text-destructive"
                      aria-label={`Delete ${preset.label} preset`}
                      onClick={() => void remove(preset)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
            No presets saved yet. Add one below to speed up frequent expenses.
          </p>
        )}

        <form onSubmit={submit} className="space-y-3 border-t border-border pt-4" noValidate>
          <p className="text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase">
            {editingId ? "Edit preset" : "New preset"}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="preset-label">Label</Label>
              <Input
                id="preset-label"
                maxLength={MAX_PRESET_LABEL}
                placeholder="e.g. Coffee"
                value={label}
                disabled={atLimit}
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="preset-amount">Amount</Label>
              <Input
                id="preset-amount"
                type={ledger.privacyHidden ? "password" : "number"}
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="0"
                aria-label={ledger.privacyHidden ? "Amount hidden" : undefined}
                value={amount}
                disabled={atLimit}
                onChange={(e) => setAmount(e.target.value)}
                className="font-mono"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="preset-category">Category</Label>
            {ledger.categories.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Add a category on the More screen first.
              </p>
            ) : (
              <Select value={categoryId} onValueChange={setCategoryId} disabled={atLimit}>
                <SelectTrigger id="preset-category">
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
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="preset-note">Note (optional)</Label>
            <Input
              id="preset-note"
              maxLength={MAX_NOTE}
              placeholder="Pre-filled when tapping chip"
              value={note}
              disabled={atLimit}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          {atLimit ? (
            <p className="text-xs text-muted-foreground">
              Maximum of {MAX_PRESETS} presets reached. Edit or delete one to add another.
            </p>
          ) : null}
          <DialogFooter className="gap-2 sm:justify-between">
            {editingId ? (
              <Button type="button" variant="ghost" onClick={resetForm}>
                Cancel edit
              </Button>
            ) : (
              <Button type="button" variant="ghost" onClick={onClose}>
                Done
              </Button>
            )}
            <Button type="submit" disabled={saving || atLimit || ledger.categories.length === 0}>
              {editingId ? "Save preset" : "Add preset"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
