import { useMemo, useState } from 'react';
import { WarningIcon } from '../../components/Icons';
import { parseDate } from '../../utils/alertRules';
import './GanttChart.css';

// Timeline (Gantt) view of a workspace's tasks. Each bar runs from the day a task was created to its
// deadline; rows are grouped by status in board order. Tasks without a deadline are listed without a bar.

const DAY = 24 * 60 * 60 * 1000;
const PRIORITY_RANK = { High: 0, Medium: 1, Low: 2 };

const startOfDay = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
};
const addDays = (date, n) => new Date(date.getTime() + n * DAY);
const dayDiff = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);
const fmt = (date, opts) => date.toLocaleDateString(undefined, opts);
const fmtShort = (date) => fmt(date, { month: 'short', day: 'numeric' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// Axis ticks sized to the visible span: days, weeks (Mondays) or months (1st of the month)
function buildTicks(min, max) {
  const span = dayDiff(min, max);
  const ticks = [];
  if (span <= 21) {
    for (let d = new Date(min); d <= max; d = addDays(d, 1)) {
      ticks.push({ date: new Date(d), label: fmt(d, { day: 'numeric' }), major: d.getDate() === 1 || ticks.length === 0 });
    }
  } else if (span <= 120) {
    let d = new Date(min);
    while (d.getDay() !== 1) d = addDays(d, 1);
    for (; d <= max; d = addDays(d, 7)) ticks.push({ date: new Date(d), label: fmtShort(d) });
  } else {
    let d = new Date(min.getFullYear(), min.getMonth() + 1, 1);
    for (; d <= max; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
      ticks.push({ date: new Date(d), label: fmt(d, { month: 'short', year: d.getMonth() === 0 ? 'numeric' : undefined }) });
    }
  }
  return ticks;
}

function GanttChart({ tasks, columns, getAlert, onEdit, today }) {
  const [hover, setHover] = useState(null); // { task, x, y } in chart coordinates

  // Start = creation day (clamped to the deadline so a bar never runs backwards); end = deadline
  const items = useMemo(
    () =>
      tasks.map((task) => {
        const end = task.deadline ? startOfDay(task.deadline) : null;
        let start = parseDate(task.row?.created_at);
        start = start && !Number.isNaN(start.getTime()) ? startOfDay(start) : end;
        if (start && end && start > end) start = end;
        return { task, start, end, alert: getAlert(task) };
      }),
    [tasks, getAlert]
  );

  const scheduled = items.filter((i) => i.end);

  // Visible date range: every bar plus today, with a little breathing room on both sides
  const { min, max, span } = useMemo(() => {
    const dates = [today, ...scheduled.flatMap((i) => [i.start, i.end])];
    const lo = addDays(new Date(Math.min(...dates)), -2);
    const hi = addDays(new Date(Math.max(...dates)), 3);
    return { min: lo, max: hi, span: dayDiff(lo, hi) + 1 };
  }, [scheduled, today]);

  const ticks = useMemo(() => buildTicks(min, max), [min, max]);
  const pos = (date) => (dayDiff(min, date) / span) * 100;
  const todayPct = pos(today) + 50 / span; // middle of today's column

  const groups = columns
    .map((col) => ({
      ...col,
      items: items
        .filter((i) => i.task.status === col.status)
        .sort(
          (a, b) =>
            (a.end ? 0 : 1) - (b.end ? 0 : 1) ||
            (a.end && b.end ? a.end - b.end : 0) ||
            (PRIORITY_RANK[a.task.priority] ?? 3) - (PRIORITY_RANK[b.task.priority] ?? 3)
        ),
    }))
    .filter((g) => g.items.length > 0);

  // Tooltip under the bar (or above it near the bottom of the chart), kept inside the chart horizontally
  const showTip = (item, e) => {
    const chart = e.currentTarget.closest('.gantt__inner').getBoundingClientRect();
    const bar = e.currentTarget.getBoundingClientRect();
    const rawX = bar.left - chart.left + Math.min(bar.width, 240) / 2;
    const x = Math.max(135, Math.min(rawX, chart.width - 135));
    const above = bar.bottom - chart.top + 110 > chart.height;
    const y = above ? bar.top - chart.top - 6 : bar.bottom - chart.top + 6;
    setHover({ item, x, y, above });
  };

  if (items.length === 0) {
    return <p className="gantt__empty">No tasks match the current filters.</p>;
  }

  return (
    <section className="gantt" aria-label="Task timeline">
      <div className="gantt__legend" aria-label="Legend">
        {columns.map((col) => (
          <span key={col.status} className="gantt__legend-item">
            <span className={`gantt__swatch gantt__swatch--${col.tone}`} /> {col.status}
          </span>
        ))}
        <span className="gantt__legend-item">
          <span className="gantt__swatch gantt__swatch--today" /> Today
        </span>
        <span className="gantt__legend-item">
          <span className="gantt__swatch gantt__swatch--overdue" /> Overdue
        </span>
        <span className="gantt__legend-note">Bars run from the day a task was created to its deadline.</span>
      </div>

      <div className="gantt__scroll">
        <div className="gantt__inner" onMouseLeave={() => setHover(null)}>
          {/* Axis */}
          <div className="gantt__row gantt__row--axis">
            <div className="gantt__label gantt__label--axis">Task</div>
            <div className="gantt__track">
              {ticks.map((t) => (
                <span key={t.date.getTime()} className="gantt__tick" style={{ left: `${pos(t.date)}%` }}>
                  {t.label}
                </span>
              ))}
              <span className="gantt__today-label" style={{ left: `${todayPct}%` }}>
                Today
              </span>
            </div>
          </div>

          {/* Gridlines and today marker behind every row */}
          <div className="gantt__grid" aria-hidden="true">
            {ticks.map((t) => (
              <span key={t.date.getTime()} className="gantt__gridline" style={{ left: `${pos(t.date)}%` }} />
            ))}
            <span className="gantt__today" style={{ left: `${todayPct}%` }} />
          </div>

          {groups.map((group) => (
            <div key={group.status} className={`gantt__group gantt__group--${group.tone}`}>
              <div className="gantt__row gantt__row--group">
                <div className="gantt__label gantt__group-title">
                  <span className="gantt__group-dot" />
                  {group.status}
                  <span className="gantt__group-count">{group.items.length}</span>
                </div>
                <div className="gantt__track" />
              </div>

              {group.items.map((item) => {
                const { task, start, end, alert } = item;
                const overdue = alert?.kind === 'overdue';
                const label = end
                  ? `${task.title}: ${task.status}, ${task.priority} priority, ${fmtShort(start)} to ${fmtShort(end)}${
                      overdue ? ', overdue' : ''
                    }. Open task`
                  : `${task.title}: ${task.status}, no deadline. Open task`;
                return (
                  <div key={task.task_id} className="gantt__row">
                    <div className="gantt__label" title={task.title}>
                      {overdue && <WarningIcon width={12} height={12} className="gantt__warn" aria-label="Overdue" />}
                      <span className="gantt__title">{task.title}</span>
                    </div>
                    <div className="gantt__track">
                      {end ? (
                        <button
                          type="button"
                          className={`gantt__bar ${overdue ? 'gantt__bar--overdue' : ''}`}
                          style={{
                            left: `${pos(start)}%`,
                            width: `${((dayDiff(start, end) + 1) / span) * 100}%`,
                          }}
                          aria-label={label}
                          onClick={() => onEdit(task)}
                          onMouseEnter={(e) => showTip(item, e)}
                          onFocus={(e) => showTip(item, e)}
                          onBlur={() => setHover(null)}
                        >
                          <span className="gantt__bar-fill" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="gantt__no-deadline"
                          aria-label={label}
                          onClick={() => onEdit(task)}
                        >
                          No deadline — click to set one
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}

          {hover && (
            <div
              className={`gantt__tooltip ${hover.above ? 'gantt__tooltip--above' : ''}`}
              role="tooltip"
              style={{ left: hover.x, top: hover.y }}
            >
              <p className="gantt__tooltip-title">{hover.item.task.title}</p>
              <p>
                {hover.item.task.status} · {hover.item.task.priority} priority
              </p>
              <p>
                {fmtShort(hover.item.start)} → {fmtShort(hover.item.end)} (
                {plural(dayDiff(hover.item.start, hover.item.end) + 1, 'day')})
              </p>
              {hover.item.alert && (
                <p className={`gantt__tooltip-alert gantt__tooltip-alert--${hover.item.alert.kind}`}>
                  {hover.item.alert.text}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default GanttChart;
