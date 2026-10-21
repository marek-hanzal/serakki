import { Clock, Duration, Effect, Schedule } from "effect";
import { z } from "zod";
import { readRetryAfterFn } from "~/backend-connection/fn/readRetryAfterFn";
import { MailError } from "../error/MailError";
import type { MailContent } from "../type/MailContent";

/** Bounded account-mail delivery; callers own admission, immutable content and delivery keys. */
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
			const started = yield* Clock.monotonicTimeNanos;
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
			}).pipe(
				Effect.retry({
					while: (error) => error.status === 429 || error.status === 503,
					schedule: Schedule.exponential(250).pipe(
						Schedule.upTo({
							times: 2,
						}),
						Schedule.setInputType<MailError>(),
						Schedule.modifyDelay(({ input: error, duration }) =>
							Effect.gen(function* () {
								const delay = Math.max(
									Duration.toMillis(duration),
									error.retryAfter ?? 0,
								);
								const elapsed =
									Number((yield* Clock.monotonicTimeNanos) - started) / 1_000_000;
								// Never retry early or start a wait that leaves no time for another attempt.
								if (delay >= 4_000 - elapsed) return yield* Effect.fail(error);
								return delay;
							}),
						),
					),
				}),
			);
		}).pipe(
			Effect.timeoutOrElse({
				duration: 4_000,
				orElse: () =>
					Effect.fail(
						new MailError({
							reason: "unavailable",
						}),
					),
			}),
		),
);
