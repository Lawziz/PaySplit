const PAY_CYCLE_TIME_ZONE = "Africa/Lagos";

function lagosDateParts(now: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: PAY_CYCLE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value("year"), month: value("month"), day: value("day") };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dateString(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function getLagosToday(now = new Date()): string {
  const { year, month, day } = lagosDateParts(now);
  return dateString(year, month, day);
}

export function isPayCycleDue(expectedDay: number, now = new Date()): boolean {
  if (!Number.isInteger(expectedDay) || expectedDay < 1 || expectedDay > 31) {
    throw new Error("Expected salary day must be between 1 and 31.");
  }
  const { year, month, day } = lagosDateParts(now);
  return day === Math.min(expectedDay, daysInMonth(year, month));
}

export function nextExpectedSalaryDate(expectedDay: number, now = new Date()): string {
  if (!Number.isInteger(expectedDay) || expectedDay < 1 || expectedDay > 31) {
    throw new Error("Expected salary day must be between 1 and 31.");
  }
  const { year, month, day } = lagosDateParts(now);
  let targetYear = year;
  let targetMonth = month;
  let targetDay = Math.min(expectedDay, daysInMonth(year, month));
  if (targetDay < day) {
    targetMonth += 1;
    if (targetMonth > 12) {
      targetMonth = 1;
      targetYear += 1;
    }
    targetDay = Math.min(expectedDay, daysInMonth(targetYear, targetMonth));
  }
  return dateString(targetYear, targetMonth, targetDay);
}
