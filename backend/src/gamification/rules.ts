// All gamification tuning lives here, as data. Every client gets results
// from the backend, so changing a number here changes it everywhere.
import { dayDiff } from './time.ts';

export type Priority = 'low' | 'medium' | 'high';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'epic';

export const RULES = {
  difficultyXp: { easy: 10, medium: 25, hard: 50, epic: 100 } as Record<Difficulty, number>,
  priorityMultiplier: { low: 1, medium: 1.5, high: 2 } as Record<Priority, number>,
  habitXp: 10, // per good-habit check-in; also levels up the habit itself (skill curve)
  badHabitPenalty: { small: 5, medium: 15, large: 30 } as Record<'small' | 'medium' | 'large', number>, // XP lost per slip
  onTimeBonus: 0.2, // +20% when completed before the due time
  xpPerCoin: 10, // coins = ceil(xp / xpPerCoin)
  freezeEvery: 7, // earn a streak freeze every 7 consecutive days
  maxFreezes: 3,
  dailyQuests: 3,
  weeklyQuests: 1,
};

// ---------- XP & coins ----------

export function coinsFor(xp: number): number {
  return xp > 0 ? Math.ceil(xp / RULES.xpPerCoin) : 0;
}

export function taskXp(task: { difficulty: Difficulty; priority: Priority; due_at: string | null }, completedAt: string) {
  const onTime = task.due_at !== null && Date.parse(completedAt) <= Date.parse(task.due_at);
  const xp = Math.round(
    RULES.difficultyXp[task.difficulty] * RULES.priorityMultiplier[task.priority] * (onTime ? 1 + RULES.onTimeBonus : 1),
  );
  return { xp, coins: coinsFor(xp), onTime };
}

// ---------- Levels ----------

/** Total XP needed to reach level n. Level 1 starts at 0 XP. */
export const xpForLevel = (n: number): number => Math.round(100 * Math.pow(Math.max(n - 1, 0), 1.5));

export function levelFor(totalXp: number): number {
  let level = 1;
  while (xpForLevel(level + 1) <= totalXp) level++;
  return level;
}

export function levelProgress(totalXp: number) {
  const level = levelFor(totalXp);
  const floor = xpForLevel(level);
  return { level, xpIntoLevel: totalXp - floor, xpForNextLevel: xpForLevel(level + 1) - floor };
}

// ---------- Skills (per category) ----------

/** Total skill XP needed for skill level n. Gentler than the overall level curve: skills level up often. */
export const xpForSkillLevel = (n: number): number => Math.round(50 * Math.pow(Math.max(n - 1, 0), 1.4));

export function skillLevelFor(totalXp: number): number {
  let level = 1;
  while (xpForSkillLevel(level + 1) <= totalXp) level++;
  return level;
}

/** Titles by minimum skill level, highest first. */
export const SKILL_TITLES: [number, string][] = [
  [12, 'Master'],
  [8, 'Expert'],
  [5, 'Adept'],
  [3, 'Apprentice'],
  [1, 'Novice'],
];

export const skillTitle = (level: number): string => SKILL_TITLES.find(([min]) => level >= min)![1];

export function skillProgress(totalXp: number) {
  const level = skillLevelFor(totalXp);
  const floor = xpForSkillLevel(level);
  return { level, title: skillTitle(level), xpIntoLevel: totalXp - floor, xpForNextLevel: xpForSkillLevel(level + 1) - floor };
}

// ---------- Streaks ----------

export interface StreakState {
  current: number;
  longest: number;
  lastDay: string | null;
  freezes: number;
}

export const emptyStreak: StreakState = { current: 0, longest: 0, lastDay: null, freezes: 0 };

/** Apply "the user completed something on `today`" to a streak. */
export function advanceStreak(s: StreakState, today: string) {
  const unchanged = { next: s, changed: false, freezesUsed: 0, freezeEarned: false, broke: false };
  if (s.lastDay !== null && dayDiff(s.lastDay, today) <= 0) return unchanged;

  const missedDays = s.lastDay === null ? Infinity : dayDiff(s.lastDay, today) - 1;
  let { current, freezes } = s;
  let freezesUsed = 0;
  let broke = false;

  if (missedDays === 0) {
    current += 1;
  } else if (missedDays <= freezes) {
    freezesUsed = missedDays;
    freezes -= missedDays;
    current += 1;
  } else {
    broke = current > 0;
    current = 1;
  }

  const freezeEarned = current % RULES.freezeEvery === 0 && freezes < RULES.maxFreezes;
  if (freezeEarned) freezes += 1;

  return {
    next: { current, longest: Math.max(s.longest, current), lastDay: today, freezes },
    changed: true,
    freezesUsed,
    freezeEarned,
    broke,
  };
}

