import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const FILE = join(homedir(), 'Library/LaunchAgents/com.jobpilot.app.plist'), ROOT = join(import.meta.dirname, '../..');
const x = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

export const loginItem = (node: string, root: string, path: string): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>com.jobpilot.app</string>
  <key>ProgramArguments</key><array><string>${x(node)}</string><string>${x(join(root, 'src/main.ts'))}</string></array>
  <key>WorkingDirectory</key><string>${x(root)}</string>
  <key>EnvironmentVariables</key><dict><key>NO_OPEN</key><string>1</string><key>PATH</key><string>${x(path)}</string></dict>
  <key>RunAtLoad</key><true/>
</dict></plist>
`;
export const autostartAvailable = process.platform === 'darwin';
export const autostartOn = (): boolean => autostartAvailable && existsSync(FILE);
/** Takes effect at the next login, so the copy running now is left alone. */
export function setAutostart(on: boolean): void {
  if (!autostartAvailable) throw new Error('Starting at login needs macOS');
  if (!on) return rmSync(FILE, { force: true });
  mkdirSync(join(homedir(), 'Library/LaunchAgents'), { recursive: true });
  writeFileSync(FILE, loginItem(process.execPath, ROOT, process.env.PATH ?? '/usr/bin:/bin'));
}
