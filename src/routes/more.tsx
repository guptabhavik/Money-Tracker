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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MAX_NAME, parseBackup, serializeBackup } from "@/lib/finance/backup";
import { isISODate, isoOfDate, monthBounds, monthOfDate, shiftMonth } from "@/lib/finance/calc";
import { entriesToCsv } from "@/lib/finance/csv";
import { deliverFile } from "@/lib/finance/download";
import { CURRENCIES } from "@/lib/finance/money";
import { pageHead } from "@/lib/finance/search";
import { useLedger } from "@/lib/finance/store";
import { CATEGORY_COLORS, type Category, type LedgerData } from "@/lib/finance/types";

export const Route = createFileRoute("/more")({
  head: () => pageHead("More — Bachat", "Choose your currency, manage categories, export a spreadsheet and back up your entries."),
  component: MorePage,
});

function MorePage() {
  return (
    <>
      <PageHeader title="More" />
      <WhenReady>
        <div className="space-y-4">
          <CurrencyPanel />
          <CategoriesPanel />
          <ExportPanel />
          <BackupPanel />
          <Panel>
            <div className="flex gap-3">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <div className="space-y-1.5 text-sm text-muted-foreground">
                <p className="font-medium text-foreground">Private by design</p>
                <p>
                  There is no sign-in. Everything you enter is saved only in this browser on this device and is never
                  sent anywhere. The tracker never connects to a bank and never moves money.
                </p>
                <p>
                  Your entries will not appear on other devices, and clearing this browser's saved site data removes
                  them. Save a backup file now and then to stay safe.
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
    ledger.categories.some((c) => c.id !== exceptId && c.name.toLowerCase() === value.toLowerCase());

  async function add(event: FormEvent) {
    event.preventDefault();
    const value = name.trim().slice(0, MAX_NAME);
    if (!value) return;
    if (taken(value)) return void toast.error(`You already have a category called ${value}.`);
    const color = CATEGORY_COLORS[ledger.categories.length % CATEGORY_COLORS.length] ?? CATEGORY_COLORS[0];
    if (await ledger.saveCategory({ id: crypto.randomUUID(), name: value, color })) {
      setName("");
      toast.success(`${value} added`);
    }
  }

  async function rename(category: Category, raw: string, input: HTMLInputElement) {
    const value = raw.trim().slice(0, MAX_NAME);
    if (value === category.name) return;
    if (!value || taken(value, category.id)) {
      toast.error(value ? `You already have a category called ${value}.` : "A category needs a name.");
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
            <span className="size-2.5 rounded-full" style={{ backgroundColor: c.color }} aria-hidden />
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
            <Button variant="ghost" size="icon" aria-label={`Delete ${c.name}`} onClick={() => setRemoving(c)}>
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
              Its monthly limit is removed. Expenses already recorded under it stay and show as Uncategorised.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (removing && (await ledger.deleteCategory(removing.id))) toast(`${removing.name} deleted`);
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
    { label: "This month", ...monthBounds(thisMonth) },
    { label: "Last month", ...monthBounds(shiftMonth(thisMonth, -1)) },
    { label: "This year", from: `${thisMonth.slice(0, 4)}-01-01`, to: `${thisMonth.slice(0, 4)}-12-31` },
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
    void deliverFile(new Blob([csv], { type: "text/csv;charset=utf-8" }), `bachat-${from}-to-${to}.csv`);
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
          <Input id="export-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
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
        A file of your expenses and salary for those dates that opens in Excel, Google Sheets or Numbers.
      </p>
    </Panel>
  );
}

function BackupPanel() {
  const ledger = useLedger();
  const fileInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<LedgerData | null>(null);

  function backup() {
    const { currency, categories, expenses, income, budgets } = ledger;
    const text = serializeBackup({ currency, categories, expenses, income, budgets }, new Date().toISOString());
    void deliverFile(new Blob([text], { type: "application/json" }), `bachat-backup-${isoOfDate(new Date())}.json`);
  }

  async function choose(file: File | undefined) {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    const parsed = file.size > 25_000_000 ? ({ ok: false } as const) : parseBackup(await file.text());
    if (!parsed.ok) {
      toast.error("That file is not a Bachat backup, so nothing was changed.");
      return;
    }
    setPending(parsed.data);
  }

  return (
    <Panel title="Backup and restore">
      <p className="text-sm text-muted-foreground">
        A backup file holds everything: expenses, salary, categories, limits and your currency. Keep it somewhere safe,
        or use it to move your entries to another device.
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
            <AlertDialogTitle>Replace everything on this device?</AlertDialogTitle>
            <AlertDialogDescription>
              The backup holds {pending?.expenses.length ?? 0} expenses and {pending?.income.length ?? 0} salary
              entries. Restoring it removes what is here now and puts the backup in its place.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (pending && (await ledger.restore(pending))) toast.success("Backup restored");
                setPending(null);
              }}
            >
              Restore backup
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Panel>
  );
}
