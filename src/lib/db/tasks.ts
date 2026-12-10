// 由 db.ts 拆分而来（2026-08-27）。**这一份是「角色 / 任务 / 习惯 / 目标」。**
// 拆分方式：节体逐字节搬运，没有任何逻辑改动；调用方一律 `from './db'`（走 index 再导出），
// 所以拆分本身对调用点是透明的。要加新函数，放进主题最贴近的那一份，别再堆回一个大文件。

import { todayStr, isoWeekday, addDays } from '../date';
import type { Goal, Task, Habit, Priority, CognitiveLoad } from '../types';
import { getDb } from './core';


// ---------- 角色 ----------
// 【2026-08-23 清理】listRoles 已删：全仓零调用。roles 表一直只被 tasks/goals 按 role_id 引用，
// 从来没有页面列过角色清单。表和数据都留着，真要列时照表再写一行 select 即可。

// ---------- 任务 ----------
const PRIO_ORDER = "CASE priority WHEN 'high' THEN 0 WHEN 'mid' THEN 1 ELSE 2 END";

export async function tasksForDate(date: string): Promise<Task[]> {
  const db = await getDb();
  return db.select<Task[]>(
    `SELECT * FROM tasks WHERE scheduled_date = $1 AND status != 'dropped'
     ORDER BY ${PRIO_ORDER}, id`,
    [date],
  );
}

export async function addTask(t: {
  title: string; date: string; role_id?: number | null;
  priority?: Priority; cognitive_load?: CognitiveLoad; est_minutes?: number | null;
}): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO tasks (title, scheduled_date, role_id, priority, cognitive_load, est_minutes)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [t.title, t.date, t.role_id ?? null, t.priority ?? 'mid', t.cognitive_load ?? 'medium', t.est_minutes ?? null],
  );
}

// 【2026-08-23 清理】setTaskStatus / moveTaskToDate / updateTask / deleteTask 四个任务写操作已删：
// 全仓零调用——勾选、改期、编辑、删除的入口都在任务页那条线上，而那条线已经没有路由了。
// tasks 表照旧被 tasksForDate / addTask / rolloverOpenTasks 读写，删掉的只是没有入口的写路径；
// 要重新做任务页时按表结构照 addTask 的样子再写一遍即可，别以为这些能力从来没有过。

// 跨日顺延：只移动功能启用/上次处理之后的未完成任务，保留原 id，避免复制和历史积压突然灌满今日页。
export async function rolloverOpenTasks(fromDate: string, toDate: string): Promise<number> {
  if (!fromDate || !toDate || fromDate >= toDate) return 0;
  const db = await getDb();
  // 同一任务若已有一条待回答原因，就不在每次跨日重复追问；答过后仍没完成，下一次顺延会重新问。
  await db.execute(
    `INSERT OR IGNORE INTO task_rollover_reviews (task_id, from_date, to_date)
     SELECT t.id, t.scheduled_date, $1 FROM tasks t
     WHERE t.scheduled_date >= $2 AND t.scheduled_date < $1
       AND t.status IN ('todo','doing')
       AND NOT EXISTS (
         SELECT 1 FROM task_rollover_reviews r
         WHERE r.task_id = t.id AND r.answered_at IS NULL
       )`,
    [toDate, fromDate],
  );
  const res = await db.execute(
    `UPDATE tasks
     SET scheduled_date = $1,
         status = CASE WHEN status = 'doing' THEN 'todo' ELSE status END
     WHERE scheduled_date >= $2 AND scheduled_date < $1
       AND status IN ('todo','doing')`,
    [toDate, fromDate],
  );
  return Number(res.rowsAffected ?? 0);
}

export type TaskRolloverReason = 'planning' | 'execution' | 'state' | 'environment' | 'obsolete';
export interface TaskRolloverReview {
  id: number;
  task_id: number;
  title: string;
  from_date: string;
  to_date: string;
}
export interface TaskRolloverSummary {
  planning: number;
  execution: number;
  state: number;
  environment: number;
  obsolete: number;
}
export interface PlanningExperiment { id: number; week_start: string; diagnosis: string; suggestion: string; status: 'pending' | 'accepted' | 'rejected'; created_at: string; resolved_at: string | null }

