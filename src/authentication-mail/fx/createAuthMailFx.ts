import { Effect } from "effect";
import { z } from "zod";
import { AuthMailError } from "../error/AuthMailError";
import type { AuthMail } from "../service/AuthMail";

const escapeHtmlFn = (value: string): string =>
	value.replace(
		/[&<>"']/g,
		(character) =>
			({
				"&": "&amp;",
				"<": "&lt;",
				">": "&gt;",
				'"': "&quot;",
				"'": "&#39;",
			})[character] ?? character,
	);

/** Better Auth supplies the public one-time link; Resend deduplicates identical delivery attempts. */
export const createAuthMailFx = Effect.fn("createAuthMailFx")(function* (options: {
	readonly origin: string;
	readonly apiKey: string | undefined;
	readonly sender: string | undefined;
	readonly name: string | undefined;
	readonly callbackOrigins?: readonly string[];
	readonly fetchFn?: typeof fetch;
}) {
	const fetchFn = options.fetchFn ?? fetch;
	const configured = Boolean(options.apiKey && options.sender && options.name);
	const sendFx: AuthMail["sendFx"] = (message) =>
		Effect.gen(function* () {
			if (!configured)
				return yield* Effect.fail(
					new AuthMailError({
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
					new AuthMailError({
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
					new AuthMailError({
						reason: "unavailable",
					}),
			});
			const action = registration ? "Confirm your email" : "Sign in";
			const subject = `${action} — ${options.name}`;
			const text = `${options.name}\n\n${action} by opening this link in the browser where you requested it:\n${url.href}\n\nThis link expires in 15 minutes. If you did not request it, ignore this email.`;
			yield* Effect.tryPromise({
				try: async (signal) => {
					const response = await fetchFn("https://api.resend.com/emails", {
						method: "POST",
						signal:
							message.signal === undefined
								? signal
								: AbortSignal.any([
										signal,
										message.signal,
									]),
						headers: {
							Authorization: `Bearer ${options.apiKey}`,
							"Content-Type": "application/json",
							"Idempotency-Key": `auth/${key}`,
						},
						body: JSON.stringify({
							from: `${options.name} <${options.sender}>`,
							to: [
								message.email,
							],
							subject,
							text,
							html: `<html><body style="font-family:system-ui,sans-serif;color:#29251e;max-width:560px;margin:auto;padding:32px"><h1>${escapeHtmlFn(options.name ?? "")}</h1><p>${action} to continue to Serakki.</p><p><a href="${escapeHtmlFn(url.href)}" style="display:inline-block;padding:14px 24px;background:#34495e;color:white;border-radius:6px;text-decoration:none">${action}</a></p><p>Open this link in the browser where you requested it. It expires in 15 minutes.</p><p>If you did not request this email, you can ignore it.</p></body></html>`,
						}),
					});
					if (!response.ok) {
						await response.body?.cancel();
						throw new Error("Mail was not accepted.");
					}
					z.object({
						id: z.string().min(1),
					}).parse(await response.json());
				},
				catch: () =>
					new AuthMailError({
						reason: "unavailable",
					}),
			});
		}).pipe(
			Effect.timeoutOrElse({
				duration: 4_000,
				orElse: () =>
					Effect.fail(
						new AuthMailError({
							reason: "unavailable",
						}),
					),
			}),
		);
	return {
		sendFx,
	} satisfies AuthMail;
});
