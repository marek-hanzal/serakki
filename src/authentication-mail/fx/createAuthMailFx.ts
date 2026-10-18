import { Clock, Duration, Effect, Schedule } from "effect";
import { z } from "zod";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { EmailOtp } from "~/authentication/constant/EmailOtp";
import { MailError } from "../error/MailError";
import type { AuthMail } from "../service/AuthMail";
import { renderAuthMailFx } from "./renderAuthMailFx";
import { AuthMailArtwork } from "../constant/AuthMailArtwork";
import { sendMailFx } from "./sendMailFx";

/** Better Auth supplies the code; one logical delivery retains its identity through transport retry. */
export const createAuthMailFx = Effect.fn("createAuthMailFx")(function* (options: {
	readonly origin: string;
	readonly assetOrigin?: string;
	readonly apiKey: string | undefined;
	readonly sender: string | undefined;
	readonly name: string | undefined;
	readonly fetchFn?: typeof fetch;
}) {
	const configured = Boolean(options.apiKey && options.sender && options.name);
	const sendFx: AuthMail["sendFx"] = (message) =>
		Effect.gen(function* () {
			const started = yield* Clock.monotonicTimeNanos;
			if (!configured)
				return yield* Effect.fail(
					new MailError({
						reason: "unavailable",
					}),
				);
			yield* Effect.try({
				try: () =>
					z
						.strictObject({
							email: z.email(),
							otp: z.string().length(EmailOtp.length).regex(/^\d+$/),
							signal: z.custom<AbortSignal>().optional(),
						})
						.parse(message),
				catch: () =>
					new MailError({
						reason: "code",
					}),
			});
			// A later credential can repeat the same digits; it still needs a new delivery.
			const key = yield* yield* RuntimeIdentityFx;
			const content = yield* renderAuthMailFx({
				name: options.name ?? "Serakki",
				email: message.email,
				otp: message.otp,
				artworkUrl: new URL(AuthMailArtwork.path, options.assetOrigin ?? options.origin)
					.href,
			});
			yield* sendMailFx({
				...options,
				recipient: message.email,
				content,
				idempotencyKey: `auth/${key}`,
				signal: message.signal,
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
			// Better Auth passes its request signal separately from the Effect runtime.
			Effect.raceFirst(
				Effect.callback<never, MailError>((resumeFn) => {
					const signal = message.signal;
					if (signal === undefined) return;
					const abortFn = () =>
						resumeFn(
							Effect.fail(
								new MailError({
									reason: "unavailable",
								}),
							),
						);
					if (signal.aborted) return abortFn();
					signal.addEventListener("abort", abortFn, {
						once: true,
					});
					return Effect.sync(() => signal.removeEventListener("abort", abortFn));
				}),
			),
			Effect.timeoutOrElse({
				duration: 4_000,
				orElse: () =>
					Effect.fail(
						new MailError({
							reason: "unavailable",
						}),
					),
			}),
		);
	return {
		sendFx,
	} satisfies AuthMail;
});