export async function pendingTaskRolloverReviews(limit = 6): Promise<TaskRolloverReview[]> {
  const db = await getDb();
  return db.select<TaskRolloverReview[]>(
    `SELECT r.id, r.task_id, t.title, r.from_date, r.to_date
     FROM task_rollover_reviews r JOIN tasks t ON t.id = r.task_id
     WHERE r.answered_at IS NULL
     ORDER BY r.to_date DESC, r.id ASC LIMIT $1`,
    [Math.max(1, Math.min(20, limit))],
  );
}

export async function answerTaskRolloverReview(id: number, reason: TaskRolloverReason, note = ''): Promise<void> {
  const db = await getDb();
  const rows = await db.select<{ task_id: number }[]>(
    'SELECT task_id FROM task_rollover_reviews WHERE id = $1 AND answered_at IS NULL', [id]);
  if (!rows[0]) return;
  await db.execute(
    `UPDATE task_rollover_reviews
     SET reason_type = $1, note = $2, answered_at = datetime('now','localtime')
     WHERE id = $3 AND answered_at IS NULL`,
    [reason, note.trim().slice(0, 300) || null, id],
  );
  if (reason === 'obsolete') {
    await db.execute("UPDATE tasks SET status = 'dropped' WHERE id = $1 AND status IN ('todo','doing')", [rows[0].task_id]);
  }
  await ensurePlanningExperiment();
}

export async function taskRolloverSummary(days = 14): Promise<TaskRolloverSummary> {
  const db = await getDb();
  const n = Math.max(1, Math.min(90, Math.round(days)));
  const rows = await db.select<Array<{ reason_type: TaskRolloverReason; n: number }>>(
    `SELECT reason_type, COUNT(*) AS n FROM task_rollover_reviews
     WHERE answered_at IS NOT NULL AND to_date >= date('now','localtime',$1)
     GROUP BY reason_type`,
    [`-${n - 1} day`],
  );
  const out: TaskRolloverSummary = { planning: 0, execution: 0, state: 0, environment: 0, obsolete: 0 };
  for (const row of rows) if (row.reason_type in out) out[row.reason_type] = Number(row.n) || 0;
  return out;
}

export async function ensurePlanningExperiment(): Promise<PlanningExperiment | null> {
  const db = await getDb();
  const weekStart = addDays(todayStr(), -(isoWeekday() - 1));
  const existing = await db.select<PlanningExperiment[]>('SELECT * FROM task_planning_experiments WHERE week_start=$1 LIMIT 1', [weekStart]);
  if (existing[0]) return existing[0];
  const summary = await taskRolloverSummary(21);
  const reasons: Array<[Exclude<TaskRolloverReason, 'obsolete'>, number]> = [['planning', summary.planning], ['execution', summary.execution], ['state', summary.state], ['environment', summary.environment]];
  const total = reasons.reduce((sum, [, count]) => sum + count, 0);
  if (total < 3) return null;
  reasons.sort((a, b) => b[1] - a[1]);
  const dominant = reasons[0][1] > reasons[1][1] * 1.4 ? reasons[0][0] : 'mixed';
  const content = dominant === 'planning' ? ['最近更像规划问题', '明天只留 1 件必须做；超过 20 分钟的任务先拆成两个可完成步骤。']
    : dominant === 'execution' ? ['最近更像启动与执行问题', '明天第一件任务只要求开始 5 分钟，并记下第一次把你带走的东西。']
      : dominant === 'state' ? ['最近更像状态问题', '明天精力低时不硬顶深度任务：先吃、睡或换一件轻量任务。']
        : dominant === 'environment' ? ['最近更像环境问题', '明天开始主线前先确认资料、地点和依赖是否齐全，只补一个缺口。']
          : ['规划与执行共同影响', '明天只排 1 件必须做和 2 件可选；必须做只要求先开始 5 分钟。'];
  await db.execute('INSERT OR IGNORE INTO task_planning_experiments(week_start,diagnosis,suggestion) VALUES($1,$2,$3)', [weekStart, content[0], content[1]]);
  const rows = await db.select<PlanningExperiment[]>('SELECT * FROM task_planning_experiments WHERE week_start=$1 LIMIT 1', [weekStart]);
  return rows[0] ?? null;
}

