import type { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";

/** The settlement of a request whose cancellation reached it before its protected commit boundary. */
export const GameWorkerCancelledError = {
	code: "cancelled",
	message: "The request was cancelled before commit.",
} as const satisfies GameWorkerErrorSchema.Type;
