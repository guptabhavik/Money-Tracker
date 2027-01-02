import { createFileRoute } from "@tanstack/react-router";
import { Download, Plus, ShieldCheck, Trash2, Upload } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PageHeader, Panel, WhenReady } from "@/components/finance/parts";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import {
  MAX_NAME,
  MAX_BACKUP_BYTES,
  parseBackup,
  serializeBackup,
  type ParsedBackup,
} from "@/lib/finance/backup";
import { isISODate, isoOfDate, monthBounds, monthOfDate, shiftMonth } from "@/lib/finance/calc";
import {
  MAX_CSV_BYTES,
  entriesToCsv,
  parseCsvImport,
  type CsvImportPreview,
} from "@/lib/finance/csv";
import { deliverFile } from "@/lib/finance/download";
import { CURRENCIES } from "@/lib/finance/money";
import { pageHead } from "@/lib/finance/search";
import { useLedger } from "@/lib/finance/store";
import {
  CATEGORY_COLORS,
  type Category,
  type LedgerData,
  type QuickPreset,
} from "@/lib/finance/types";

export const Route = createFileRoute("/more")({
  head: () =>
    pageHead(
      "More — Ledger",
      "Choose your currency, manage categories, export a spreadsheet and back up your entries.",
    ),
  component: MorePage,
});

function MorePage() {
  return (
    <>
      <PageHeader title="More" titleClassName="text-muted-foreground" />
      <WhenReady>
        <div className="space-y-4">
          <CurrencyPanel />
          <CategoriesPanel />
          <ExportPanel />
          <CsvImportPanel />
          <div id="backup" className="scroll-mt-4">
            <BackupPanel />
          </div>
          <Panel>
            <div className="flex gap-3">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <div className="space-y-1.5 text-sm text-muted-foreground">
                <p className="font-medium text-foreground">Private by design</p>
                <p>
                  There is no sign-in. Everything you enter is saved only in this browser on this
                  device and is never sent anywhere. The tracker never connects to a bank and never
                  moves money.
                </p>
                <p>
                  Your entries will not appear on other devices, and clearing this browser's saved
                  site data removes them. Save a backup file now and then to stay safe.
                </p>
              </div>
            </div>
          </Panel>
        </div>
      </WhenReady>
    </>
  );
}

function CurrencyPanel() {
  const ledger = useLedger();
  return (
    <Panel title="Currency">
      <div className="space-y-1.5">
        <Label htmlFor="currency">Show amounts in</Label>
        <Select
          value={ledger.currency}
          onValueChange={async (code) => {
            if (await ledger.setCurrency(code)) toast.success("Currency changed");
          }}
        >
          <SelectTrigger id="currency" className="sm:max-w-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CURRENCIES.map((c) => (
              <SelectItem key={c.code} value={c.code}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          This changes the symbol and number style only. Your figures are not converted.
        </p>
      </div>
    </Panel>
  );
}

