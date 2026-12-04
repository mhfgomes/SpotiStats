"use client";

import { useId, useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const monthFormat = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "full" });
const weekdays = Array.from({ length: 7 }, (_, index) =>
  weekdayFormat.format(new Date(2024, 0, index + 7))
);

function monthStart(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function dayKey(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function formatSnapshotDate(timestamp: number) {
  return new Date(timestamp).toLocaleDateString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function SnapshotPicker({
  value,
  onChange,
  snapshots,
  disabled = false,
}: {
  value: string;
  onChange: (value: string) => void;
  snapshots: Array<{ syncedAt: number }>;
  disabled?: boolean;
}) {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => monthStart(new Date()));
  const isLive = value === "now";
  const timestamps = snapshots.map(({ syncedAt }) => syncedAt).sort((a, b) => b - a);
  const today = new Date();
  const todayKey = dayKey(today);
  const currentMonth = monthStart(today);
  const firstMonth = monthStart(new Date(timestamps.at(-1) ?? currentMonth)).getTime();
  const lastMonth = Math.max(currentMonth.getTime(), monthStart(new Date(timestamps[0] ?? currentMonth)).getTime());
  const savedDays = new Map<number, number>();

  for (const timestamp of timestamps) {
    const key = dayKey(new Date(timestamp));
    const first = savedDays.get(key);
    if (first === undefined || timestamp < first) savedDays.set(key, timestamp);
  }

  function changeMonth(offset: number) {
    setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1));
  }

  function selectSnapshot(next: string) {
    onChange(next);
    setOpen(false);
  }

  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();

  return (
    <Popover.Root
      open={open && !disabled}
      onOpenChange={(next) => {
        if (next) {
          const focus = isLive ? timestamps[0] ?? currentMonth.getTime() : Number(value);
          setMonth(monthStart(new Date(focus)));
        }
        setOpen(next);
      }}
    >
      <Popover.Trigger asChild>
        <Button type="button" variant="outline" className="shrink-0 rounded-lg" disabled={disabled}>
          <CalendarDays className="size-4 text-spotify-green" aria-hidden="true" />
          <span className="sr-only">Snapshot date, </span>
          {isLive ? "Now" : formatSnapshotDate(Number(value))}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          collisionPadding={12}
          aria-label="Snapshot calendar"
          className="z-50 w-80 max-w-[var(--radix-popover-content-available-width)] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto rounded-2xl border border-white/10 bg-spotify-dark p-4 text-white shadow-2xl shadow-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 id={titleId} className="pl-1 text-base font-bold tracking-tight" aria-live="polite">
              {monthFormat.format(month)}
            </h2>
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Previous month" disabled={month.getTime() <= firstMonth} onClick={() => changeMonth(-1)}>
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Next month" disabled={month.getTime() >= lastMonth} onClick={() => changeMonth(1)}>
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div role="group" aria-labelledby={titleId} className="grid grid-cols-7 gap-y-1 text-center">
            {weekdays.map((weekday, index) => (
              <span key={index} className="pb-1.5 text-xs font-medium text-spotify-subtext">{weekday}</span>
            ))}
            {Array.from({ length: month.getDay() }, (_, index) => <span key={`blank-${index}`} aria-hidden="true" />)}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const day = index + 1;
              const date = new Date(month.getFullYear(), month.getMonth(), day);
              const key = date.getTime();
              const snapshot = savedDays.get(key);
              const isToday = key === todayKey;

              if (snapshot === undefined) {
                return (
                  <span
                    key={day}
                    className={cn(
                      "mx-auto grid size-10 place-items-center rounded-full text-sm tabular-nums text-white/30",
                      isToday && "ring-1 ring-inset ring-white/25",
                    )}
                  >
                    {day}
                  </span>
                );
              }

              const selected = String(snapshot) === value;

              return (
                <button
                  key={day}
                  type="button"
                  aria-label={`${dayFormat.format(date)}, saved snapshot`}
                  aria-pressed={selected}
                  className={cn(
                    "relative mx-auto grid size-10 cursor-pointer place-items-center rounded-full text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-spotify-green focus-visible:ring-offset-2 focus-visible:ring-offset-spotify-dark",
                    selected
                      ? "bg-spotify-green text-black hover:bg-[#1ed760]"
                      : "text-white hover:bg-white/10",
                    isToday && !selected && "ring-1 ring-inset ring-white/25",
                  )}
                  onClick={() => selectSnapshot(String(snapshot))}
                >
                  <span className="-translate-y-0.5">{day}</span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full",
                      selected ? "bg-black" : "bg-spotify-green",
                    )}
                  />
                </button>
              );
            })}
          </div>
          {timestamps.length === 0 && (
            <p className="mt-3 rounded-lg bg-white/5 px-3 py-2 text-sm text-spotify-subtext">
              No saved snapshots yet. Days with a snapshot get a green dot.
            </p>
          )}
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
            <span className="flex items-center gap-2 pl-1 text-xs text-spotify-subtext">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-spotify-green" />
              Saved snapshot
            </span>
            <Button type="button" variant={isLive ? "default" : "secondary"} size="sm" aria-pressed={isLive} onClick={() => selectSnapshot("now")}>
              Now
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
