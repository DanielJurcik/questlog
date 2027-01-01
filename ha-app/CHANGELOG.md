# Changelog

## 0.3.0

- Goals: break something big into steps. Goals show as large colored cards with their progress;
  each step earns XP, and finishing the last step completes the goal for its bonus.
- Habits: a new Habits tab for things you repeat, every day or a few times a week. Check one off to
  earn 10 XP and keep its streak going; each habit also has its own level and title. Missed days in
  the last week can be filled in afterwards. Each habit shows its week and a 12-week history.
- Bad habits: track something you want to stop. Log a slip when it happens and it costs XP and
  coins (small, medium or large; never below zero), and the card counts your days clean.
- Priority: pick low, medium or high right in the add box, and high and low tasks show a flag.
  Tasks due at the same time list high priority first. Habits have a priority too; high ones are
  listed first.
- Undo: an Undo button appears after completing a task, and the new History view lists everything
  completed, by day, with who did it and the XP earned. Undo takes the XP and coins back.
- Settings → Household data (admins): add sample data (including habits) to try things out, or remove all data to
  start over. Accounts, members and Home Assistant tokens are kept.
- A cleaner look: light background, black pill buttons, and the pickers under the add box only
  appear while you type.

## 0.2.1

- Categories are easier to see: pick one with colored buttons when adding or editing a task, and
  each task shows its category as a colored label. Skill bars use their category's color.
- The quick-add box gets one focus outline around its whole rounded border.
- Fixed the task details sheet scrolling sideways when there are many categories.

## 0.2.0

- Categories: group tasks into categories (Cooking, Fitness, ...); each category is a skill
  with its own level and title, from Novice to Master.
- Difficulty (Easy, Medium, Hard, Epic) replaces size, with a picker right under the quick-add box.
- New badge: Specialist, for reaching Adept in any skill.
- Existing tasks are converted automatically (S → Easy, M → Medium, L → Hard, XL → Epic).

## 0.1.0

- First release: QuestLog server and web app as a Home Assistant app, with sidebar access,
  direct access on port 8080, and data included in backups.
