#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { status } from './commands/status';
import { report } from './commands/report';
import { task } from './commands/task';
import { listQueue, nextTask, doneTask, clearDone } from './commands/queue';
import { PRIORITIES } from './lib/queue-manager';
import { brief } from './commands/brief';
import { sync } from './commands/sync';
import { research } from './commands/research';

const program = new Command();

program
  .name('fuse-ceo')
  .allowExcessArguments(false)
  .description(chalk.bold.red('FUSE Creatine CEO Console') + ' — Orchestrate your 9 teams')
  .version('1.0.0');

program
  .command('status [team]')
  .description('Get status of team(s). Use "all" or omit for overview.')
  .option('--json', 'Output team contexts and queue as JSON')
  .action(status);

program
  .command('report <type>')
  .description('Generate report (daily | weekly | <team>)')
  .action(report);

program
  .command('task <team> <description...>')
  .description('Add a task to the queue for a team')
  .option('-p, --priority <level>', 'Priority: ' + PRIORITIES.join(' | '), 'medium')
  .action((team, words: string[], options) => task(team, words.join(' '), options));

const queue = program.command('queue').description('Manage the task queue');
queue.command('list')
  .description('Show pending, active, and recently completed work')
  .option('-t, --team <team>', 'Only include a specific team')
  .option('--json', 'Output all matching tasks as JSON')
  .action(listQueue);
queue.command('next')
  .description('Start the highest priority pending task')
  .option('-t, --team <team>', 'Only select from a specific team')
  .action(nextTask);
queue.command('done <id> [outcome...]')
  .description('Complete an active or pending task')
  .action(doneTask);
queue.command('clear')
  .description('Remove completed tasks')
  .action(clearDone);

program
  .command('brief <team>')
  .description('Full context dump for a team')
  .action(brief);

program
  .command('sync')
  .description('Commit and push all changes')
  .option('--no-push', 'Keep the commit local')
  .option('-m, --message <msg>', 'Commit message')
  .action(sync);

program
  .command('research <query...>')
  .description('Search research folders for topic')
  .action((words: string[]) => research(words.join(' ')));

try {
  if (process.argv.length === 2) program.outputHelp();
  else program.parse();
} catch (error) {
  console.error(chalk.red(error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
}
