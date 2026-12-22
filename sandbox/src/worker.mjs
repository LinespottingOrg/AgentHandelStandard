import { createState, handleRequest } from "./app.mjs";

const state = createState();

export default {
  async fetch(request, env) {
    return handleRequest(request, env || {}, state);
  },
};
