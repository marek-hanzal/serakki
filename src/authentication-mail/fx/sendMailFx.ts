import { Clock, Effect } from "effect";
import { z } from "zod";
import { readRetryAfterFn } from "~/backend-connection/fn/readRetryAfterFn";
import { MailError } from "../error/MailError";
import type { MailContent } from "../type/MailContent";

/** Direct Auth provider boundary; the caller owns admission, keys and delivery state. */
export const sendMailFx = Effect.fn("sendMailFx")(
	(options: {
		readonly apiKey: string | undefined;
		readonly sender: string | undefined;
		readonly name: string | undefined;
		readonly recipient: string;
		readonly content: MailContent;
		readonly idempotencyKey: string;
		readonly signal?: AbortSignal;
		readonly fetchFn?: typeof fetch;
	}) =>
		Effect.gen(function* () {
			if (!options.apiKey || !options.sender || !options.name)
				return yield* Effect.fail(
					new MailError({
						reason: "unavailable",
					}),
				);
			const fetchFn = options.fetchFn ?? fetch;
			const clock = yield* Clock.Clock;
			yield* Effect.tryPromise({
				try: async (signal) => {
					const response = await fetchFn("https://api.resend.com/emails", {
						method: "POST",
						signal:
							options.signal === undefined
								? signal
								: AbortSignal.any([
										signal,
										options.signal,
									]),
						headers: {
							Authorization: `Bearer ${options.apiKey}`,
							"Content-Type": "application/json",
							"Idempotency-Key": options.idempotencyKey,
						},
						body: JSON.stringify({
							from: `${options.name} <${options.sender}>`,
							to: [
								options.recipient,
							],
							...options.content,
						}),
					});
					if (!response.ok) {
						await response.body?.cancel();
						throw new MailError({
							reason: "unavailable",
							status: response.status,
							retryAfter: readRetryAfterFn(
								response.headers.get("Retry-After"),
								clock.currentTimeMillisUnsafe(),
							),
						});
					}
					z.object({
						id: z.string().min(1),
					}).parse(await response.json());
				},
				catch: (cause) =>
					cause instanceof MailError
						? cause
						: new MailError({
								reason: "unavailable",
							}),
			});
		}),
);