function CategoriesPanel() {
  const ledger = useLedger();
  const [name, setName] = useState("");
  const [removing, setRemoving] = useState<Category | null>(null);

  const taken = (value: string, exceptId?: string) =>
    ledger.categories.some(
      (c) => c.id !== exceptId && c.name.toLowerCase() === value.toLowerCase(),
    );

  async function add(event: FormEvent) {
    event.preventDefault();
    const value = name.trim().slice(0, MAX_NAME);
    if (!value) return;
    if (taken(value)) return void toast.error(`You already have a category called ${value}.`);
    const color =
      CATEGORY_COLORS[ledger.categories.length % CATEGORY_COLORS.length] ?? CATEGORY_COLORS[0];
    if (await ledger.saveCategory({ id: crypto.randomUUID(), name: value, color })) {
      setName("");
      toast.success(`${value} added`);
    }
  }

  async function rename(category: Category, raw: string, input: HTMLInputElement) {
    const value = raw.trim().slice(0, MAX_NAME);
    if (value === category.name) return;
    if (!value || taken(value, category.id)) {
      toast.error(
        value ? `You already have a category called ${value}.` : "A category needs a name.",
      );
      input.value = category.name;
      return;
    }
    if (await ledger.saveCategory({ ...category, name: value })) toast.success("Category renamed");
  }

  return (
    <Panel title="Categories">
      <ul className="space-y-2">
        {ledger.categories.map((c) => (
          <li key={c.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5">
            <span
              className="size-2.5 rounded-full"
              style={{ backgroundColor: c.color }}
              aria-hidden
            />
            <Input
              key={c.name}
              defaultValue={c.name}
              maxLength={MAX_NAME}
              aria-label={`Name of ${c.name} category`}
              onBlur={(e) => void rename(c, e.currentTarget.value, e.currentTarget)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Delete ${c.name}`}
              onClick={() => setRemoving(c)}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Input
          aria-label="New category name"
          placeholder="New category"
          maxLength={MAX_NAME}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Button type="submit" variant="outline" disabled={!name.trim()}>
          <Plus /> Add
        </Button>
      </form>

      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {removing?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its monthly limit is removed. Expenses already recorded under it stay and show as
              Uncategorised.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (removing && (await ledger.deleteCategory(removing.id)))
                  toast(`${removing.name} deleted`);
                setRemoving(null);
              }}
            >
              Delete category
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}

function ExportPanel() {
  const ledger = useLedger();
  const thisMonth = monthOfDate(new Date());
  const [from, setFrom] = useState(monthBounds(thisMonth).from);
  const [to, setTo] = useState(monthBounds(thisMonth).to);

  const presets = [
    { label: "All dates", from: "0001-01-01", to: "9999-12-31" },
    { label: "This month", ...monthBounds(thisMonth) },
    { label: "Last month", ...monthBounds(shiftMonth(thisMonth, -1)) },
    {
      label: "This year",
      from: `${thisMonth.slice(0, 4)}-01-01`,
      to: `${thisMonth.slice(0, 4)}-12-31`,
    },
  ];

  function download() {
    if (!isISODate(from) || !isISODate(to) || from > to) {
      toast.error("Pick a start date that is on or before the end date.");
      return;
    }
    const { csv, rows } = entriesToCsv(ledger.expenses, ledger.income, ledger.categories, from, to);
    if (rows === 0) {
      toast("There are no entries between those dates.");
      return;
    }
    void deliverFile(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      `bachat-${from}-to-${to}.csv`,
    );
  }

  return (
    <Panel title="Export to a spreadsheet">
      <div className="flex flex-wrap gap-2">
        {presets.map((p) => (
          <Button
            key={p.label}
            variant={p.from === from && p.to === to ? "secondary" : "outline"}
            size="sm"
            onClick={() => {
              setFrom(p.from);
              setTo(p.to);
            }}
          >
            {p.label}
          </Button>
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="export-from">From</Label>
          <Input
            id="export-from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="export-to">To</Label>
          <Input id="export-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </div>
      <Button className="mt-4" onClick={download}>
        <Download /> Download spreadsheet
      </Button>
      <p className="mt-2 text-xs text-muted-foreground">
        A file of your expenses and salary for those dates that opens in Excel, Google Sheets or
        Numbers.
      </p>
    </Panel>
  );
}

function CsvImportPanel() {
  const ledger = useLedger();
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<CsvImportPreview | null>(null);
  const [busy, setBusy] = useState(false);

  async function choose(file: File | undefined) {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      toast.error("That CSV file is too large (max 10 MB).");
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      toast.error("That CSV file could not be read.");
      return;
    }
    const parsed = parseCsvImport(text, ledger.categories, ledger.expenses, ledger.income);
    if (!parsed.ok) {
      toast.error(parsed.error);
      return;
    }
    setPreview(parsed.preview);
  }

  async function importEntries() {
    if (!preview) return;
    setBusy(true);
    const ok = await ledger.importCsv(preview);
    setBusy(false);
    if (ok) {
      toast.success("Spreadsheet imported");
      setPreview(null);
    }
  }

  return (
    <Panel title="Import spreadsheet">
      <p className="text-sm text-muted-foreground">
        Import a Ledger CSV file. New categories are created automatically; matching entries are
        skipped.
      </p>
      <div className="mt-4">
        <Button variant="outline" onClick={() => fileInput.current?.click()}>
          <Upload /> Import CSV
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="text/csv,.csv"
          className="sr-only"
          tabIndex={-1}
          aria-label="CSV file"
          onChange={(e) => void choose(e.target.files?.[0])}
        />
      </div>
      <Dialog open={preview !== null} onOpenChange={(open) => !open && !busy && setPreview(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Preview spreadsheet import</DialogTitle>
            <DialogDescription>
              Review what will be added before changing this device&apos;s data.
            </DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
            <dt>New expenses</dt>
            <dd className="font-mono tabular-nums">{preview?.newExpenses.length ?? 0}</dd>
            <dt>New income</dt>
            <dd className="font-mono tabular-nums">{preview?.newIncome.length ?? 0}</dd>
            <dt>Duplicates skipped</dt>
            <dd className="font-mono tabular-nums">{preview?.duplicatesSkipped ?? 0}</dd>
            <dt>Invalid rows skipped</dt>
            <dd className="font-mono tabular-nums">{preview?.invalidRows ?? 0}</dd>
          </dl>
          {preview?.newCategories.length ? (
            <p className="text-sm text-muted-foreground">
              {preview.newCategories.length} missing{" "}
              {preview.newCategories.length === 1 ? "category" : "categories"} will be added.
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPreview(null)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button type="button" onClick={() => void importEntries()} disabled={busy}>
              Import entries
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

type ValidBackup = Extract<ParsedBackup, { ok: true }>;
interface BackupImport {
  data: LedgerData;
  presets?: QuickPreset[];
}

function BackupPanel() {
  const ledger = useLedger();
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<BackupImport | null>(null);

  function backup() {
    const { currency, categories, expenses, income, budgets, holidays } = ledger;
    const text = serializeBackup(
      { currency, categories, expenses, income, budgets, holidays: holidays ?? [] },
      new Date().toISOString(),
      ledger.presets,
    );
    void deliverFile(
      new Blob([text], { type: "application/json" }),
      `bachat-backup-${isoOfDate(new Date())}.json`,
    );
  }

  async function choose(file: File | undefined) {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) {
      toast.error("That backup file is too large, so nothing was changed.");
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      toast.error("That backup file could not be read, so nothing was changed.");
      return;
    }
    const parsed: ParsedBackup = parseBackup(text);
    if (!parsed.ok) {
      toast.error("That file is not a Bachat backup, so nothing was changed.");
      return;
    }
    const valid: ValidBackup = parsed;
    const next: BackupImport = { data: valid.data };
    if (valid.presets) next.presets = valid.presets;
    setPending(next);
  }

  return (
    <Panel title="Backup and restore">
      <p className="text-sm text-muted-foreground">
        A backup file holds everything: expenses, salary, categories, limits and your currency. Keep
        it somewhere safe, or use it to move your entries to another device.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="outline" onClick={backup}>
          <Download /> Save backup file
        </Button>
        <Button variant="outline" onClick={() => fileInput.current?.click()}>
          <Upload /> Restore from backup
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          aria-label="Backup file"
          onChange={(e) => void choose(e.target.files?.[0])}
        />
      </div>

      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore backup?</AlertDialogTitle>
            <AlertDialogDescription>
              The backup contains {pending?.data.expenses.length ?? 0} expenses and{" "}
              {pending?.data.income.length ?? 0} income entries. Merge adds new entries and skips
              duplicates. Replace everything is also available.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (pending && (await ledger.restore(pending.data, pending.presets, "merge"))) {
                  toast.success("Backup merged");
                }
                setPending(null);
              }}
            >
              Merge &amp; skip duplicates
            </AlertDialogAction>
            <Button
              variant="outline"
              onClick={async () => {
                if (pending && (await ledger.restore(pending.data, pending.presets, "replace"))) {
                  toast.success("Backup restored");
                }
                setPending(null);
              }}
            >
              Replace everything
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}
