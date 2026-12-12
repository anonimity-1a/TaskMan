import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Plus, Trash2, X } from "lucide-react";
import {
  addHabit,
  dayNumber,
  deleteHabit,
  formatPeriodRange,
  formatWeekSpan,
  orderedHabits,
  renameHabit,
  setHabitTracked,
  summarize,
  toggleHabitCheck,
  weekDates,
  weekdayShort,
} from "../habits.js";
import { addDays, startOfWeek } from "../dates.js";

const PERIODS = [
  ["week", "Week"],
  ["month", "Month"],
  ["half", "Half year"],
  ["year", "Year"],
];

export function HabitsView({ doc, today, weekStart, onChange }) {
  const [weekOffset, setWeekOffset] = useState(0);
  const [period, setPeriod] = useState("week");
  const [adding, setAdding] = useState(false);
  const anchor = addDays(startOfWeek(today, weekStart), weekOffset * 7);
  const dates = weekDates(anchor, weekStart);
  const habits = orderedHabits(doc);
  const summary = summarize(doc, period, anchor, today, weekStart);
  const docRef = useRef(doc);
  docRef.current = doc;
  const apply = (mutate) => {
    const current = docRef.current;
    const next = mutate(current);
    if (next === current) return;
    docRef.current = next;
    onChange(next);
  };

  return (
    <div className="space-y-5">
      <section className="tm-rule rounded-lg border bg-[var(--panel)] p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="tm-eyebrow">This week</h2>
            <p className="mt-1 text-sm text-neutral-300">{formatWeekSpan(dates[0], dates[6])}</p>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous week"
              onClick={() => setWeekOffset((value) => value - 1)}
              className="tm-rule rounded-md border p-1.5 text-neutral-300 hover:bg-white/5"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setWeekOffset(0)}
              disabled={weekOffset === 0}
              className="rounded-md px-2.5 py-1 text-sm text-neutral-300 hover:bg-white/5 disabled:pointer-events-none disabled:text-neutral-600"
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Next week"
              onClick={() => setWeekOffset((value) => value + 1)}
              className="tm-rule rounded-md border p-1.5 text-neutral-300 hover:bg-white/5"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-max border-separate border-spacing-0">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-[var(--panel)] py-2 pr-4 text-left text-xs font-medium text-neutral-500">
                  Habit
                </th>
                {dates.map((date) => {
                  const current = date === today;
                  return (
                    <th
                      key={date}
                      className={`w-14 px-1 py-2 text-center ${current ? "bg-[var(--accent)]/10 text-[var(--accent-text)]" : "text-neutral-500"}`}
                    >
                      <span className="block text-[11px] font-medium tracking-wide">{weekdayShort(date)}</span>
                      <span className="tm-mono mt-0.5 block text-sm text-neutral-200">{dayNumber(date)}</span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {habits.map((habit) => (
                <HabitRow
                  key={habit.id}
                  habit={habit}
                  dates={dates}
                  today={today}
                  checked={new Set(doc.checks?.[habit.id] ?? [])}
                  onRename={(name) => apply((current) => renameHabit(current, habit.id, name))}
                  onTracked={(tracked) => apply((current) => setHabitTracked(current, habit.id, tracked))}
                  onToggle={(date) => apply((current) => toggleHabitCheck(current, habit.id, date))}
                  onDelete={() => apply((current) => deleteHabit(current, habit.id))}
                />
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          onClick={() => setAdding(true)}
          disabled={habits.length >= 200}
          className="mt-4 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-neutral-300 hover:bg-white/5 disabled:pointer-events-none disabled:text-neutral-600"
        >
          <Plus className="size-4" />
          Add habit
        </button>
      </section>
      <Summary summary={summary} period={period} label={formatPeriodRange(period, anchor, weekStart)} onPeriod={setPeriod} />
      {adding ? (
        <AddHabitDialog
          onClose={() => setAdding(false)}
          onSubmit={(input) => {
            apply((current) => addHabit(current, input));
            setAdding(false);
          }}
        />
      ) : null}
    </div>
  );
}

function HabitRow({ habit, dates, today, checked, onRename, onTracked, onToggle, onDelete }) {
  const [name, setName] = useState(habit.name);
  const nameRef = useRef(name);
  const renameRef = useRef(onRename);
  nameRef.current = name;
  renameRef.current = onRename;
  useEffect(() => setName(habit.name), [habit.name]);
  useEffect(() => {
    const flush = () => renameRef.current(nameRef.current);
    window.addEventListener("pagehide", flush, true);
    return () => window.removeEventListener("pagehide", flush, true);
  }, []);
  useEffect(() => {
    if (name === habit.name) return undefined;
    const timer = setTimeout(() => renameRef.current(name), 400);
    return () => clearTimeout(timer);
  }, [habit.name, name]);
  const label = habit.name.trim() || "untitled habit";

  return (
    <tr className="group">
      <th className="sticky left-0 z-10 bg-[var(--panel)] py-2 pr-4 text-left align-middle font-normal">
        <div className="flex w-max items-center gap-2">
          <input
            value={name}
            maxLength={80}
            placeholder="Habit name"
            aria-label="Habit name"
            onChange={(event) => setName(event.target.value)}
            onBlur={() => onRename(name)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
            className="w-40 bg-transparent text-sm text-neutral-100 outline-none placeholder:text-neutral-600"
          />
          <TrackChoice tracked={habit.tracked} label={label} onChange={onTracked} />
          <button
            type="button"
            aria-label={`Remove ${label}`}
            onClick={onDelete}
            className="rounded-md p-1 text-neutral-500 opacity-70 hover:bg-white/5 hover:text-neutral-200 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      </th>
      {dates.map((date) => {
        const on = checked.has(date);
        const current = date === today;
        const future = date > today;
        return (
          <td key={date} className={`px-1 py-2 text-center ${current ? "bg-[var(--accent)]/10" : ""}`}>
            <button
              type="button"
              aria-pressed={on}
              aria-label={`${on ? "Done" : "Not done"}: ${label} on ${weekdayShort(date)} ${dayNumber(date)}`}
              onClick={() => onToggle(date)}
              className={`tm-check mx-auto flex size-8 items-center justify-center border-[1.5px] ${
                on
                  ? "border-transparent bg-[var(--accent)] text-[var(--on-accent)]"
                  : "border-neutral-600 text-transparent hover:bg-white/5 hover:text-neutral-400"
              } ${future && !on ? "opacity-45" : ""}`}
            >
              <Check className="size-4" strokeWidth={3} />
            </button>
          </td>
        );
      })}
    </tr>
  );
}

function TrackChoice({ tracked, label, onChange }) {
  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label={`Track habit for ${label}`}>
      <span className="text-[10px] font-medium tracking-wide text-neutral-500 uppercase">Track</span>
      {[
        [true, "Yes"],
        [false, "No"],
      ].map(([value, text]) => {
        const active = tracked === value;
        return (
          <button
            key={text}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(value)}
            className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
              active
                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                : "text-neutral-500 hover:bg-white/5 hover:text-neutral-200"
            }`}
          >
            {text}
          </button>
        );
      })}
    </div>
  );
}

function AddHabitDialog({ onClose, onSubmit }) {
  const [name, setName] = useState("");
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]" onMouseDown={onClose}>
      <form
        role="dialog"
        aria-labelledby="add-habit-title"
        className="tm-surface w-[min(26rem,calc(100%-1rem))] rounded-xl p-6 text-neutral-100"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => event.preventDefault()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="tm-eyebrow">New</p>
            <h2 id="add-habit-title" className="mt-1 font-display text-xl font-bold tracking-tight text-[var(--title-ink)]">
              Add habit
            </h2>
          </div>
          <button type="button" aria-label="Close add habit" onClick={onClose} className="tm-rule rounded-md border p-1.5 text-neutral-400 hover:bg-white/5">
            <X className="size-4" />
          </button>
        </div>
        <label className="mt-5 block">
          <span className="text-sm font-medium">Name</span>
          <input
            autoFocus
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            aria-label="Habit name"
            placeholder="Workout, meds…"
            className="mt-2 w-full rounded-md border border-white/10 bg-[var(--field)] px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          />
        </label>
        <fieldset className="mt-5">
          <legend className="text-sm font-medium">Track habit?</legend>
          <p className="mt-1 text-xs text-neutral-500">Yes includes it in the week, month, half-year, and year summary.</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => onSubmit({ name, tracked: true })}
              className="rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
            >
              Yes
            </button>
            <button
              type="button"
              onClick={() => onSubmit({ name, tracked: false })}
              className="tm-rule rounded-md border px-4 py-2 text-sm font-medium text-neutral-200 hover:bg-white/5"
            >
              No
            </button>
          </div>
        </fieldset>
      </form>
    </div>
  );
}

function Summary({ summary, period, label, onPeriod }) {
  const total = summary.done + summary.missed;
  const percent = total ? Math.round((summary.done / total) * 100) : 0;
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const doneLength = total ? (summary.done / total) * circumference : 0;

  return (
    <section className="tm-rule rounded-lg border bg-[var(--panel)] p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="tm-eyebrow">Summary</h2>
          <p className="mt-1 text-sm text-neutral-300">{label}</p>
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Summary period">
          {PERIODS.map(([id, text]) => (
            <button
              key={id}
              type="button"
              aria-pressed={period === id}
              onClick={() => onPeriod(id)}
              className={`rounded-md px-2.5 py-1 text-sm ${
                period === id
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "text-neutral-400 hover:bg-white/5 hover:text-neutral-200"
              }`}
            >
              {text}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-6 grid gap-8 md:grid-cols-[16rem_1fr] md:items-center">
        <div className="flex items-center gap-4">
          <svg viewBox="0 0 120 120" className="size-32 shrink-0" role="img" aria-label={`${summary.done} done, ${summary.missed} not done`}>
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke="color-mix(in srgb, var(--title-ink) 14%, transparent)"
              strokeWidth="12"
            />
            {doneLength > 0 ? (
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="12"
                strokeDasharray={`${doneLength} ${circumference}`}
                transform="rotate(-90 60 60)"
              />
            ) : null}
            <text x="60" y="58" textAnchor="middle" fill="var(--title-ink)" fontSize="22" fontWeight="700">
              {total ? `${percent}%` : "–"}
            </text>
            <text x="60" y="74" textAnchor="middle" fill="currentColor" opacity="0.55" fontSize="10">
              done
            </text>
          </svg>
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-neutral-500">Done</dt>
              <dd className="tm-mono text-lg font-semibold text-neutral-100">{summary.done}</dd>
            </div>
            <div>
              <dt className="text-neutral-500">Not done</dt>
              <dd className="tm-mono text-lg font-semibold text-neutral-100">{summary.missed}</dd>
            </div>
          </dl>
        </div>
        <div>
          {summary.byHabit.length === 0 ? (
            <p className="text-sm text-neutral-500">
              Turn Track habit to Yes and give the row a name. Only those habits appear here.
            </p>
          ) : (
            <ul className="space-y-4">
              {summary.byHabit.map((habit) => (
                <li key={habit.id} className="text-sm">
                  <div className="flex items-center gap-3">
                    <span className="min-w-0 flex-1 truncate text-neutral-200">{habit.name}</span>
                    <span className="tm-mono text-neutral-400">
                      {habit.done}/{habit.total}
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/5">
                    <div
                      className="h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${habit.total ? (habit.done / habit.total) * 100 : 0}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {summary.byHabit.length > 0 && total === 0 ? (
            <p className="mt-4 text-sm text-neutral-500">No days in this period count yet.</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
