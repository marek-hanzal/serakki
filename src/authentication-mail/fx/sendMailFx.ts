import { Clock, Effect } from "effect";
import { z } from "zod";
import { MailError } from "../error/MailError";
import type { MailContent } from "../type/MailContent";

const readRetryAfterFn = (header: string | null, now: number): number | undefined => {
	if (header === null) return undefined;
	const value = header.trim();
	if (/^\d+$/.test(value)) return Number(value) * 1_000;
	// Bare numbers are not HTTP dates; keep the same admission as the account fetch policy.
	const date = /[a-z]/i.test(value) ? Date.parse(value) : Number.NaN;
	return Number.isFinite(date) ? Math.max(0, date - now) : undefined;
};

/** One direct provider boundary serves Auth and welcome; callers own admission, keys and delivery state. */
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
						// Resend also uses 409 for changed payloads; only the in-flight-key variant is transient.
						const concurrent =
							response.status === 409 &&
							z
								.object({
									name: z.literal("concurrent_idempotent_requests"),
								})
								.safeParse(await response.json().catch(() => undefined)).success;
						if (response.status !== 409) await response.body?.cancel();
						throw new MailError({
							reason: "unavailable",
							status: response.status,
							retryAfter: readRetryAfterFn(
								response.headers.get("Retry-After"),
								clock.currentTimeMillisUnsafe(),
							),
							retryable:
								concurrent || response.status === 429 || response.status >= 500,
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
								retryable: true,
							}),
			});
		}),
);
