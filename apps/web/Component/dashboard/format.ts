import type { Activity } from "../rooms/api";

const DAY = 24 * 60 * 60_000;

/** How many midnights lie between then and now. */
function daysAgo(date: Date, now: Date) {
  const midnight = (day: Date) => new Date(day).setHours(0, 0, 0, 0);
  return Math.round((midnight(now) - midnight(date)) / DAY);
}

export function dayName(value: string, now = new Date()) {
  const date = new Date(value);
  const days = daysAgo(date, now);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return date.toLocaleDateString("en-GB", { weekday: "long" });
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

export function timeAgo(value: string, now = new Date()) {
  const minutes = Math.floor((now.getTime() - Date.parse(value)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  const day = dayName(value, now);
  return day.charAt(0).toUpperCase() + day.slice(1);
}

export function describe(entry: Activity, ownId: number | null) {
  const who = entry.userId === ownId ? "You" : entry.name;
  if (entry.verb === "cleared") return `${who} cleared the canvas`;
  const { count, noun } = entry;
  const thing =
    noun === "text"
      ? count === 1
        ? "some text"
        : `${count} texts`
      : count === 1
        ? `${noun === "image" ? "an" : "a"} ${noun}`
        : `${count} ${noun}s`;
  return `${who} ${entry.verb} ${thing}`;
}
