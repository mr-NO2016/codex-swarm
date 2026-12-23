// Author: buhongchao
import { App, applyHostStyleVariables, applyDocumentTheme } from '@modelcontextprotocol/ext-apps';
const app = new App(
  { name: 'codex_swarm', version: '0.3.0' },
  { availableDisplayModes: ['fullscreen'] },
  { autoResize: false }
);
let timer,
  loading = false,
  connected = false,
  prior = '',
  stopped = false,
  delay = 2400;
const paint = (d) => {
  if (!d || !Array.isArray(d.posts)) return;
  const sig = d.state + '|' + d.revision;
  if (prior !== sig) {
    window.renderDiscussion(d);
    prior = sig;
  }
};
const fail = () => {
  delay = Math.min(30000, delay * 2);
  paint({ state: 'offline', revision: 'offline', posts: [] });
};
function receive(value) {
  const d = value?._meta?.discussion;
  if (!d || value.isError) {
    fail();
    return;
  }
  paint(d);
  delay = d.state === 'offline' ? 12000 : 2400;
}
function style(ctx) {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}
function schedule(ms = delay) {
  clearTimeout(timer);
  if (!stopped && connected && !document.hidden) timer = setTimeout(poll, ms);
}
async function poll() {
  if (stopped || !connected || document.hidden || loading) return;
  loading = true;
  try {
    receive(await app.callServerTool({ name: 'refresh_discussion', arguments: {} }, { timeout: 7500 }));
  } catch {
    fail();
  } finally {
    loading = false;
    schedule();
  }
}
window.openSwarmAgent = async (args) => {
  const result = await app.callServerTool({ name: 'open_agent', arguments: args }, { timeout: 12000 });
  if (result.isError || !result._meta?.agentView) throw new Error('Agent view unavailable');
  return result._meta.agentView;
};
app.ontoolresult = (result) => { if (!result?._meta?.agentView) receive(result); };
app.onhostcontextchanged = style;
app.onteardown = async () => {
  stopped = true;
  clearTimeout(timer);
  return {};
};
document.addEventListener('visibilitychange', () => schedule(60));
app
  .connect()
  .then(() => {
    connected = true;
    style(app.getHostContext());
    schedule(prior ? delay : 350);
  })
  .catch(fail);
