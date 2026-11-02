import { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";

/** Normalizes only the external boundary; domain failures retain their explicit code when already admitted. */
export const normalizeGameWorkerErrorFn = (
	cause: unknown,
	code: GameWorkerErrorSchema.Type["code"] = "internal-failure",
): GameWorkerErrorSchema.Type => {
	const parsed = GameWorkerErrorSchema.safeParse(cause);
	if (parsed.success) return parsed.data;
	let message = "Engine worker operation failed.";
	if (cause instanceof Error) message = cause.message;
	else if (typeof cause === "string") message = cause;
	return {
		code,
		message: message.slice(0, 8192),
	};
};
