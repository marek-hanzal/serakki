import { createHash } from "node:crypto";
import { Effect, Schedule } from "effect";
import { z } from "zod";
import type { WelcomeMail } from "../service/WelcomeMail";
import { WelcomeMailArtwork } from "../constant/WelcomeMailArtwork";
import { MailError } from "../error/MailError";
import { renderWelcomeMailFx } from "./renderWelcomeMailFx";
import { sendMailFx } from "./sendMailFx";

/** Render once; every retry uses the same bytes and opaque account key within the four-second budget. */
export const createWelcomeMailFx = Effect.fn("createWelcomeMailFx")(function* (options: {
	readonly origin: string;
	readonly assetOrigin?: string;
	readonly apiKey: string | undefined;
	readonly sender: string | undefined;
	readonly name: string | undefined;
	readonly fetchFn?: typeof fetch;
}) {
	const sendFx: WelcomeMail["sendFx"] = (user) =>
		Effect.gen(function* () {
			if (!options.apiKey || !options.sender || !options.name)
				return yield* Effect.fail(
					new MailError({
						reason: "unavailable",
					}),
				);
			const recipient = yield* Effect.try({
				try: () => z.email().parse(user.email),
				catch: () =>
					new MailError({
						reason: "link",
					}),
			});
			const idempotencyKey = `welcome/${createHash("sha256").update(user.id).digest("hex")}`;
			const content = yield* renderWelcomeMailFx({
				name: options.name,
				email: recipient,
				origin: options.origin,
				artworkUrl: new URL(WelcomeMailArtwork.path, options.assetOrigin ?? options.origin)
					.href,
			});
			yield* sendMailFx({
				...options,
				recipient,
				content,
				idempotencyKey,
			}).pipe(
				Effect.timeoutOrElse({
					duration: 1_000,
					orElse: () =>
						Effect.fail(
							new MailError({
								reason: "unavailable",
								retryable: true,
							}),
						),
				}),
				Effect.retry({
					times: 2,
					schedule: Schedule.exponential(250),
					while: (error) => error.retryable === true,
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
		);
	return {
		sendFx,
	} satisfies WelcomeMail;
});
