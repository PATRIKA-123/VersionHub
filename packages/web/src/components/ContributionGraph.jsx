import { useMemo, useState } from "react";
import { GitCommit, GitBranch, BookMarked, ChevronDown } from "lucide-react";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DAY_HEADERS = ["S", "M", "T", "W", "T", "F", "S"];

const HEATMAP_LEVELS = [
  "bg-slate-200/70 border-slate-300/40",
  "bg-violet-200 border-violet-300/60",
  "bg-violet-400 border-violet-500/50",
  "bg-violet-600 border-violet-700/60",
  "bg-violet-900 border-violet-950/60",
];

function getLevel(count) {
  if (!count || count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 9) return 3;
  return 4;
}

export default function ContributionGraph({
  contributions = [], // [{ date: "2026-12-27", count: 4 }]
  activities = [],    // [{ id, type: "commit" | "repo" | "branch", repo, message, count, date, branch }]
}) {
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [selectedDate, setSelectedDate] = useState(null);
  const [selectedMonth, setSelectedMonth] = useState(null); // 0-11 or null for all

  // Build 12 separate month blocks for selectedYear
  const { monthBlocks, totalContributions } = useMemo(() => {
    const countMap = new Map();
    contributions.forEach((item) => {
      if (item?.date) {
        countMap.set(item.date, (countMap.get(item.date) || 0) + (item.count || 0));
      }
    });

    let yearTotal = 0;
    const blocks = MONTHS.map((name, monthIdx) => {
      const firstDay = new Date(selectedYear, monthIdx, 1);
      const daysInMonth = new Date(selectedYear, monthIdx + 1, 0).getDate();
      const startWeekday = firstDay.getDay(); // 0 (Sun) - 6 (Sat)

      const cells = [];
      let monthTotal = 0;

      // Empty leading slots to align day 1 under the right weekday
      for (let i = 0; i < startWeekday; i++) {
        cells.push({ empty: true, key: `empty-${monthIdx}-${i}` });
      }

      for (let day = 1; day <= daysInMonth; day++) {
        const mm = String(monthIdx + 1).padStart(2, "0");
        const dd = String(day).padStart(2, "0");
        const dateKey = `${selectedYear}-${mm}-${dd}`;
        const count = countMap.get(dateKey) || 0;
        monthTotal += count;
        yearTotal += count;

        cells.push({
          empty: false,
          day,
          date: dateKey,
          count,
          level: getLevel(count),
        });
      }

      return { name, monthIdx, cells, monthTotal };
    });

    return { monthBlocks: blocks, totalContributions: yearTotal };
  }, [contributions, selectedYear]);

  const visibleActivities = useMemo(() => {
    if (selectedDate) {
      return activities.filter((a) => a?.date?.slice(0, 10) === selectedDate);
    }
    if (selectedMonth !== null) {
      const prefix = `${selectedYear}-${String(selectedMonth + 1).padStart(2, "0")}`;
      return activities.filter((a) => a?.date?.startsWith(prefix));
    }
    return activities;
  }, [activities, selectedDate, selectedMonth, selectedYear]);

  return (
    <div className="space-y-6">
      {/* MONTH-WISE CONTRIBUTION GRID */}
      <div className="rounded-2xl border border-white/80 bg-white/75 p-5 shadow-sm backdrop-blur-xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {totalContributions.toLocaleString()} contributions in {selectedYear}
            </h2>
            <p className="text-[11px] text-slate-500">
              Click a month or day to filter your contribution activity below.
            </p>
          </div>

          {/* Year Selector */}
          <div className="relative">
            <select
              value={selectedYear}
              onChange={(e) => {
                setSelectedYear(Number(e.target.value));
                setSelectedDate(null);
                setSelectedMonth(null);
              }}
              className="appearance-none rounded-xl border border-slate-200 bg-white pl-3 pr-8 py-1.5 text-xs font-medium text-slate-700 outline-none focus:border-violet-500"
            >
              {[currentYear, currentYear - 1, currentYear - 2].map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          </div>
        </div>

        {/* 12 Month Cards Grid */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {monthBlocks.map((month) => {
            const isMonthSelected = selectedMonth === month.monthIdx && !selectedDate;
            return (
              <div
                key={month.name}
                className={`rounded-xl border p-3 transition ${
                  isMonthSelected
                    ? "border-violet-400 bg-violet-50/60"
                    : "border-slate-200/70 bg-white/60"
                }`}
              >
                {/* Month Header */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDate(null);
                    setSelectedMonth((prev) =>
                      prev === month.monthIdx ? null : month.monthIdx
                    );
                  }}
                  className="mb-2 flex w-full items-center justify-between text-left"
                >
                  <span className="text-xs font-semibold text-slate-800 hover:text-violet-600">
                    {month.name.slice(0, 3)}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {month.monthTotal} commits
                  </span>
                </button>

                {/* Weekday Header */}
                <div className="mb-1 grid grid-cols-7 gap-1 text-center text-[9px] font-medium text-slate-400">
                  {DAY_HEADERS.map((d, i) => (
                    <span key={i}>{d}</span>
                  ))}
                </div>

                {/* Days Grid */}
                <div className="grid grid-cols-7 gap-1">
                  {month.cells.map((cell) => {
                    if (cell.empty) {
                      return <span key={cell.key} className="h-3.5 w-3.5" />;
                    }
                    const isSelected = selectedDate === cell.date;
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        onClick={() => {
                          setSelectedMonth(null);
                          setSelectedDate((prev) => (prev === cell.date ? null : cell.date));
                        }}
                        title={`${cell.count} contributions on ${cell.date}`}
                        className={`h-3.5 w-full rounded-[4px] border transition ${HEATMAP_LEVELS[cell.level]} ${
                          isSelected
                            ? "ring-2 ring-violet-600 ring-offset-1"
                            : "hover:scale-110"
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            {selectedDate ? (
              <>
                Filtered by <strong className="text-slate-800">{selectedDate}</strong>{" "}
                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  className="ml-1 text-violet-600 hover:underline"
                >
                  Clear
                </button>
              </>
            ) : selectedMonth !== null ? (
              <>
                Filtered by{" "}
                <strong className="text-slate-800">{MONTHS[selectedMonth]}</strong>{" "}
                <button
                  type="button"
                  onClick={() => setSelectedMonth(null)}
                  className="ml-1 text-violet-600 hover:underline"
                >
                  Clear
                </button>
              </>
            ) : (
              `Showing all ${selectedYear}`
            )}
          </span>
          <div className="flex items-center gap-1.5 text-[10px]">
            <span>Less</span>
            {HEATMAP_LEVELS.map((cls, i) => (
              <span key={i} className={`h-2.5 w-2.5 rounded-[3px] border ${cls}`} />
            ))}
            <span>More</span>
          </div>
        </div>
      </div>

      {/* CONTRIBUTION ACTIVITY TIMELINE */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Contribution activity</h3>

        {visibleActivities.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center">
            <GitCommit className="mx-auto h-6 w-6 text-slate-400" />
            <p className="mt-2 text-xs font-semibold text-slate-700">
              No activity recorded
              {selectedDate
                ? ` on ${selectedDate}`
                : selectedMonth !== null
                ? ` in ${MONTHS[selectedMonth]} ${selectedYear}`
                : ` in ${selectedYear}`}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Commits, new repositories, and branch pushes from your backend will appear here.
            </p>
          </div>
        ) : (
          <div className="relative ml-2 space-y-4 border-l-2 border-violet-200 pl-5">
            {visibleActivities.map((act) => {
              const Icon =
                act.type === "repo"
                  ? BookMarked
                  : act.type === "branch"
                  ? GitBranch
                  : GitCommit;
              return (
                <div
                  key={act.id}
                  className="relative rounded-2xl border border-white/80 bg-white/75 p-4 shadow-sm backdrop-blur-xl"
                >
                  <span className="absolute -left-[29px] top-4 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-violet-100 text-violet-700">
                    <Icon className="h-3 w-3" />
                  </span>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <p className="font-medium text-slate-800">
                      {act.message || `Updated ${act.repo}`}
                    </p>
                    <span className="font-mono text-[10px] text-slate-400">
                      {act.date?.slice(0, 10)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-3 text-[11px] text-slate-500">
                    <span className="font-mono text-violet-600">{act.repo}</span>
                    {act.branch && <span>on {act.branch}</span>}
                    {act.count > 0 && <span>{act.count} commits</span>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
