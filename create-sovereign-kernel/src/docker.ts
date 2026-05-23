import { existsSync } from 'fs';
import { join, resolve } from 'path';
import execa from 'execa';
import ora from 'ora';
import { printError } from './output';

export function findDockerComposeDir(cwd: string): string {
  const candidates = [
    cwd,
    resolve(cwd, '..'),
    resolve(__dirname, '..', '..'),
  ];

  for (const dir of candidates) {
    if (existsSync(join(dir, 'docker-compose.yml'))) {
      return dir;
    }
  }

  printError(
    'docker-compose.yml not found',
    'This installer must run inside the Sovereign Payment Kernel repository.',
    'Clone the kernel repo, cd into it, and run npx create-sovereign-kernel again.',
  );

  return cwd;
}

export async function startDockerStack(composeDir: string): Promise<void> {
  const spinner = ora('Starting kernel...').start();

  try {
    await execa('docker', ['compose', 'pull'], {
      cwd: composeDir,
      stdio: 'pipe',
    });

    await execa('docker', ['compose', 'up', '-d'], {
      cwd: composeDir,
      stdio: 'pipe',
    });

    spinner.succeed('Kernel containers started');
  } catch (error: unknown) {
    spinner.fail('Failed to start kernel containers');
    const message = error instanceof Error ? error.message : 'Unknown docker error';
    printError(
      'Docker compose failed',
      message,
      "Run 'docker compose logs' in your kernel directory to debug.",
    );
  }
}
