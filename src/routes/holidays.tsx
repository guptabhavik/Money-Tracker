import { createFileRoute } from "@tanstack/react-router";
import { Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CalendarDayButton, Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader, Panel, WhenReady, dayLabel, monthLabel, MonthSwitcher, resolveMonth } from "@/components/finance/parts";
import {
  holidayMonthSummary,
  isoOfDate,
  isISODate,
  MONTHLY_HOLIDAY_QUOTA,
  monthOfDate,
} from "@/lib/finance/calc";
import { MAX_NOTE } from "@/lib/finance/backup";
import { monthSearch, pageHead } from "@/lib/finance/search";
import { useLedger } from "@/lib/finance/store";
import type { Holiday, HolidayType } from "@/lib/finance/types";

const HOLIDAY_TYPES: Record<HolidayType, { label: string; color: string }> = {
  office: { label: "Given by Office", color: "var(--holiday)" },
  wfh: { label: "Work from Home", color: "var(--budget)" },
  personal: { label: "Holiday taken by me", color: "var(--holiday-alt)" },
};

export const Route = createFileRoute("/holidays")({
  validateSearch: monthSearch,
  head: () =>
    pageHead("Holidays — Ledger", "Keep a local calendar of office holidays, work from home and personal leave."),
  component: HolidaysPage,
});

function HolidaysPage() {
  const { m } = Route.useSearch();
  const navigate = Route.useNavigate();
  const month = resolveMonth(m);
  return (
    <>
      <PageHeader title="Holidays" titleClassName="text-holiday">
        <MonthSwitcher
          month={month}
          onChange={(next) => navigate({ to: ".", search: (prev) => ({ ...prev, m: next }) })}
        />
      </PageHeader>
      <WhenReady>
        <HolidaysBody month={month} />
      </WhenReady>
    </>
  );
}

