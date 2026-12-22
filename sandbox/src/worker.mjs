import { createState, handleRequest, hydrateState, serializeState } from "./app.mjs";

const memory = createState();
const STATE_KEY = "sandbox-state";

async function loadPersisted(storage) {
  const raw = await storage.get(STATE_KEY);
  return hydrateState(raw);
}

async function savePersisted(storage, state) {
  await storage.put(STATE_KEY, serializeState(state));
}

export class SandboxDurableObject {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.state = null;
    this.ready = ctx.blockConcurrencyWhile(async () => {
      this.state = await loadPersisted(ctx.storage);
    });
  }

  async fetch(request) {
    await this.ready;
    if (!this.state) this.state = await loadPersisted(this.ctx.storage);
    try {
      return await handleRequest(request, this.env, this.state);
    } finally {
      await savePersisted(this.ctx.storage, this.state);
    }
  }
}

export default {
  async fetch(request, env) {
    const bindings = env || {};
    if (bindings.SANDBOX_STATE) {
      const id = bindings.SANDBOX_STATE.idFromName("global");
      return bindings.SANDBOX_STATE.get(id).fetch(request);
    }
    return handleRequest(request, bindings, memory);
  },
};
