import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  SANDBOX_EXEC,
  buildWriteSandboxProfile,
  protectedDirsFromEnv,
  wrapWithWriteSandbox,
} from '../src/runtimes/write-sandbox.js';

describe('wrapWithWriteSandbox', () => {
  it('wraps a runtime in sandbox-exec on macOS', () => {
    let out = wrapWithWriteSandbox({
      agentId: 'claude', command: '/bin/claude', args: ['-p'], cwd: '/p/studio',
      platform: 'darwin', sandboxExists: () => true,
    });
    expect(out.command).toBe(SANDBOX_EXEC);
    expect(out.args.slice(0, 1)).toEqual(['-p']);
    expect(out.args.slice(2)).toEqual(['/bin/claude', '-p']);
  });

  it('leaves codex to its own sandbox, which cannot run inside another', () => {
    let out = wrapWithWriteSandbox({
      agentId: 'codex', command: 'codex', args: [], cwd: '/p/studio',
      platform: 'darwin', sandboxExists: () => true,
    });
    expect(out.command).toBe('codex');
    expect(out.skipped).toMatch(/codex/);
  });

  it('says why it did not wrap elsewhere', () => {
    let out = wrapWithWriteSandbox({
      agentId: 'claude', command: 'claude', args: [], cwd: '/p/studio', platform: 'linux',
    });
    expect(out.profile).toBeNull();
    expect(out.skipped).toMatch(/linux/);
  });

  it('reads protected folders from the host', () => {
    expect(protectedDirsFromEnv({ OD_AGENT_PROTECTED_DIRS: ['/a', 'rel', '/b'].join(path.delimiter) }))
      .toEqual(['/a', '/b']);
  });
});

describe.runIf(process.platform === 'darwin' && fs.existsSync(SANDBOX_EXEC))('the write sandbox, applied', () => {
  let root: string;
  let home: string;
  let project: string;
  let studio: string;

  beforeEach(() => {
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'od-wsb-')));
    home = path.join(root, 'home');
    project = path.join(home, 'Documents', 'research', 'proj');
    studio = path.join(project, 'studio');
    for (let d of [studio, path.join(project, 'notes'), path.join(home, '.claude'), path.join(home, 'Library', 'Caches')]) {
      fs.mkdirSync(d, { recursive: true });
    }
    fs.writeFileSync(path.join(project, 'notes', 'n.md'), 'mine');
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  let attempt = (target: string) => {
    let profile = buildWriteSandboxProfile({
      cwd: studio,
      linkedDirs: [path.join(project, 'notes')],
      projectRoot: project,
      homeDir: home,
    });
    try {
      execFileSync(SANDBOX_EXEC, ['-p', profile, '/bin/sh', '-c', 'echo x > "$1"', 'sh', target], { stdio: 'pipe' });
      return 'written';
    }
    catch {
      return 'denied';
    }
  };

  it('lets the agent write its workspace', () => {
    expect(attempt(path.join(studio, 'deck.html'))).toBe('written');
  });

  it("keeps the user's notes as they were", () => {
    expect(attempt(path.join(project, 'notes', 'n.md'))).toBe('denied');
    expect(fs.readFileSync(path.join(project, 'notes', 'n.md'), 'utf8')).toBe('mine');
  });

  it('keeps the rest of the project and the home folder out of reach', () => {
    expect(attempt(path.join(project, 'new.txt'))).toBe('denied');
    expect(attempt(path.join(home, 'Documents', 'x.txt'))).toBe('denied');
  });

  it("lets the agent CLI keep its own state, but not the user's shell startup", () => {
    expect(attempt(path.join(home, '.claude', 'session.json'))).toBe('written');
    expect(attempt(path.join(home, '.claude.json'))).toBe('written');
    expect(attempt(path.join(home, 'Library', 'Caches', 'c'))).toBe('written');
    expect(attempt(path.join(home, '.zshrc'))).toBe('denied');
  });
});