function HolidaysBody({ month }: { month: string }) {
  const ledger = useLedger();
  const navigate = Route.useNavigate();
  const [dialogDate, setDialogDate] = useState<string | null>(null);
  const [type, setType] = useState<HolidayType>("office");
  const [note, setNote] = useState("");

  const monthHolidays = (ledger.holidays ?? [])
    .filter((holiday) => holiday.date.slice(0, 7) === month)
    .sort((a, b) => a.date.localeCompare(b.date));
  const holidaysByDate = new Map(monthHolidays.map((holiday) => [holiday.date, holiday]));
  const existing = dialogDate ? holidaysByDate.get(dialogDate) : undefined;
  const summary = holidayMonthSummary(monthHolidays, month);
  const monthDate = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1);

  function openDate(date: string) {
    const holiday = holidaysByDate.get(date);
    setDialogDate(date);
    setType(holiday?.type ?? "office");
    setNote(holiday?.note ?? "");
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!dialogDate || !isISODate(dialogDate)) {
      toast.error("Choose a valid date.");
      return;
    }
    const trimmedNote = note.trim().slice(0, MAX_NOTE);
    const holiday: Holiday = {
      id: existing?.id ?? crypto.randomUUID(),
      date: dialogDate,
      type,
    };
    if (trimmedNote) holiday.note = trimmedNote;
    if (await ledger.saveHoliday(holiday)) {
      toast.success(existing ? "Holiday updated" : "Holiday added");
      setDialogDate(null);
    }
  }

  async function remove() {
    if (!existing) return;
    if (await ledger.deleteHoliday(existing.id)) {
      toast("Holiday removed");
      setDialogDate(null);
    }
  }

  return (
    <div className="space-y-4">
      <section className="grid gap-3 sm:grid-cols-3" aria-label={`${monthLabel(month)} holiday summary`}>
        <Panel className="p-4">
          <p className="text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase">
            Given by Office
          </p>
          <p className="mt-2 font-mono text-2xl font-medium tabular-nums">{summary.office}</p>
          <p className="mt-1 text-xs text-muted-foreground">Unlimited</p>
        </Panel>
        <QuotaCard title="Work from Home" quota={summary.wfh} />
        <QuotaCard title="Holiday taken by me" quota={summary.personal} />
      </section>

      <Panel title={`Calendar · ${monthLabel(month)}`} className="grid justify-items-center">
        <Calendar
          mode="single"
          month={monthDate}
          selected={undefined}
          onMonthChange={(next) =>
            navigate({ to: ".", search: (prev) => ({ ...prev, m: monthOfDate(next) }) })
          }
          onSelect={(_, date) => openDate(isoOfDate(date))}
          showOutsideDays={false}
          disableNavigation
          components={{
            DayButton: (props) => {
              const holiday = holidaysByDate.get(isoOfDate(props.day.date));
              return (
                <CalendarDayButton {...props}>
                  {props.children}
                  {holiday ? (
                    <span
                      className="size-1.5 rounded-full opacity-100"
                      style={{ backgroundColor: HOLIDAY_TYPES[holiday.type].color }}
                      aria-hidden
                    />
                  ) : null}
                </CalendarDayButton>
              );
            },
          }}
        />
        <ul className="flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
          {(Object.keys(HOLIDAY_TYPES) as HolidayType[]).map((holidayType) => (
            <li key={holidayType} className="inline-flex items-center gap-1.5">
              <span
                className="size-2 rounded-full"
                style={{ backgroundColor: HOLIDAY_TYPES[holidayType].color }}
                aria-hidden
              />
              {HOLIDAY_TYPES[holidayType].label}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Logged days">
        {monthHolidays.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No holidays logged for {monthLabel(month)}. Choose a date on the calendar to add one.
          </p>
        ) : (
          <ul className="divide-y divide-dashed divide-border">
            {monthHolidays.map((holiday) => (
              <li key={holiday.id}>
                <button
                  type="button"
                  className="-mx-2 grid w-[calc(100%+1rem)] cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md px-2 py-2.5 text-left text-sm transition-colors hover:bg-accent/50 focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-hidden"
                  onClick={() => openDate(holiday.date)}
                  aria-label={`Edit ${HOLIDAY_TYPES[holiday.type].label} for ${dayLabel(holiday.date)}`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: HOLIDAY_TYPES[holiday.type].color }}
                      aria-hidden
                    />
                    <span className="truncate font-medium">{dayLabel(holiday.date)}</span>
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {holiday.note || HOLIDAY_TYPES[holiday.type].label}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Dialog
        open={dialogDate !== null}
        onOpenChange={(open) => {
          if (!open) setDialogDate(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">
              {existing ? "Edit holiday" : "Add a holiday"}
            </DialogTitle>
            <DialogDescription>
              {dialogDate ? dayLabel(dialogDate) : "Choose a date"}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void save(event)} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="holiday-type">Type</Label>
              <Select value={type} onValueChange={(value) => setType(value as HolidayType)}>
                <SelectTrigger id="holiday-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(HOLIDAY_TYPES) as HolidayType[]).map((holidayType) => (
                    <SelectItem key={holidayType} value={holidayType}>
                      {HOLIDAY_TYPES[holidayType].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="holiday-note">Note (optional)</Label>
              <Input
                id="holiday-note"
                maxLength={MAX_NOTE}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              {existing ? (
                <Button type="button" variant="ghost" className="text-destructive" onClick={() => void remove()}>
                  <Trash2 /> Delete
                </Button>
              ) : (
                <span />
              )}
              <Button type="submit">
                {existing ? "Save changes" : <><Plus /> Add holiday</>}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function QuotaCard({
  title,
  quota,
}: {
  title: string;
  quota: { used: number; remaining: number; overLimit: boolean };
}) {
  return (
    <Panel className="p-4">
      <p className="text-xs font-medium tracking-[0.12em] text-muted-foreground uppercase">{title}</p>
      <p className="mt-2 font-mono text-2xl font-medium tabular-nums">
        {quota.used} / {MONTHLY_HOLIDAY_QUOTA}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{quota.remaining} remaining this month</p>
      {quota.overLimit ? (
        <span
          role="status"
          className="mt-2 inline-flex rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning"
        >
          Over monthly guideline
        </span>
      ) : null}
    </Panel>
  );
}
