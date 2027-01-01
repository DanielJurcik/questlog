import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client.ts';
import type {
  ApiToken,
  Category,
  GameEvent,
  Habit,
  HabitKind,
  Priority,
  Severity,
  HistoryEntry,
  HouseholdSummary,
  List,
  Me,
  Member,
  Profile,
  Redemption,
  Reward,
  Role,
  Task,
  TaskInput,
} from './types.ts';

export const keys = {
  me: ['me'],
  lists: ['lists'],
  tasks: ['tasks'],
  openTasks: ['tasks', 'open'],
  doneTasks: ['tasks', 'completed'],
  history: ['tasks', 'history'],
  steps: (goalId: string) => ['tasks', 'steps', goalId],
  profile: ['profile'],
  household: ['household'],
  members: ['members'],
  rewards: ['rewards'],
  redemptions: ['redemptions'],
  tokens: ['tokens'],
  categories: ['categories'],
  habits: ['habits'],
} as const;

export const useMe = () => useQuery({ queryKey: keys.me, queryFn: () => api<Me>('/auth/me') });
export const useLists = () => useQuery({ queryKey: keys.lists, queryFn: () => api<List[]>('/lists') });
export const useOpenTasks = () => useQuery({ queryKey: keys.openTasks, queryFn: () => api<Task[]>('/tasks?status=open') });
export const useDoneTasks = (enabled: boolean) =>
  useQuery({ queryKey: keys.doneTasks, queryFn: () => api<Task[]>('/tasks?status=completed'), enabled });
export const useHistory = () => useQuery({ queryKey: keys.history, queryFn: () => api<HistoryEntry[]>('/tasks/history?limit=100') });
/** A goal's steps, done ones included. */
export const useSteps = (goalId: string | null) =>
  useQuery({
    queryKey: keys.steps(goalId ?? ''),
    queryFn: () => api<Task[]>(`/tasks?parentId=${goalId}&status=all`),
    enabled: !!goalId,
  });
export const useProfile = () => useQuery({ queryKey: keys.profile, queryFn: () => api<Profile>('/gamification/me') });
export const useHousehold = () =>
  useQuery({ queryKey: keys.household, queryFn: () => api<HouseholdSummary>('/gamification/household') });
export const useMembers = () => useQuery({ queryKey: keys.members, queryFn: () => api<Member[]>('/household/members') });
export const useRewards = () => useQuery({ queryKey: keys.rewards, queryFn: () => api<Reward[]>('/rewards') });
export const useRedemptions = () => useQuery({ queryKey: keys.redemptions, queryFn: () => api<Redemption[]>('/redemptions') });

export const useCategories = () => useQuery({ queryKey: keys.categories, queryFn: () => api<Category[]>('/categories') });

export function useCategoryActions() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: keys.categories });
    qc.invalidateQueries({ queryKey: keys.profile });
  };
  return {
    create: useMutation({
      mutationFn: (body: { name: string; color?: string | null }) => api<Category>('/categories', { method: 'POST', body }),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: { id: string; name?: string; color?: string | null }) =>
        api<Category>(`/categories/${id}`, { method: 'PATCH', body }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api<void>(`/categories/${id}`, { method: 'DELETE' }),
      onSuccess: () => {
        refresh();
        qc.invalidateQueries({ queryKey: keys.tasks });
      },
    }),
  };
}

export const useTokens = () => useQuery({ queryKey: keys.tokens, queryFn: () => api<ApiToken[]>('/tokens') });

export function useTokenActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: keys.tokens });
  return {
    create: useMutation({ mutationFn: (name: string) => api<ApiToken>('/tokens', { method: 'POST', body: { name } }), onSuccess: refresh }),
    revoke: useMutation({ mutationFn: (id: string) => api<void>(`/tokens/${id}`, { method: 'DELETE' }), onSuccess: refresh }),
  };
}

export function useTaskActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: keys.tasks });

  return {
    create: useMutation({ mutationFn: (body: TaskInput) => api<Task>('/tasks', { method: 'POST', body }), onSuccess: refresh }),
    update: useMutation({
      mutationFn: ({ id, ...body }: TaskInput & { id: string }) => api<Task>(`/tasks/${id}`, { method: 'PATCH', body }),
      onSuccess: refresh,
    }),
    remove: useMutation({ mutationFn: (id: string) => api<void>(`/tasks/${id}`, { method: 'DELETE' }), onSuccess: refresh }),
    complete: useMutation({
      mutationFn: (id: string) => api<Task & { events: GameEvent[] }>(`/tasks/${id}/complete`, { method: 'POST' }),
      onSuccess: () => {
        refresh();
        qc.invalidateQueries({ queryKey: keys.profile });
        qc.invalidateQueries({ queryKey: keys.household });
      },
    }),
    /** Undo a completion; whoever was credited loses its XP and coins. */
    reopen: useMutation({
      mutationFn: (id: string) => api<Task & { events: GameEvent[] }>(`/tasks/${id}/uncomplete`, { method: 'POST' }),
      onSuccess: () => {
        refresh();
        qc.invalidateQueries({ queryKey: keys.profile });
        qc.invalidateQueries({ queryKey: keys.household });
      },
    }),
  };
}