export async function currentPlanningExperiment(): Promise<PlanningExperiment | null> {
  const db = await getDb(); const weekStart = addDays(todayStr(), -(isoWeekday() - 1));
  const rows = await db.select<PlanningExperiment[]>('SELECT * FROM task_planning_experiments WHERE week_start=$1 LIMIT 1', [weekStart]);
  return rows[0] ?? ensurePlanningExperiment();
}

export async function setPlanningExperimentStatus(id: number, status: 'accepted' | 'rejected'): Promise<void> {
  const db = await getDb();
  await db.execute("UPDATE task_planning_experiments SET status=$1,resolved_at=datetime('now','localtime') WHERE id=$2 AND status='pending'", [status, id]);
}

// ---------- 习惯 ----------
export async function listHabits(): Promise<Habit[]> {
  const db = await getDb();
  return db.select<Habit[]>('SELECT * FROM habits WHERE active = 1 ORDER BY id');
}

export async function habitsDoneOn(date: string): Promise<Set<number>> {
  const db = await getDb();
  const rows = await db.select<{ habit_id: number }[]>(
    'SELECT habit_id FROM habit_logs WHERE date = $1 AND done = 1', [date],
  );
  return new Set(rows.map((r) => r.habit_id));
}

export async function toggleHabit(habitId: number, date: string, done: boolean): Promise<void> {
  const db = await getDb();
  if (done) {
    await db.execute(
      `INSERT INTO habit_logs (habit_id, date, done) VALUES ($1, $2, 1)
       ON CONFLICT(habit_id, date) DO UPDATE SET done = 1`, [habitId, date],
    );
  } else {
    await db.execute('DELETE FROM habit_logs WHERE habit_id = $1 AND date = $2', [habitId, date]);
  }
}

export async function habitStreak(habitId: number, today: string): Promise<number> {
  const db = await getDb();
  const rows = await db.select<{ date: string }[]>(
    'SELECT date FROM habit_logs WHERE habit_id = $1 AND done = 1 ORDER BY date DESC', [habitId],
  );
  const set = new Set(rows.map((r) => r.date));
  let streak = 0;
  const d = new Date(today + 'T00:00:00');
  // 今天未打卡则从昨天起算，不打断连续
  if (!set.has(fmt(d))) d.setDate(d.getDate() - 1);
  while (set.has(fmt(d))) { streak++; d.setDate(d.getDate() - 1); }
  return streak;
}
function fmt(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------- 目标 ----------
export async function listGoals(): Promise<Goal[]> {
  const db = await getDb();
  return db.select<Goal[]>('SELECT * FROM goals ORDER BY id');
}

// 目标变活（契约块脊柱前置）：原来 goals 只读、progress 是死数。给它建/推两条写路径。
export async function addGoal(g: { title: string; horizon?: string; roleId?: number | null; targetDate?: string | null }): Promise<number> {
  const title = g.title.trim();
  if (!title) return 0;
  const db = await getDb();
  const res = await db.execute(
    "INSERT INTO goals (title, horizon, role_id, target_date, progress, status) VALUES ($1, $2, $3, $4, 0, 'active')",
    [title, g.horizon ?? 'short', g.roleId ?? null, g.targetDate ?? null],
  );
  return Number(res.lastInsertId ?? 0);
}

// 到场轻推目标进度：让"今天到场了"这件事在目标进度环上看得见地动一点（联动的手感）。progress 0-100，封顶。
export async function nudgeGoalProgress(goalId: number, delta = 1): Promise<void> {
  const db = await getDb();
  await db.execute('UPDATE goals SET progress = MIN(100, COALESCE(progress, 0) + $1) WHERE id = $2', [delta, goalId]);
}
