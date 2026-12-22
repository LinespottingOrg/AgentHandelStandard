const MAP_FIELDS = [
  "agents",
  "nonces",
  "idem",
  "checkouts",
  "returns",
  "returnedQty",
  "orders",
  "disputes",
  "fulfillment",
  "webhooks",
  "transient",
  "rate",
];

export function createState() {
  return {
    keys: null,
    agentKeys: null,
    agentPrivate: null,
    agents: new Map(),
    nonces: new Map(),
    idem: new Map(),
    checkouts: new Map(),
    returns: new Map(),
    returnedQty: new Map(),
    orders: new Map(),
    disputes: new Map(),
    fulfillment: new Map(),
    webhooks: new Map(),
    transient: new Map(),
    rate: new Map(),
  };
}

export function serializeState(state) {
  const out = {
    keys: state.keys || null,
    agentKeys: state.agentKeys || null,
    agentPrivate: state.agentPrivate || null,
  };
  for (const field of MAP_FIELDS) {
    const map = state[field] instanceof Map ? state[field] : new Map();
    out[field] = [...map.entries()];
  }
  return out;
}

export function hydrateState(raw) {
  const state = createState();
  if (!raw || typeof raw !== "object") return state;
  state.keys = raw.keys || null;
  state.agentKeys = raw.agentKeys || null;
  state.agentPrivate = raw.agentPrivate || null;
  for (const field of MAP_FIELDS) {
    const rows = Array.isArray(raw[field]) ? raw[field] : [];
    state[field] = new Map(rows);
  }
  return state;
}
