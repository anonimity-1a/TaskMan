import { addDays, localISODate, normalizeDate, startOfWeek, weekdayIndex } from "./dates.js";

const clip = (value, max) => String(value ?? "").trim().slice(0, max);

const habitById = (doc, id) => (doc.habits ?? []).find((habit) => habit.id === id) ?? null;

export const orderedHabits = (doc) =>
  [...(doc.habits ?? [])].sort(
    (left, right) => left.order - right.order || left.createdOn.localeCompare(right.createdOn) || left.id.localeCompare(right.id),
  );

export const addHabit = (doc, input) => {
  const tracked = input?.tracked;
  if (tracked !== true && tracked !== false) return doc;
  if ((doc.habits ?? []).length >= 200) return doc;
  const order = (doc.habits ?? []).reduce((max, habit) => Math.max(max, habit.order ?? 0), 0) + 1;
  return {
    ...doc,
    habits: [
      ...(doc.habits ?? []),
      {
        id: crypto.randomUUID(),
        name: clip(input?.name, 80),
        order,
        createdOn: localISODate(),
        tracked,
      },
    ],
  };
};

export const renameHabit = (doc, id, name) => {
  const current = habitById(doc, id);
  const next = clip(name, 80);
  if (!current || current.name === next) return doc;
  return {
    ...doc,
    habits: doc.habits.map((habit) => (habit.id === id ? { ...habit, name: next } : habit)),
  };
};

export const setHabitTracked = (doc, id, tracked) => {
  const current = habitById(doc, id);
  const next = tracked === true;
  if (!current || current.tracked === next) return doc;
  return {
    ...doc,
    habits: doc.habits.map((habit) => (habit.id === id ? { ...habit, tracked: next } : habit)),
  };
};

export const deleteHabit = (doc, id) => {
  if (!habitById(doc, id)) return doc;
  const checks = { ...(doc.checks ?? {}) };
  delete checks[id];
  return {
    ...doc,
    habits: doc.habits.filter((habit) => habit.id !== id),
    checks,
  };
};

export const toggleHabitCheck = (doc, id, date) => {
  if (!habitById(doc, id) || !normalizeDate(date)) return doc;
  const current = new Set(doc.checks?.[id] ?? []);
  if (current.has(date)) current.delete(date);
  else current.add(date);
  const dates = [...current].sort();
  const checks = { ...(doc.checks ?? {}) };
  if (dates.length) checks[id] = dates;
  else delete checks[id];
  return { ...doc, checks };
};

export const weekDates = (anchor, weekStart) => {
  const start = startOfWeek(anchor, weekStart);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
};

const pad = (value) => String(value).padStart(2, "0");

const dateParts = (iso) => iso.split("-").map(Number);

export const periodRange = (period, anchor, weekStart) => {
  const [year, month] = dateParts(anchor);
  if (period === "month") {
    const last = new Date(year, month, 0).getDate();
    return { start: `${anchor.slice(0, 7)}-01`, end: `${anchor.slice(0, 7)}-${pad(last)}` };
  }
  if (period === "half") {
    if (month <= 6) return { start: `${year}-01-01`, end: `${year}-06-30` };
    return { start: `${year}-07-01`, end: `${year}-12-31` };
  }
  if (period === "year") return { start: `${year}-01-01`, end: `${year}-12-31` };
  const start = startOfWeek(anchor, weekStart);
  return { start, end: addDays(start, 6) };
};

const eachDate = (start, end) => {
  const dates = [];
  let cursor = start;
  while (cursor <= end && dates.length < 400) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
};

export const summarize = (doc, period, anchor, today, weekStart) => {
  const range = periodRange(period, anchor, weekStart);
  const counted = eachDate(range.start, range.end);
  let done = 0;
  let missed = 0;
  const byHabit = orderedHabits(doc)
    .filter((habit) => habit.tracked && habit.name.trim())
    .map((habit) => {
      const ticks = new Set(doc.checks?.[habit.id] ?? []);
      let habitDone = 0;
      let habitMissed = 0;
      for (const day of counted) {
        if (day < habit.createdOn || day > today) continue;
        if (ticks.has(day)) habitDone += 1;
        else habitMissed += 1;
      }
      done += habitDone;
      missed += habitMissed;
      return {
        id: habit.id,
        name: habit.name,
        done: habitDone,
        missed: habitMissed,
        total: habitDone + habitMissed,
      };
    });
  return { done, missed, byHabit, start: range.start, end: range.end };
};

const monthName = (iso, options) => {
  const [year, month, day] = dateParts(iso);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, options);
};

export const formatWeekSpan = (start, end) => {
  if (start.slice(0, 7) === end.slice(0, 7)) {
    return `${Number(start.slice(8))} – ${Number(end.slice(8))} ${monthName(start, { month: "short" })} ${start.slice(0, 4)}`;
  }
  const full = { day: "numeric", month: "short", year: "numeric" };
  return `${monthName(start, full)} – ${monthName(end, full)}`;
};

export const formatPeriodRange = (period, anchor, weekStart) => {
  const { start, end } = periodRange(period, anchor, weekStart);
  if (period === "year") return start.slice(0, 4);
  if (period === "half") return Number(start.slice(5, 7)) === 1 ? `Jan–Jun ${start.slice(0, 4)}` : `Jul–Dec ${start.slice(0, 4)}`;
  if (period === "month") return monthName(start, { month: "long", year: "numeric" });
  return formatWeekSpan(start, end);
};

export const weekdayShort = (iso) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekdayIndex(iso)];

export const dayNumber = (iso) => Number(iso.slice(8));

const disciplineParts = (doc) => ({
  habits: [...(doc?.habits ?? [])]
    .map((habit) => ({
      id: habit?.id ?? "",
      name: habit?.name ?? "",
      order: habit?.order ?? 0,
      tracked: habit?.tracked === true,
      createdOn: habit?.createdOn ?? "",
    }))
    .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id)),
  checks: Object.keys(doc?.checks ?? {})
    .sort()
    .map((id) => [id, [...(doc.checks[id] ?? [])].filter((date) => typeof date === "string").sort()]),
});

export const disciplineSignature = (doc) => JSON.stringify(disciplineParts(doc));

export const withDiscipline = (serverDoc, localDoc) => ({
  ...serverDoc,
  habits: localDoc?.habits ?? serverDoc?.habits ?? [],
  checks: localDoc?.checks ?? {},
});

// A pending local copy is the edit that never reached the server, or that lost a race with an older save.
export const pendingDocument = (cached, server) => {
  if (!cached?.pending || !cached.document || !server?.document) return null;
  if (server.revision === cached.revision) {
    return JSON.stringify(cached.document) === JSON.stringify(server.document) ? null : cached.document;
  }
  if (disciplineSignature(cached.document) === disciplineSignature(server.document)) return null;
  return withDiscipline(server.document, cached.document);
};
