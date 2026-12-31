import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { Permanent } from './worker.ts';

export interface ModelRequest {
  model: string;
  system: string;
  prompt: string;
  schema: unknown;
}
export interface Model {
  generate<T>(r: ModelRequest): Promise<T>;
}

/** Uses the Claude Code login already on this computer. Tools are off, so text in a job post cannot trigger actions. */
export class ClaudeCli implements Model {
  generate<T>(r: ModelRequest): Promise<T> {
    return new Promise((resolve, reject) => {
      const p = spawn(
        'claude',
        [
          '-p',
          '--model',
          r.model,
          '--safe-mode',
          '--tools',
          '',
          '--strict-mcp-config',
          '--no-session-persistence',
          '--output-format',
          'json',
          '--system-prompt',
          r.system,
          '--json-schema',
          JSON.stringify(r.schema),
        ],
        { cwd: tmpdir(), timeout: 240_000 },
      );
      let out = '',
        err = '';
      p.stdout.setEncoding('utf8').on('data', (d) => (out += d));
      p.stderr.setEncoding('utf8').on('data', (d) => (err += d));
      p.stdin.on('error', () => {});
      p.on('error', (e: NodeJS.ErrnoException) =>
        reject(
          e.code === 'ENOENT' ? new Permanent('Claude Code is not installed. See https://claude.com/claude-code') : e,
        ),
      );
      p.on('close', () => {
        try {
          const j = JSON.parse(out);
          if (j.is_error || j.structured_output == null)
            return reject(new Error(`Claude: ${String(j.result ?? j.subtype).slice(0, 300)}`));
          resolve(j.structured_output as T);
        } catch {
          reject(new Error(`Claude returned no usable answer. ${err.slice(0, 300)}`));
        }
      });
      p.stdin.end(r.prompt);
    });
  }
}
