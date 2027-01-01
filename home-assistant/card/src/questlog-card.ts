// QuestLog card for Home Assistant dashboards: household leaderboard + today's chores.
//   type: custom:questlog-card
//   todo_entity: todo.chores      # optional: list to show and tick off
//   title: Chores                 # optional
//   max_items: 8                  # optional
import { LitElement, css, html, nothing, svg } from 'lit';

interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
}

interface Hass {
  states: Record<string, HassEntity>;
  entities?: Record<string, { platform?: string }>;
  locale?: { language: string };
  connection: {
    subscribeMessage<T>(callback: (msg: T) => void, message: Record<string, unknown>): Promise<() => void>;
  };
  callService(domain: string, service: string, data?: Record<string, unknown>, target?: Record<string, unknown>): Promise<unknown>;
}

interface CardConfig {
  type: string;
  title?: string;
  todo_entity?: string;
  max_items?: number;
}

interface TodoItem {
  uid: string;
  summary: string;
  status: 'needs_action' | 'completed';
  due?: string;
}

interface Member {
  entityId: string;
  name: string;
  level: number;
  progress: number;
  streak: number;
  weekXp: number;
  rank: number | null;
  doneToday: number;
  topSkill: string | null;
}

const FLAME = svg`<path d="M12 2.5c.6 3.2 4.8 5.6 4.8 10.4A4.8 4.8 0 0 1 12 17.7a4.8 4.8 0 0 1-4.8-4.8c0-2.3 1.2-3.6 2.2-4.7.3 1.6 1 2.4 1.9 2.8C11 8.6 11 5 12 2.5Z" fill="currentColor"/>`;

/** "Cooking level 3" for the member's strongest skill, from the level sensor's `skills` attribute. */
function topSkill(skills: unknown): string | null {
  if (!Array.isArray(skills) || skills.length === 0) return null;
  const best = skills[0] as { name?: string; level?: number };
  return best.name ? `${best.name} level ${best.level ?? 1}` : null;
}

function patch(level: number, progress: number, size: number) {
  const r = 44;
  const c = 2 * Math.PI * r;
  return html`<svg class="patch" viewBox="0 0 100 100" width=${size} height=${size} role="img" aria-label="Level ${level}">
    ${svg`
      <circle cx="50" cy="50" r="49" fill="var(--ql-moss)"/>
      <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--ql-on-moss)" stroke-opacity=".2" stroke-width="7"/>
      <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--ql-marigold)" stroke-width="7" stroke-linecap="round"
        stroke-dasharray="${c * Math.min(Math.max(progress, 0), 1)} ${c}" transform="rotate(-90 50 50)"/>
      <circle cx="50" cy="50" r="35" fill="none" stroke="var(--ql-marigold)" stroke-width="2" stroke-dasharray="3.2 3.4"/>
      <text x="50" y="50" dy=".35em" text-anchor="middle" font-weight="800" font-size="${level > 99 ? 28 : 38}" fill="var(--ql-on-moss)">${level}</text>
    `}
  </svg>`;
}

class QuestLogCard extends LitElement {
  static properties = {
    hass: { attribute: false },
    _config: { state: true },
    _items: { state: true },
    _busy: { state: true },
  };

  declare hass: Hass;
  declare _config: CardConfig;
  declare _items: TodoItem[];
  declare _busy: Set<string>;
  private _unsubscribe?: () => void;
  private _subscribedTo?: string;

  constructor() {
    super();
    this._items = [];
    this._busy = new Set();
  }

  setConfig(config: CardConfig) {
    if (!config) throw new Error('Invalid configuration');
    if (config.todo_entity && !config.todo_entity.startsWith('todo.')) throw new Error('todo_entity must be a to-do entity, like todo.chores');
    this._config = config;
  }

  static getStubConfig(hass: Hass): Partial<CardConfig> {
    const todo = Object.keys(hass.states).find((id) => id.startsWith('todo.') && hass.entities?.[id]?.platform === 'questlog');
    return todo ? { todo_entity: todo } : {};
  }

