import chalk from 'chalk';
import { resolveTeamName } from '../lib/team-scanner';
import { getAllTasks, startNextTask, completeTask, clearCompleted, Task } from '../lib/queue-manager';

const priorityColor: Record<string, (text: string) => string> = {
  critical: chalk.red,
  high: chalk.yellow,
  medium: chalk.blue,
  low: chalk.gray
};

function formatTask(task: Task): string {
  const pColor = priorityColor[task.priority] || chalk.white;
  const parts = [
    chalk.gray(`[${task.id}]`),
    pColor(task.priority.toUpperCase().padEnd(8)),
    chalk.bold(task.team.padEnd(16)),
    task.description
  ];

  return parts.join(' ');
}

export function listQueue(options: { team?: string; json?: boolean }): void {
  const team = options.team === undefined ? undefined : resolveTeamName(options.team);
  const tasks = getAllTasks(team);
  if (options.json) {
    console.log(JSON.stringify(tasks, null, 2));
    return;
  }

  console.log(chalk.bold.red('\n  FUSE CREATINE — Task Queue\n'));

  if (tasks.active.length > 0) {
    console.log(chalk.bold.blue('  Active:'));
    for (const task of tasks.active) {
      console.log(`  ▶ ${formatTask(task)}`);
    }
    console.log();
  }

  if (tasks.pending.length > 0) {
    console.log(chalk.bold('  Pending:'));
    for (const task of tasks.pending) {
      console.log(`  ○ ${formatTask(task)}`);
    }
    console.log();
  }

  if (tasks.completed.length > 0) {
    console.log(chalk.bold.green('  Completed:'));
    for (const task of tasks.completed.slice(-5)) {
      console.log(`  ✓ ${formatTask(task)} ${chalk.gray(`→ ${task.outcome || ''}`)}`);
    }
    if (tasks.completed.length > 5) {
      console.log(chalk.gray(`    ... and ${tasks.completed.length - 5} more`));
    }
    console.log();
  }

  if (tasks.active.length === 0 && tasks.pending.length === 0 && tasks.completed.length === 0) {
    console.log(chalk.gray('  Queue is empty. Add tasks with: fuse-ceo task <team> "<description>"\n'));
  }

  // Summary
  console.log(chalk.gray(`  Total: ${tasks.pending.length} pending · ${tasks.active.length} active · ${tasks.completed.length} completed\n`));
}

export function nextTask(options: { team?: string }): void {
  const team = options.team === undefined ? undefined : resolveTeamName(options.team);
  const task = startNextTask(team);

  if (!task) {
    console.log(chalk.yellow('\n  No pending tasks in queue.\n'));
    return;
  }

  console.log(chalk.bold.green(`\n  ▶ Starting next task\n`));
  console.log(`  ID:       ${chalk.bold(task.id)}`);
  console.log(`  Team:     ${task.team}`);
  console.log(`  Priority: ${priorityColor[task.priority](task.priority)}`);
  console.log(`  Task:     ${task.description}`);
  console.log();
  console.log(chalk.gray(`  When done: fuse-ceo queue done ${task.id} "<outcome>"`));
  console.log();
}

export function doneTask(id: string, words: string[]): void {
  const outcome = words.join(' ').trim() || 'Completed';
  const task = completeTask(id, outcome);

  if (!task) {
    throw new Error(`Task not found: ${id}`);
  }

  console.log(chalk.bold.green(`\n  ✓ Task completed\n`));
  console.log(`  ID:      ${task.id}`);
  console.log(`  Team:    ${task.team}`);
  console.log(`  Task:    ${task.description}`);
  console.log(`  Outcome: ${outcome}`);
  console.log();
}

export function clearDone(): void {
  const count = clearCompleted();
  console.log(chalk.green(`\n  Cleared ${count} completed tasks.\n`));
}
