import { useEffect, useState } from "react";

/** A day starts at 5:00: playing after midnight still counts as the day before. */
const DAY_START_HOUR = 5;

export const dayStart = (now: number) => {
  const start = new Date(now);
  if (start.getHours() < DAY_START_HOUR) start.setDate(start.getDate() - 1);
  return start.setHours(DAY_START_HOUR, 0, 0, 0);
};

/** When today started; goes on to the next day while the page stays open. */
export function useDayStart() {
  const [start, setStart] = useState(() => dayStart(Date.now()));
  useEffect(() => {
    const id = setInterval(() => setStart(dayStart(Date.now())), 10_000);
    return () => clearInterval(id);
  }, []);
  return start;
}