  getCardSize() {
    return 3 + Math.ceil(this._items.length / 2);
  }

  connectedCallback() {
    super.connectedCallback();
    this._subscribe();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._subscribedTo = undefined;
  }

  updated() {
    this._subscribe();
  }

  /** Live item list via the to-do websocket subscription (no polling). */
  private async _subscribe() {
    const entityId = this._config?.todo_entity;
    if (!this.hass || !entityId || this._subscribedTo === entityId || !this.isConnected) return;
    this._unsubscribe?.();
    this._subscribedTo = entityId;
    try {
      this._unsubscribe = await this.hass.connection.subscribeMessage<{ items: TodoItem[] }>(
        (msg) => (this._items = msg.items),
        { type: 'todo/item/subscribe', entity_id: entityId },
      );
    } catch (err) {
      this._subscribedTo = undefined;
      console.warn('QuestLog card: could not subscribe to', entityId, err);
    }
  }

  private _members(): Member[] {
    return Object.values(this.hass.states)
      .filter((s) => typeof s.attributes.questlog_member_id === 'string')
      .map((s) => {
        const a = s.attributes as Record<string, number | string | null>;
        return {
          entityId: s.entity_id,
          name: String(a.member_name),
          level: Number(s.state) || 1,
          progress: Number(a.xp_into_level) / (Number(a.xp_for_next_level) || 1),
          streak: Number(a.streak) || 0,
          weekXp: Number(a.week_xp) || 0,
          rank: a.rank === null || a.rank === undefined ? null : Number(a.rank),
          doneToday: Number(a.completed_today) || 0,
          topSkill: topSkill(s.attributes.skills),
        };
      })
      .sort((x, y) => (x.rank ?? 99) - (y.rank ?? 99) || y.weekXp - x.weekXp);
  }

  private async _complete(item: TodoItem) {
    if (this._busy.has(item.uid)) return;
    this._busy = new Set(this._busy).add(item.uid);
    try {
      await this.hass.callService('todo', 'update_item', { item: item.uid, status: 'completed' }, { entity_id: this._config.todo_entity });
    } finally {
      const next = new Set(this._busy);
      next.delete(item.uid);
      this._busy = next;
    }
  }

