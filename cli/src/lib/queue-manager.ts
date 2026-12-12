import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';
import { QUEUE_DIR, TEAMS, TeamName } from './constants';

export const PRIORITIES = ['critical', 'high', 'medium', 'low'] as const;

export interface Task {
  id: string;
  team: TeamName;
  description: string;
  priority: typeof PRIORITIES[number];
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  outcome?: string;
}

type Stage = 'pending' | 'active' | 'completed';
type Queue = Record<Stage, Task[]>;

const queuePath = (stage: Stage) => path.join(QUEUE_DIR, stage + '.json');
const lock = path.join(QUEUE_DIR, '.write-lock');

function isTimestamp(value: unknown): boolean {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function readQueue(stage: Stage, ids: Set<string>): Task[] {
  const file = queuePath(stage);
  if (!fs.existsSync(file)) return [];

  const content = fs.readFileSync(file, 'utf8');
  let tasks: Task[];
  try {
    tasks = JSON.parse(content);
  } catch {
    throw new Error(`Invalid JSON in ${file}. Repair the file before continuing.`);
  }

  if (!Array.isArray(tasks)) throw new Error(`Expected a task array in ${file}.`);
  for (const [index, task] of tasks.entries()) {
    if (!task || typeof task.id !== 'string' || !task.id.trim() ||
        !TEAMS.includes(task.team) || !PRIORITIES.includes(task.priority) ||
        typeof task.description !== 'string' || !task.description.trim() ||
        !isTimestamp(task.createdAt) ||
        (stage === 'completed' && !isTimestamp(task.completedAt))) {
      throw new Error(`Invalid task at row ${index + 1} of ${file}.`);
    }
    if (ids.has(task.id)) throw new Error(`Duplicate queue ID "${task.id}" in ${file}.`);
    ids.add(task.id);
  }

  return tasks;
}

function readAll(): Queue {
  const ids = new Set<string>();
  const pending = readQueue('pending', ids);
  pending.sort((a, b) => PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority));
  return { pending, active: readQueue('active', ids), completed: readQueue('completed', ids) };
}

export function getAllTasks(team?: TeamName): Queue {
  if (fs.existsSync(lock)) throw new Error('Queue update in progress. Retry in a moment.');
  const tasks = readAll();
  if (team) {
    for (const stage of Object.keys(tasks) as Stage[]) {
      tasks[stage] = tasks[stage].filter(task => task.team === team);
    }
  }
  return tasks;
}

// Stage every changed file on the same filesystem before publishing. On moves,
// publish the destination first so an interrupted operation cannot lose a task.
function update<T>(change: (tasks: Queue) => T): T {
  fs.mkdirSync(QUEUE_DIR, { recursive: true });
  try {
    fs.mkdirSync(lock);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    throw new Error(`Queue is busy. Retry or inspect ${lock} for an interrupted update.`);
  }

  let keepBackup = false;
  try {
    const tasks = readAll();
    const stages: Stage[] = ['completed', 'active', 'pending'];
    const before = stages.map(stage => JSON.stringify(tasks[stage]));
    const result = change(tasks);
    const changed = stages.filter((stage, i) => JSON.stringify(tasks[stage]) !== before[i]);
    for (const stage of changed) {
      fs.writeFileSync(path.join(lock, stage), JSON.stringify(tasks[stage], null, 2) + '\n');
    }
    // Roll back published stages if a later rename fails. If recovery
    // itself fails, leave the lock and backups for manual inspection.
    const published: Stage[] = [];
    try {
      for (const stage of changed) {
        const target = queuePath(stage);
        if (stage !== changed[changed.length - 1] && fs.existsSync(target)) {
          fs.copyFileSync(target, path.join(lock, 'before-' + stage));
        }
        fs.renameSync(path.join(lock, stage), target);
        published.push(stage);
      }
    } catch (error) {
      keepBackup = true;
      for (const stage of published.reverse()) {
        const backup = path.join(lock, 'before-' + stage);
        if (fs.existsSync(backup)) fs.renameSync(backup, queuePath(stage));
        else fs.unlinkSync(queuePath(stage));
      }
      keepBackup = false;
      throw error;
    }
    return result;
  } finally {
    if (!keepBackup) fs.rmSync(lock, { recursive: true, force: true });
  }
}

export function addTask(team: TeamName, description: string, priority: Task['priority'] = 'medium'): Task {
  if (!description.trim()) throw new Error('Task description must not be blank.');
  return update(({ pending, active, completed }) => {
    const task = {
      id: crypto.randomBytes(4).toString('hex'),
      team, priority, description: description.trim(), createdAt: new Date().toISOString()
    };
    if ([pending, active, completed].some(list => list.some(t => t.id === task.id))) {
      throw new Error('Task ID collision. Retry adding the task.');
    }
    const index = pending.findIndex(t => PRIORITIES.indexOf(t.priority) > PRIORITIES.indexOf(priority));
    pending.splice(index < 0 ? pending.length : index, 0, task);
    return task;
  });
}

export function startNextTask(team?: TeamName): Task | null {
  return update(({ pending, active }) => {
    const index = pending.findIndex(task => !team || team === task.team);
    if (index === -1) return null;
    const [task] = pending.splice(index, 1);
    task.startedAt = new Date().toISOString();
    active.push(task);
    return task;
  });
}

export function completeTask(id: string, outcome: string): Task | null {
  return update(({ pending, active, completed }) => {
    for (const source of [active, pending]) {
      const index = source.findIndex(task => task.id === id);
      if (index === -1) continue;
      const [task] = source.splice(index, 1);
      task.completedAt = new Date().toISOString();
      task.outcome = outcome;
      completed.push(task);
      return task;
    }
    return null;
  });
}

export function clearCompleted(): number {
  return update(({ completed }) => completed.splice(0).length);
}
