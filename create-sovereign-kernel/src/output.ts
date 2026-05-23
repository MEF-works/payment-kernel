import chalk from 'chalk';

export function printError(what: string, why: string, next: string): void {
  console.error(chalk.red(`\n  ✗ ${what}`));
  console.error(`    ${why}`);
  console.error(`    ${next}\n`);
  process.exit(1);
}

export function printWarning(message: string): void {
  console.log(chalk.yellow(`\n  ⚠  ${message}\n`));
}

export function printSuccess(message: string): void {
  console.log(chalk.green(`  ✓ ${message}`));
}

export function printLine(message: string): void {
  console.log(`  ${message}`);
}

export function printHeader(): void {
  console.log('\n  Sovereign Payment Kernel — Setup\n');
}
