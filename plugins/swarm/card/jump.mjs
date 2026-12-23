// Author: buhongchao
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import activity from './activity.cjs';

const validId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const unavailable = () => ({ state: 'unavailable' });

export function invokeAgent(label, marker) {
  if (process.platform !== 'win32' || !process.env.SystemRoot) return false;
  const executable = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const script = fileURLToPath(new URL('open-agent.ps1', import.meta.url));
  return new Promise((resolve) => {
    execFile(executable, ['-NoProfile', '-NonInteractive', '-File', script], {
      windowsHide: true, timeout: 4200, maxBuffer: 4096,
      env: { ...process.env, SWARM_CLICK: marker, SWARM_AGENT: label },
    }, (error, stdout) => resolve(!error && stdout.trim() === 'invoked'));
  });
}

// Only the host supplies the chat. The app can select a confirmed post in that chat.
// The thread ID from a rendered row is a stale-selection check, never a lookup key.
export async function jump(home, history, thread, args, invoke = invokeAgent) {
  try {
    if (!validId.test(thread) || !validId.test(args.agentId) || !args.postId) return unavailable();
    const root = history.rootOf(thread);
    if (!root || root.id !== thread) return unavailable();
    const agent = history.resolveAgent(root.id, args.postId);
    if (!agent || agent.threadId !== args.agentId || agent.threadId === root.id) return unavailable();
    if (agent.canInvoke && args.before == null && /^[a-f0-9]{32}$/.test(args.click || '')) {
      try {
        if (await invoke(agent.displayName, args.click)) return { state: 'invoked' };
      } catch {
        // A blocked or unavailable desktop adapter still permits a local read.
      }
    }
    return { state: 'detail', ...activity.readActivity(home, agent.threadId, args.before ?? null) };
  } catch {
    return unavailable();
  }
}

export function registerJump(server, registerAppTool, z, home, getHistory) {
  registerAppTool(server, 'open_agent', {
    title: '查看子智能体',
    description: 'Open the author of a Swarm post on a user click. Only available to the panel.',
    inputSchema: {
      postId: z.string().min(1).max(128),
      agentId: z.string().length(36),
      click: z.string().regex(/^[a-f0-9]{32}$/).optional(),
      before: z.number().int().nonnegative().optional(),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    _meta: { ui: { visibility: ['app'] } },
  }, async (args, ctx) => {
    let result = unavailable();
    const thread = ctx?._meta?.threadId;
    if (typeof thread === 'string' && validId.test(thread)) {
      try { result = await jump(home, getHistory(), thread.toLowerCase(), args); } catch {}
    }
    // Only the panel consumes detail. Do not put a transcript into model context.
    return { content: [], structuredContent: { state: result.state }, _meta: { agentView: result } };
  });
}
