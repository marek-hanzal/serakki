import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

/** Publication and admission budgets are independent of the simulation cadence. */
export const GameWorkerLimits = {
	maxViewHz: 30,
	maxPendingRequests: 64,
} as const satisfies GameWorkerProtocolSchema.Limits;
