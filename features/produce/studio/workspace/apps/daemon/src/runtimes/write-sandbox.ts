// AhaFrog-Research: confine where a design agent may write.
//
// Every runtime is launched non-interactively with its approvals turned off
// (`--permission-mode bypassPermissions`, `--yolo`, `--auto`, ...), and the
// project's notes, papers and data are handed to it as linked directories --
// `--add-dir` for the runtimes that take one. "Read-only" was a sentence in the
// prompt, so nothing stopped an agent from rewriting a user's notes.
//
// The fix has to hold for two dozen CLIs that each have their own idea of a
// sandbox, so it is enforced around the process rather than through any one
// CLI's flags: on macOS the agent runs under sandbox-exec with a profile that
// denies file writes under the user's home, then re-allows what an agent CLI
// needs to run at all (its dot-directories and ~/Library caches), then denies
// the linked directories and the research project again, and finally allows
// the agent's own working directory. Seatbelt applies the last matching rule,
// so that order is the policy.
//
// Codex is left alone: it applies its own Seatbelt profile (workspace-write,
// writable roots = its cwd plus --add-dir, and it is never given the linked
// directories), and a sandbox cannot be applied inside another one.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SANDBOX_EXEC = '/usr/bin/sandbox-exec';

// Files that run code the next time the user opens a shell or logs in. An
// agent may write its own dotfiles (~/.claude.json and the like) but not these.
const PERSISTENCE_PATHS = [
  '.zshrc', '.zshenv', '.zprofile', '.zlogin',
  '.bashrc', '.bash_profile', '.profile',
  '.ssh', '.gitconfig', '.config/git',
  'Library/LaunchAgents',
];

export interface WriteSandboxInput {
  agentId?: string | null;
  command: string;
  args: string[];
  // The directory the agent works in, which stays writable
  cwd: string;
  // Folders the agent is shown but must not change
  linkedDirs?: Array<string | null | undefined>;
  // The research project this design workspace belongs to, when it is one
  projectRoot?: string | null;
  // More folders to protect, from the host (OD_AGENT_PROTECTED_DIRS)
  protectedDirs?: Array<string | null | undefined>;
  platform?: NodeJS.Platform;
  homeDir?: string;
  sandboxExists?: () => boolean;
}

export interface WriteSandboxResult {
  command: string;
  args: string[];
  // null when the launch is not wrapped, with the reason in `skipped`
  profile: string | null;
  skipped?: string;
}

// Seatbelt string literal: backslash and quote are the only escapes
function quote(p: string): string {
  return '"' + p.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
}

function regexQuote(p: string): string {
  return p.replace(/[.*+?^${}()|[\]\\/"]/g, '\\$&');
}

// Seatbelt matches the real path: /tmp is /private/tmp, /var is /private/var
function realPaths(p: string): string[] {
  let out = [path.resolve(p)];
  try {
    let real = fs.realpathSync(p);
    if (!out.includes(real)) out.push(real);
  }
  catch {
    // Not there yet; the literal path is all there is to match
  }
  return out;
}

function clean(dirs: Array<string | null | undefined> | undefined): string[] {
  return (dirs || []).filter((d): d is string => typeof d === 'string' && path.isAbsolute(d));
}

export function protectedDirsFromEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  return clean(String(env.OD_AGENT_PROTECTED_DIRS || '').split(path.delimiter));
}

export function buildWriteSandboxProfile({
  cwd,
  linkedDirs,
  projectRoot,
  protectedDirs,
  homeDir = os.homedir(),
}: Pick<WriteSandboxInput, 'cwd' | 'linkedDirs' | 'projectRoot' | 'protectedDirs' | 'homeDir'>): string {
  let subpaths = (dirs: string[]) => dirs.flatMap(realPaths).map(d => `(subpath ${quote(d)})`).join(' ');
  let homes = realPaths(homeDir);
  let lines = [
    '(version 1)',
    '(allow default)',
    `(deny file-write* ${subpaths([homeDir])})`,
    // The agent CLI's own state: ~/.claude, ~/.codex, ~/.cache, ~/.npm,
    // ~/.claude.json, ~/Library/Caches, its keychain entry...
    `(allow file-write* ${homes.map(h => `(regex #"^${regexQuote(h)}/\\.[^/]+")`).join(' ')} `
      + `${subpaths([path.join(homeDir, 'Library')])})`,
    `(deny file-write* ${subpaths(PERSISTENCE_PATHS.map(p => path.join(homeDir, p)))})`,
  ];
  let guarded = [...clean(protectedDirs), ...clean(linkedDirs), ...clean([projectRoot])];
  if (guarded.length) {
    lines.push(`(deny file-write* ${subpaths(guarded)})`);
  }
  // Last, so it wins over everything above: the workspace itself
  lines.push(`(allow file-write* ${subpaths([cwd])})`);
  return lines.join('\n');
}

export function wrapWithWriteSandbox(input: WriteSandboxInput): WriteSandboxResult {
  let {
    agentId,
    command,
    args,
    cwd,
    platform = process.platform,
    sandboxExists = () => fs.existsSync(SANDBOX_EXEC),
  } = input;
  if (platform !== 'darwin') {
    return { command, args, profile: null, skipped: 'no write sandbox on ' + platform };
  }
  if (typeof agentId === 'string' && agentId.trim().toLowerCase() === 'codex') {
    return { command, args, profile: null, skipped: 'codex applies its own sandbox' };
  }
  if (!cwd || !path.isAbsolute(cwd)) {
    return { command, args, profile: null, skipped: 'no working directory' };
  }
  if (!sandboxExists()) {
    return { command, args, profile: null, skipped: SANDBOX_EXEC + ' not found' };
  }
  let profile = buildWriteSandboxProfile(input);
  return { command: SANDBOX_EXEC, args: ['-p', profile, command, ...args], profile };
}
