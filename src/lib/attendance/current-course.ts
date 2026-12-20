/** Dersin başlangıcından bu kadar dakika önce ders "şu anki ders" sayılır. */
export const CURRENT_COURSE_LEAD_MINUTES = 15;
/** Bitiş saati tanımlı olmayan bir slot, başlangıçtan bu kadar dakika sürer sayılır. */
const DEFAULT_SLOT_MINUTES = 60;

export type TodaySlot = { startTime: string; endTime?: string | null };

export type CurrentCourseCandidate = {
  id: string;
  todayScheduleLabel?: string;
  todaySlots?: TodaySlot[];
};

const istanbulTimeFormatter = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** İstanbul saatine göre "SS:DD". */
export function istanbulTimeOfDay(now = new Date()): string {
  return istanbulTimeFormatter.format(now);
}

function toMinutes(time: string): number {
  const [hours = "0", minutes = "0"] = time.split(":");
  return Number(hours) * 60 + Number(minutes);
}

/**
 * Panelde "Ders seçin" alanında kendiliğinden seçilecek dersi bulur.
 * Ders saati penceresinde (başlangıçtan 15 dk önce → bitiş) olan ders seçilir;
 * birden fazlaysa başlangıcı en yakın olan. Pencerede ders yoksa bugün tek ders
 * varsa o seçilir (saatsiz hazırlık dersleri dahil), yoksa seçim boş kalır.
 */
export function pickCurrentCourseId(courses: CurrentCourseCandidate[], timeOfDay: string): string {
  const now = toMinutes(timeOfDay);
  let best: { id: string; distance: number } | undefined;

  for (const course of courses) {
    for (const slot of course.todaySlots ?? []) {
      const start = toMinutes(slot.startTime);
      const end = slot.endTime ? toMinutes(slot.endTime) : start + DEFAULT_SLOT_MINUTES;
      if (now < start - CURRENT_COURSE_LEAD_MINUTES || now > end) continue;
      const distance = Math.abs(now - start);
      if (!best || distance < best.distance) best = { id: course.id, distance };
    }
  }
  if (best) return best.id;

  const todayCourses = courses.filter((course) => course.todayScheduleLabel);
  return todayCourses.length === 1 ? todayCourses[0].id : "";
}
