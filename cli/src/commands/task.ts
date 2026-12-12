import chalk from 'chalk';
import { resolveTeamName } from '../lib/team-scanner';
import { addTask, PRIORITIES, Task } from '../lib/queue-manager';

export function task(teamInput: string, description: string, options: { priority?: string }): void {
  const teamName = resolveTeamName(teamInput);

  const priority = (options.priority ?? 'medium').toLowerCase() as Task['priority'];
  if (!PRIORITIES.includes(priority)) {
    throw new Error(`Invalid priority "${priority}". Use ${PRIORITIES.join(', ')}.`);
  }

  const newTask = addTask(teamName, description, priority);

  const priorityColor = {
    critical: chalk.red,
    high: chalk.yellow,
    medium: chalk.blue,
    low: chalk.gray
  };

  console.log(chalk.bold.green(`\n  ✓ Task added to queue\n`));
  console.log(`  ID:       ${chalk.bold(newTask.id)}`);
  console.log(`  Team:     ${teamName}`);
  console.log(`  Priority: ${priorityColor[priority](priority)}`);
  console.log(`  Task:     ${newTask.description}`);
  console.log();
}
