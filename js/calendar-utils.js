/* =============================================================
   Calendar helpers (pure functions, no DOM access)
   Loaded by calendar.html as a classic script and by tests via require().
   ============================================================= */

const FIXED_UPCOMING_MONTHS = 6;

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/\"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function formatEventCellHtml(eventValue) {
    const raw = String(eventValue ?? "").trim();
    const cleaned = raw.replace(/^\s*[o○]\s*/i, "").trim();
    return escapeHtml(cleaned || raw);
}

function parseYmdToLocalDate(dateStr) {
    // Expects YYYY-MM-DD. Uses local date to avoid timezone shifting and rejects overflow dates (e.g. Feb 30).
    const match = /^\s*(\d{4})-(\d{2})-(\d{2})\s*$/.exec(String(dateStr ?? ""));
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const d = new Date(year, month - 1, day);
    if (
        Number.isNaN(d.getTime()) ||
        d.getFullYear() !== year ||
        d.getMonth() !== month - 1 ||
        d.getDate() !== day
    ) {
        return null;
    }
    return d;
}

function formatSingleDate(d) {
    const weekday = ["日", "一", "二", "三", "四", "五", "六"][d.getDay()];
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return { y, m, dd, weekday, textFull: `${y}/${m}/${dd}(${weekday})`, textShort: `${m}/${dd}(${weekday})` };
}

function formatDateCellHtml(dateStr, endDateStr) {
    const startDate = parseYmdToLocalDate(dateStr);
    if (!startDate) return escapeHtml(dateStr);

    const startFmt = formatSingleDate(startDate);
    const endDate = endDateStr ? parseYmdToLocalDate(endDateStr) : null;
    if (!endDate) return escapeHtml(startFmt.textFull);

    const endFmt = formatSingleDate(endDate);
    const endText = startFmt.y === endFmt.y ? endFmt.textShort : endFmt.textFull;
    // Requirement: date on one line with '~' after date; end_date on the next line.
    return `${escapeHtml(startFmt.textFull)}~<br>${escapeHtml(endText)}`;
}

function compareByDateAsc(a, b) {
    const da = parseYmdToLocalDate(a?.date);
    const db = parseYmdToLocalDate(b?.date);
    if (da && db) return da.getTime() - db.getTime();
    if (da && !db) return -1;
    if (!da && db) return 1;
    return String(a?.date ?? "").localeCompare(String(b?.date ?? ""), "zh-Hant");
}

function startOfDay(now) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Adds `months` calendar months to a local date, clamping day-of-month to the target month's
 * last valid day (e.g. Aug 31 + 6 months -> Feb 28/29, never overflowing into March).
 */
function addMonthsClamped(baseDate, months) {
    const start = startOfDay(baseDate);
    const totalMonths = start.getFullYear() * 12 + start.getMonth() + months;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonthIdx = ((totalMonths % 12) + 12) % 12;
    const maxDayInTargetMonth = new Date(targetYear, targetMonthIdx + 1, 0).getDate();
    const clampedDay = Math.min(start.getDate(), maxDayInTargetMonth);
    return new Date(targetYear, targetMonthIdx, clampedDay);
}

function getUpcomingWindow(now = new Date(), months = FIXED_UPCOMING_MONTHS) {
    const windowStart = startOfDay(now);
    const windowEnd = addMonthsClamped(windowStart, months);
    const sFmt = formatSingleDate(windowStart);
    const eFmt = formatSingleDate(windowEnd);
    return {
        start: windowStart,
        end: windowEnd,
        label: `${sFmt.y}/${sFmt.m}/${sFmt.dd} ～ ${eFmt.y}/${eFmt.m}/${eFmt.dd}`
    };
}

/**
 * Filters events to the fixed upcoming `months` window (`[today, today + 6 months]` inclusive).
 * Multi-day events are included whenever `[effectiveStart, effectiveEnd]` overlaps `[windowStart, windowEnd]`.
 */
function filterUpcoming(events, now = new Date(), months = FIXED_UPCOMING_MONTHS) {
    const { start: windowStart, end: windowEnd } = getUpcomingWindow(now, months);

    return (events ?? []).filter(ev => {
        const effectiveStart = parseYmdToLocalDate(ev?.date);
        const effectiveEnd = parseYmdToLocalDate(ev?.end_date || ev?.date) || effectiveStart;
        if (!effectiveStart || !effectiveEnd) return false;
        return (
            effectiveEnd.getTime() >= windowStart.getTime() &&
            effectiveStart.getTime() <= windowEnd.getTime()
        );
    });
}

function getEventStatus(ev, now = new Date()) {
    const today = startOfDay(now);
    const effectiveStart = parseYmdToLocalDate(ev?.date);
    const effectiveEnd = parseYmdToLocalDate(ev?.end_date || ev?.date);
    const isPast = Boolean(effectiveEnd) && today.getTime() > effectiveEnd.getTime();
    const isToday = !isPast && Boolean(effectiveStart) && today.getTime() >= effectiveStart.getTime();
    return isPast ? "past" : (isToday ? "today" : "");
}

function buildEventCardHtml(ev, now = new Date()) {
    const activityHtml = formatEventCellHtml(ev?.event);
    const location = escapeHtml(ev?.location ?? "");
    const desc = escapeHtml(ev?.description ?? "");
    const notesHtml = [location, desc].filter(Boolean).join("<br>");
    const dateCell = formatDateCellHtml(ev?.date, ev?.end_date);
    const cls = getEventStatus(ev, now);

    return `
                    <div class="swim-event ${cls}">
                        <div class="swim-event-date">${dateCell}</div>
                        <div class="swim-event-body">
                            <div class="swim-event-title">${activityHtml}</div>
                            ${notesHtml ? `<div class="swim-event-note">${notesHtml}</div>` : ""}
                        </div>
                    </div>
                `;
}

function normalizeCalendarData(data) {
    if (!data || typeof data !== "object") {
        return { mainEvents: [], supplementEvents: [] };
    }

    // New format (preferred): { teamCalendar: [...], supplementCalendar: [...] }
    // Also accept a common misspelling: teamCaldendar
    const teamArr = Array.isArray(data.teamCalendar)
        ? data.teamCalendar
        : (Array.isArray(data.teamCaldendar) ? data.teamCaldendar : null);
    const supplementArr = Array.isArray(data.supplementCalendar) ? data.supplementCalendar : null;

    if (teamArr || supplementArr) {
        return {
            mainEvents: (teamArr ?? []).slice(),
            supplementEvents: (supplementArr ?? []).slice(),
        };
    }

    // Legacy format: { calendar: [...] } with optional `type`
    if (Array.isArray(data.calendar)) {
        const all = data.calendar.slice();
        const hasType = all.some(ev => ev && ev.type != null);

        if (!hasType) {
            return { mainEvents: all, supplementEvents: [] };
        }

        const supplementEvents = all.filter(ev => String(ev?.type ?? "").toLowerCase() === "supplement");
        const mainEvents = all.filter(ev => String(ev?.type ?? "").toLowerCase() !== "supplement");
        return { mainEvents, supplementEvents };
    }

    return { mainEvents: [], supplementEvents: [] };
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        FIXED_UPCOMING_MONTHS, escapeHtml, formatEventCellHtml, parseYmdToLocalDate,
        formatSingleDate, formatDateCellHtml, compareByDateAsc, addMonthsClamped,
        getUpcomingWindow, filterUpcoming, getEventStatus, buildEventCardHtml,
        normalizeCalendarData,
    };
}
