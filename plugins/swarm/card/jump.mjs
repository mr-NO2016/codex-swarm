// Author: buhongchao
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const validId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const states = new Set(['opened', 'unconfirmed', 'blocked', 'missing', 'ambiguous', 'unsupported', 'unavailable', 'stale']);

export function invokeAgent(label, marker) {
  if (process.platform !== 'win32' || !process.env.SystemRoot) return 'unsupported';
  const executable = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = fileURLToPath(new URL('open-agent.ps1', import.meta.url));
  return new Promise((resolve) => {
    execFile(executable, ['-NoProfile', '-NonInteractive', '-File', script], {
      windowsHide: true, timeout: 6500, maxBuffer: 4096,
      env: { ...process.env, SWARM_CLICK: marker, SWARM_AGENT: label, SWARM_NAV_VERSION: '2' },
    }, (error, stdout) => resolve(error ? 'unavailable' : stdout.trim()));
  });
}

// Only the host supplies the chat. The app can select a confirmed post in that chat.
// The thread ID from a rendered row is a stale-selection check, never a lookup key.
export async function jump(history, thread, args, invoke = invokeAgent) {
  try {
    if (!validId.test(thread) || !validId.test(args.agentId) || !args.postId ||
        !/^[a-f0-9]{32}$/.test(args.click || '')) return { state: 'blocked' };
    const root = history.rootOf(thread);
    if (!root || root.id !== thread) return { state: 'stale' };
    const agent = history.resolveAgent(root.id, args.postId);
    if (!agent || agent.threadId !== args.agentId || agent.threadId === root.id) return { state: 'stale' };
    if (!agent.canInvoke) return { state: 'ambiguous' };
    const result = await invoke(agent.displayName, args.click);
    return { state: states.has(result) ? result : 'unconfirmed' };
  } catch {
    return { state: 'unavailable' };
  }
}

export function registerJump(server, registerAppTool, z, getHistory) {
  registerAppTool(server, 'open_agent', {
    title: '查看子智能体',
    description: 'Open the author of a Swarm post on a user click. Only available to the panel.',
    inputSchema: {
      postId: z.string().min(1).max(128),
      agentId: z.string().length(36),
      click: z.string().regex(/^[a-f0-9]{32}$/),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { visibility: ['app'] } },
  }, async (args, ctx) => {
    let result = { state: 'unavailable' };
    const thread = ctx?._meta?.threadId;
    if (typeof thread === 'string' && validId.test(thread)) {
      try { result = await jump(getHistory(), thread.toLowerCase(), args); } catch {}
    }
    // Navigation never reads the subagent transcript.
    return { content: [], structuredContent: { state: result.state }, _meta: { agentView: result } };
  });
}
