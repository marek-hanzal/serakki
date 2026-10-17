import { Effect } from "effect";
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
					if (
						![
							"/api/auth/callback",
							"/api/registration/callback",
						].includes(callback.pathname)
					)
						throw new Error("Invalid callback path.");
					return {
						url,
						registration: callback.pathname === "/api/registration/callback",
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
			});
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
	} satisfies AuthMail;
});
