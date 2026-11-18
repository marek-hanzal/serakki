import { GameWorkerErrorSchema } from "~/game-worker/schema/GameWorkerErrorSchema";
import { isMatching, match, P } from "ts-pattern";

/** Normalizes only the external boundary; domain failures retain their explicit code when already admitted. */
export const normalizeGameWorkerErrorFn = (
	cause: unknown,
	code: GameWorkerErrorSchema.Type["code"] = "internal-failure",
): GameWorkerErrorSchema.Type => {
	const parsed = GameWorkerErrorSchema.safeParse(cause);
	if (
		isMatching(
			{
				success: true,
			},
			parsed,
		)
	)
		return parsed.data;
	const message = match(cause)
		.with(P.instanceOf(Error), ({ message }) => message)
		.with(P.string, (message) => message)
		.otherwise(() => "Engine worker operation failed.");
	return {
		code,
		message: message.slice(0, 8192),
	};
};
