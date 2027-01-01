export type Priority = 'low' | 'medium' | 'high';
export type Difficulty = 'easy' | 'medium' | 'hard' | 'epic';
export type Role = 'admin' | 'member' | 'child';

export interface Task {
  id: string;
  listId: string;
  /** Set on a step of a goal. */
  parentId: string | null;
  /** A task with any steps is a goal. */
  subtasks: { total: number; done: number };
  categoryId: string | null;
  title: string;
  notes: string;
  dueAt: string | null;
  priority: Priority;
  difficulty: Difficulty;
  tags: string[];
  assigneeId: string | null;
  position: number;
  completedAt: string | null;
  completedBy: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskInput {
  listId?: string;
  parentId?: string;
  categoryId?: string | null;
  title?: string;
  notes?: string;
  dueAt?: string | null;
  priority?: Priority;
  difficulty?: Difficulty;
  tags?: string[];
  assigneeId?: string | null;
}

export interface Category {
  id: string;
  name: string;
  color: string | null;
  icon: string | null;
  position: number;
  createdAt: string;
}

export interface Skill {
  categoryId: string;
  name: string;
  color: string | null;
  icon: string | null;
  xp: number;
  level: number;
  title: string;
  xpIntoLevel: number;
  xpForNextLevel: number;
}

export interface List {
  id: string;
  name: string;
  color: string | null;
  position: number;
  createdAt: string;
}

export interface Me {
  user: { id: string; email: string; name: string; timezone: string };
  households: { id: string; name: string; role: Role }[];
  activeHouseholdId: string;
}

export interface Member {
  userId: string;
  name: string;
  role: Role;
}

export interface GameEvent {
  type: string;
  seq?: number;
  userId: string | null;
  payload: Record<string, unknown>;
}

export interface Quest {
  id: string;
  period: 'day' | 'week';
  periodKey: string;
  title: string;
  target: number;
  progress: number;
  xp: number;
  completedAt: string | null;
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  xp: number;
  target: number;
  progress: number;
  unlockedAt: string | null;
}

export interface Profile {
  xp: number;
  coins: number;
  level: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  streak: { current: number; longest: number; freezes: number; lastActiveDay: string | null };
  quests: Quest[];
  skills: Skill[];
  achievements: Achievement[];
  settings: { enabled: boolean; leaderboard: boolean };
}

export interface MemberStats {
  userId: string;
  name: string;
  role: Role;
  xp: number;
  coins: number;
  level: number;
  streak: number;
  weekXp: number;
  helpedOthers: number;
  optedIn: boolean;
  rank: number | null;
  dueToday: number;
  overdue: number;
  completedToday: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  skills: { categoryId: string; name: string; level: number; title: string; xp: number }[];
}

export interface ApiToken {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
  /** Only present right after creation. */
  token?: string;
}

export interface HouseholdSummary {
  week: string;
  members: MemberStats[];
}

export interface Reward {
  id: string;
  title: string;
  cost: number;
  requiresApproval: boolean;
  createdAt: string;
}

export interface Redemption {
  id: string;
  rewardId: string;
  userId: string;
  title: string;
  cost: number;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
}

/** A completed task, with who completed it and what it paid. */
export interface HistoryEntry extends Task {
  completedByName: string | null;
  parentTitle: string | null;
  xp: number;
  coins: number;
}

/** One of the signed-in member's habits. Days are 'YYYY-MM-DD' in their timezone. */
export type HabitKind = 'good' | 'bad';
export type Severity = 'small' | 'medium' | 'large';

export interface Habit {
  id: string;
  title: string;
  /** Good: build it, each check-in earns XP. Bad: break it, each slip costs XP and coins. */
  kind: HabitKind;
  /** Orders the list, high first. Doesn't change XP. */
  priority: Priority;
  penalty: { xp: number; coins: number; severity: Severity } | null;
  /** Good habits level up on their own. */
  level: { level: number; title: string; xpIntoLevel: number; xpForNextLevel: number } | null;
  categoryId: string | null;
  /** 7 means every day. */
  targetPerWeek: number;
  position: number;
  createdAt: string;
  today: string;
  doneToday: boolean;
  /** Check-ins (slips, for a bad habit) in the last 12 weeks. */
  checkins: string[];
  total: number;
  /** Bad habits: days clean since the last slip. */
  streak: { current: number; best: number; thisWeek: number };
}