/** The streak as it stands on `today` (0 if it has lapsed beyond the available freezes). */
export function effectiveStreak(s: StreakState, today: string): number {
  if (s.lastDay === null) return 0;
  const missedDays = dayDiff(s.lastDay, today) - 1;
  return missedDays <= s.freezes ? s.current : 0;
}

// ---------- Quests ----------

export interface TaskFilter {
  priority?: Priority;
  difficulties?: Difficulty[];
  tag?: string;
  onTime?: boolean;
  beforeHour?: number; // local hour, exclusive
}

export interface QuestTemplate {
  id: string;
  period: 'day' | 'week';
  title: string;
  target: number;
  xp: number;
  filter: TaskFilter;
}

export const QUEST_TEMPLATES: QuestTemplate[] = [
  { id: 'd_any3', period: 'day', title: 'Complete 3 tasks', target: 3, xp: 30, filter: {} },
  { id: 'd_any5', period: 'day', title: 'Complete 5 tasks', target: 5, xp: 50, filter: {} },
  { id: 'd_high2', period: 'day', title: 'Finish 2 high-priority tasks', target: 2, xp: 40, filter: { priority: 'high' } },
  { id: 'd_morning', period: 'day', title: 'Complete a task before noon', target: 1, xp: 20, filter: { beforeHour: 12 } },
  { id: 'd_big', period: 'day', title: 'Finish a hard task', target: 1, xp: 40, filter: { difficulties: ['hard', 'epic'] } },
  { id: 'd_ontime2', period: 'day', title: 'Complete 2 tasks before they are due', target: 2, xp: 30, filter: { onTime: true } },
  { id: 'w_any20', period: 'week', title: 'Complete 20 tasks this week', target: 20, xp: 150, filter: {} },
  { id: 'w_high8', period: 'week', title: 'Finish 8 high-priority tasks this week', target: 8, xp: 150, filter: { priority: 'high' } },
  { id: 'w_chores10', period: 'week', title: 'Do 10 chores this week', target: 10, xp: 150, filter: { tag: 'chores' } },
];

// ---------- Achievements ----------

export type AchievementMetric =
  | { type: 'tasks_completed' }
  | { type: 'tagged_completed'; tag: string }
  | { type: 'completed_before_hour'; hour: number }
  | { type: 'longest_streak' }
  | { type: 'inbox_zero'; minCompleted: number }
  | { type: 'max_skill_level' };

export interface AchievementDefinition {
  id: string;
  name: string;
  description: string;
  metric: AchievementMetric;
  target: number;
  xp: number;
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  { id: 'first_task', name: 'First Steps', description: 'Complete your first task', metric: { type: 'tasks_completed' }, target: 1, xp: 10 },
  { id: 'tasks_10', name: 'Getting Things Done', description: 'Complete 10 tasks', metric: { type: 'tasks_completed' }, target: 10, xp: 50 },
  { id: 'tasks_100', name: 'Centurion', description: 'Complete 100 tasks', metric: { type: 'tasks_completed' }, target: 100, xp: 250 },
  { id: 'early_bird', name: 'Early Bird', description: 'Complete 5 tasks before 9am', metric: { type: 'completed_before_hour', hour: 9 }, target: 5, xp: 50 },
  { id: 'streak_7', name: 'On a Roll', description: 'Reach a 7-day streak', metric: { type: 'longest_streak' }, target: 7, xp: 75 },
  { id: 'streak_30', name: 'Marathon', description: 'Reach a 30-day streak', metric: { type: 'longest_streak' }, target: 30, xp: 300 },
  { id: 'inbox_zero', name: 'Inbox Zero', description: 'Clear every open task in your household (after your first 5)', metric: { type: 'inbox_zero', minCompleted: 5 }, target: 1, xp: 50 },
  { id: 'skill_adept', name: 'Specialist', description: 'Reach Adept (level 5) in any skill', metric: { type: 'max_skill_level' }, target: 5, xp: 100 },
  { id: 'chore_champion', name: 'Chore Champion', description: 'Complete 25 tasks tagged #chores', metric: { type: 'tagged_completed', tag: 'chores' }, target: 25, xp: 150 },
];
