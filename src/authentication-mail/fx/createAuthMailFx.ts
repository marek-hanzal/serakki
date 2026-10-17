import { Clock, Duration, Effect, Schedule } from "effect";
import { z } from "zod";
import { MailError } from "../error/MailError";
import type { AuthMail } from "../service/AuthMail";
import { renderAuthMailFx } from "./renderAuthMailFx";
import { AuthMailArtwork } from "../constant/AuthMailArtwork";
import { sendMailFx } from "./sendMailFx";

/** Better Auth supplies the public one-time link; Resend deduplicates identical delivery attempts. */
export const createAuthMailFx = Effect.fn("createAuthMailFx")(function* (options: {
	readonly origin: string;
	readonly assetOrigin?: string;
	readonly apiKey: string | undefined;
	readonly sender: string | undefined;
	readonly name: string | undefined;
	readonly callbackOrigins?: readonly string[];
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
			const { url, registration } = yield* Effect.try({
				try: () => {
					z.email().parse(message.email);
					const url = new URL(message.url);
					if (
						url.origin !== options.origin ||
						url.pathname !== "/api/auth/magic-link/verify" ||
						url.username ||
						url.password ||
						url.hash ||
						!message.token ||
						url.searchParams.get("token") !== message.token
					)
						throw new Error("Invalid Auth link.");
					for (const name of [
						"callbackURL",
						"newUserCallbackURL",
						"errorCallbackURL",
					]) {
						const value = url.searchParams.get(name);
						if (
							value !== null &&
							![
								options.origin,
								...(options.callbackOrigins ?? []),
							].includes(new URL(value).origin)
						)
							throw new Error("Invalid callback origin.");
					}
					const callback = new URL(url.searchParams.get("callbackURL") ?? "");
					return {
						url,
						registration: callback.pathname === "/my/welcome",
					};
				},
				catch: () =>
					new MailError({
						reason: "link",
					}),
			});
			// Hash the exact token identity; neither a raw token nor an email belongs in request headers.
			const key = yield* Effect.tryPromise({
				try: async () =>
					Buffer.from(
						await crypto.subtle.digest(
							"SHA-256",
							new TextEncoder().encode(`${message.email}\0${message.token}`),
						),
					).toString("hex"),
				catch: () =>
					new MailError({
						reason: "unavailable",
					}),
			});
			const content = yield* renderAuthMailFx({
				name: options.name ?? "Serakki",
				email: message.email,
				url: url.href,
				registration,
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
