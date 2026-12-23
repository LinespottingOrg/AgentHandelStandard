import type { Problem } from "./types.js";

export class SacpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly problem: Problem;
  readonly retryable: boolean;

  constructor(problem: Problem) {
    super(problem.detail || problem.title || problem.code);
    this.name = "SacpError";
    this.status = problem.status;
    this.code = problem.code;
    this.problem = problem;
    this.retryable = Boolean(problem.retryable);
  }
}

export function problemBody(
  status: number,
  code: string,
  title: string,
  extra: Record<string, unknown> = {},
): Problem {
  return {
    type: "https://standardagentcommerceprotocol.org/api/#err-" + code,
    title,
    status,
    code,
    retryable: status === 429 || status === 503 || code === "signature_expired",
    ...extra,
  };
}

export async function readProblem(response: Response): Promise<Problem> {
  const text = await response.text();
  try {
    const parsed = JSON.parse(text) as Problem;
    if (parsed && typeof parsed === "object" && parsed.code) {
      return {
        ...parsed,
        type: parsed.type || "https://standardagentcommerceprotocol.org/api/#err-" + parsed.code,
        title: parsed.title || parsed.code,
        status: parsed.status || response.status,
        code: parsed.code,
      };
    }
  } catch {
    /* fall through */
  }
  return problemBody(response.status, "invalid_request", "Invalid request", {
    detail: text.slice(0, 200),
  });
}
