import * as fs from 'fs';
import * as path from 'path';
import chalk from 'chalk';
import { RESEARCH_DIR } from '../lib/constants';

function searchFiles(dir: string, query: string, results: { file: string; matches: string[] }[]): void {
  if (!fs.existsSync(dir)) return;

  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      searchFiles(fullPath, query, results);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      const matches: string[] = [];
      const lines = fs.readFileSync(fullPath, 'utf8').split('\n');
      for (const [index, value] of lines.entries()) {
        const line = value.trim();
        const hit = line.toLowerCase().indexOf(query);
        if (hit < 0) continue;
        // Keep the actual hit visible even in long Markdown paragraphs.
        const start = Math.max(0, hit - 36);
        const end = Math.max(start + 100, hit + query.length);
        const snippet = (start ? '…' : '') + line.slice(start, end) + (end < line.length ? '…' : '');
        matches.push(`  L${index + 1}: ${snippet}`);
        if (matches.length === 5) break;
      }
      if (matches.length) {
        results.push({ file: path.relative(RESEARCH_DIR, fullPath), matches });
      }
    }
  }
}

export function research(query: string): void {
  query = query.trim();
  if (!query) throw new Error('Search query must not be blank.');
  console.log(chalk.bold.red(`\n  FUSE CREATINE — Research Search\n`));
  console.log(chalk.gray(`  Searching for: "${query}"\n`));

  const results: { file: string; matches: string[] }[] = [];
  searchFiles(RESEARCH_DIR, query.toLowerCase(), results);

  if (results.length === 0) {
    console.log(chalk.yellow('  No results found in research/ folder.\n'));
    return;
  }

  console.log(chalk.bold(`  Found ${results.length} file(s):\n`));

  for (const result of results) {
    console.log(chalk.bold(`  📄 research/${result.file}`));
    for (const match of result.matches) {
      console.log(chalk.gray(match));
    }
    console.log();
  }
}
