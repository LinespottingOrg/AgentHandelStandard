import type { Problem } from "./types.js";
export declare class SacpError extends Error {
    readonly status: number;
    readonly code: string;
    readonly problem: Problem;
    readonly retryable: boolean;
    constructor(problem: Problem);
}
export declare function problemBody(status: number, code: string, title: string, extra?: Record<string, unknown>): Problem;
export declare function readProblem(response: Response): Promise<Problem>;
//# sourceMappingURL=errors.d.ts.map