export function useListActions() {
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: keys.lists });
  return {
    create: useMutation({ mutationFn: (name: string) => api<List>('/lists', { method: 'POST', body: { name } }), onSuccess: refresh }),
    rename: useMutation({
      mutationFn: ({ id, name }: { id: string; name: string }) => api<List>(`/lists/${id}`, { method: 'PATCH', body: { name } }),
      onSuccess: refresh,
    }),
    remove: useMutation({
      mutationFn: (id: string) => api<void>(`/lists/${id}`, { method: 'DELETE' }),
      onSuccess: () => {
        refresh();
        qc.invalidateQueries({ queryKey: keys.tasks });
      },
    }),
  };
}

export function useRewardActions() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: keys.rewards });
    qc.invalidateQueries({ queryKey: keys.redemptions });
    qc.invalidateQueries({ queryKey: keys.profile });
  };
  return {
    create: useMutation({
      mutationFn: (body: { title: string; cost: number; requiresApproval: boolean }) =>
        api<Reward>('/rewards', { method: 'POST', body }),
      onSuccess: refresh,
    }),
    archive: useMutation({ mutationFn: (id: string) => api<void>(`/rewards/${id}`, { method: 'DELETE' }), onSuccess: refresh }),
    redeem: useMutation({ mutationFn: (id: string) => api<Redemption>(`/rewards/${id}/redeem`, { method: 'POST' }), onSuccess: refresh }),
    decide: useMutation({
      mutationFn: ({ id, decision }: { id: string; decision: 'approve' | 'reject' }) =>
        api<Redemption>(`/redemptions/${id}/${decision}`, { method: 'POST' }),
      onSuccess: refresh,
    }),
  };
}

export function useAccountActions() {
  const qc = useQueryClient();
  return {
    updateMe: useMutation({
      mutationFn: (body: { name?: string; timezone?: string }) => api('/auth/me', { method: 'PATCH', body }),
      onSuccess: () => qc.invalidateQueries(),
    }),
    updateSettings: useMutation({
      mutationFn: (body: { enabled?: boolean; leaderboard?: boolean }) => api('/gamification/settings', { method: 'PATCH', body }),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: keys.profile });
        qc.invalidateQueries({ queryKey: keys.household });
      },
    }),
    addMember: useMutation({
      mutationFn: (body: { email: string; role: Role }) => api<Member>('/household/members', { method: 'POST', body }),
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: keys.members });
        qc.invalidateQueries({ queryKey: keys.household });
      },
    }),
  };
}

export function useDataActions() {
  const qc = useQueryClient();
  return {
    addSample: useMutation({
      mutationFn: () => api<{ tasks: number }>('/household/sample-data', { method: 'POST' }),
      onSuccess: () => qc.invalidateQueries(),
    }),
    deleteAll: useMutation({
      mutationFn: () => api<void>('/household/delete-all-data', { method: 'POST', body: { confirm: 'delete everything' } }),
      onSuccess: () => qc.invalidateQueries(),
    }),
  };
}

export const useHabits = () => useQuery({ queryKey: keys.habits, queryFn: () => api<Habit[]>('/habits') });

export function useHabitActions() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: keys.habits });
    qc.invalidateQueries({ queryKey: keys.profile });
  };
  return {
    create: useMutation({
      mutationFn: (body: { title: string; kind: HabitKind; priority: Priority; severity?: Severity; targetPerWeek: number; categoryId: string | null }) =>
        api<Habit>('/habits', { method: 'POST', body }),
      onSuccess: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: { id: string; title?: string; priority?: Priority; severity?: Severity; targetPerWeek?: number; categoryId?: string | null }) =>
        api<Habit>(`/habits/${id}`, { method: 'PATCH', body }),
      onSuccess: refresh,
    }),
    remove: useMutation({ mutationFn: (id: string) => api<void>(`/habits/${id}`, { method: 'DELETE' }), onSuccess: refresh }),
    check: useMutation({
      mutationFn: ({ id, day }: { id: string; day: string }) =>
        api<Habit & { events: GameEvent[] }>(`/habits/${id}/checkins`, { method: 'POST', body: { day } }),
      onSuccess: refresh,
    }),
    uncheck: useMutation({
      mutationFn: ({ id, day }: { id: string; day: string }) => api<Habit>(`/habits/${id}/checkins/${day}`, { method: 'DELETE' }),
      onSuccess: refresh,
    }),
  };
}
