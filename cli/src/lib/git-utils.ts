import { execFileSync } from 'child_process';
import { PROJECT_ROOT } from './constants';

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: PROJECT_ROOT, encoding: 'utf8' });
}

export function gitStatus(): string {
  return git('status', '--short');
}

export function gitAdd(): void {
  git('add', '-A');
}

export function gitCommit(message: string): string {
  git('commit', '-m', message);
  return 'Committed successfully';
}

export function gitPush(): string {
  git('push');
  return 'Pushed successfully';
}