  private _moreInfo(entityId: string) {
    this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId }, bubbles: true, composed: true }));
  }

  private _formatDue(due?: string) {
    if (!due) return '';
    const lang = this.hass.locale?.language;
    const d = new Date(due.length === 10 ? `${due}T23:59:00` : due);
    const today = new Date();
    const sameDay = d.toDateString() === today.toDateString();
    const overdue = d.getTime() < Date.now();
    const text =
      due.length === 10
        ? sameDay ? 'Today' : d.toLocaleDateString(lang, { weekday: 'short', day: 'numeric', month: 'short' })
        : sameDay
          ? d.toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit' })
          : d.toLocaleDateString(lang, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
    return html`<span class=${overdue ? 'due overdue' : 'due'}>${text}</span>`;
  }

  render() {
    if (!this._config || !this.hass) return nothing;
    const members = this._members();
    const todoState = this._config.todo_entity ? this.hass.states[this._config.todo_entity] : undefined;
    const open = this._items.filter((i) => i.status === 'needs_action');
    const max = this._config.max_items ?? 8;
    const title = this._config.title ?? (todoState?.attributes.friendly_name as string | undefined) ?? 'QuestLog';

    return html`<ha-card>
      <div class="header">${title}</div>

      ${members.length === 0
        ? html`<p class="empty">No QuestLog members found. Is the QuestLog integration set up?</p>`
        : html`<ul class="board">
            ${members.map(
              (m) => html`<li>
                <button class="member" @click=${() => this._moreInfo(m.entityId)}>
                  <span class="rank">${m.rank ?? ''}</span>
                  ${patch(m.level, m.progress, 40)}
                  <span class="name"
                    >${m.name}${m.topSkill ? html`<span class="done">${m.topSkill}</span>` : nothing}${m.doneToday > 0
                      ? html`<span class="done">${m.doneToday} done today</span>`
                      : nothing}</span
                  >
                  ${m.streak > 0 ? html`<span class="streak"><svg viewBox="0 0 24 24" width="16" height="16">${FLAME}</svg>${m.streak}</span>` : nothing}
                  <span class="xp">${m.weekXp} XP</span>
                </button>
              </li>`,
            )}
          </ul>`}

      ${this._config.todo_entity
        ? !todoState
          ? html`<p class="empty">Entity ${this._config.todo_entity} not found.</p>`
          : html`<ul class="tasks">
              ${open.length === 0 ? html`<li class="empty">All done. Nice work.</li>` : nothing}
              ${open.slice(0, max).map(
                (item) => html`<li>
                  <button
                    class="check"
                    ?disabled=${this._busy.has(item.uid)}
                    aria-label="Complete ${item.summary}"
                    @click=${() => this._complete(item)}
                  ></button>
                  <span class="summary">${item.summary}</span>
                  ${this._formatDue(item.due)}
                </li>`,
              )}
              ${open.length > max ? html`<li class="more">${open.length - max} more in ${title}</li>` : nothing}
            </ul>`
        : nothing}
    </ha-card>`;
  }

  static styles = css`
    :host {
      --ql-moss: #3e6b4f;
      --ql-on-moss: #ffffff;
      --ql-marigold: #f2b233;
      --ql-berry: #b8325a;
    }
    ha-card {
      padding: 4px 0 8px;
    }
    .header {
      padding: 12px 16px 4px;
      font-size: 20px;
      font-weight: 700;
      color: var(--primary-text-color);
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0 8px;
    }
    .board li + li,
    .tasks li + li {
      border-top: 1px solid var(--divider-color);
    }
    .member {
      all: unset;
      box-sizing: border-box;
      width: 100%;
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px;
      cursor: pointer;
      border-radius: 10px;
      color: var(--primary-text-color);
    }
    .member:focus-visible {
      outline: 2px solid var(--primary-color);
    }
    .rank {
      width: 14px;
      text-align: center;
      font-weight: 700;
      color: var(--secondary-text-color);
    }
    .patch {
      flex: none;
    }
    .name {
      flex: 1;
      min-width: 0;
      font-weight: 600;
      display: flex;
      flex-direction: column;
    }
    .done {
      font-weight: 400;
      font-size: 13px;
      color: var(--secondary-text-color);
    }
    .streak {
      display: flex;
      align-items: center;
      gap: 2px;
      font-weight: 700;
      color: var(--ql-berry);
    }
    .xp {
      min-width: 64px;
      text-align: right;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .tasks {
      margin-top: 8px;
      border-top: 2px solid var(--divider-color);
      padding-top: 4px;
    }
    .tasks li {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 8px;
      color: var(--primary-text-color);
    }
    .check {
      flex: none;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      border: 2px solid var(--secondary-text-color);
      background: none;
      cursor: pointer;
      padding: 0;
    }
    .check:hover,
    .check:focus-visible {
      border-color: var(--ql-moss);
      background: color-mix(in srgb, var(--ql-moss) 20%, transparent);
    }
    .check:disabled {
      background: var(--ql-moss);
      border-color: var(--ql-moss);
    }
    .summary {
      flex: 1;
      min-width: 0;
    }
    .due {
      font-size: 13px;
      color: var(--secondary-text-color);
      white-space: nowrap;
    }
    .due.overdue {
      color: var(--ql-berry);
      font-weight: 700;
    }
    .empty,
    .more {
      padding: 8px 16px;
      color: var(--secondary-text-color);
    }
  `;
}

if (!customElements.get('questlog-card')) customElements.define('questlog-card', QuestLogCard);

declare global {
  interface Window {
    customCards?: { type: string; name: string; description: string; preview?: boolean }[];
  }
}
window.customCards = window.customCards ?? [];
if (!window.customCards.some((c) => c.type === 'questlog-card')) {
  window.customCards.push({ type: 'questlog-card', name: 'QuestLog', description: 'Household leaderboard and chores from QuestLog.', preview: true });
}
