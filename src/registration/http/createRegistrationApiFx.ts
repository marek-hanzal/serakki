import { zValidator } from "@hono/zod-validator";
import {
	handleAuthProxyRequest,
	processAuthMiddleware,
	validateCookieConfig,
	serializeSetCookie,
} from "@neondatabase/auth/server";
import { Clock, Effect } from "effect";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { Kysely } from "kysely";
import { z } from "zod";
import type { Database } from "~/database/type/Database";
import { withDatabaseTransactionFx } from "~/database/fx/withDatabaseTransactionFx";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { assignRoleFx } from "~/role/fx/assignRoleFx";
import { RegistrationError } from "../error/RegistrationError";
import { RegistrationRequestSchema } from "../schema/RegistrationRequestSchema";
import { RegistrationUserSchema } from "../schema/RegistrationUserSchema";
import { createRegistrationAcceptanceFx } from "../fx/createRegistrationAcceptanceFx";

const acceptanceCookie = "__Secure-serakki.registration";

// Upstream owns additional fields; this projection admits only identity and session validity.
const AuthSessionSchema = z.object({
	user: RegistrationUserSchema.extend({
		emailVerified: z.literal(true),
	}).strip(),
	session: z.object({
		userId: IdSchema,
		expiresAt: z.iso.datetime(),
	}),
});

/** Managed Auth owns accounts/tokens; this boundary completes only the verified caller's user grant. */
export const createRegistrationApiFx = Effect.fn("createRegistrationApiFx")(function* ({
	database,
	authBaseUrl,
	cookieSecret,
	myOrigin,
	apiOrigin,
	termsVersion,
	runPromiseFn,
}: createRegistrationApiFx.Props) {
	const configured = Boolean(authBaseUrl && cookieSecret && myOrigin && apiOrigin);
	const acceptance = yield* createRegistrationAcceptanceFx({
		secret: cookieSecret ?? "",
		issuer: apiOrigin ?? "",
	});
	if (configured) {
		yield* Effect.try(() => {
			validateCookieConfig({
				secret: cookieSecret ?? "",
			});
			for (const value of [
				authBaseUrl,
				myOrigin,
				apiOrigin,
			])
				z.url().parse(value);
		});
	}
	const proxyFx = (path: string, request: Request) =>
		Effect.tryPromise({
			try: () =>
				handleAuthProxyRequest({
					request,
					path,
					baseUrl: authBaseUrl ?? "",
					cookieSecret: cookieSecret ?? "",
					sameSite: "lax",
				}),
			catch: () =>
				new RegistrationError({
					reason: "unavailable",
				}),
		});
	const readSessionFx = (request: Request) =>
		Effect.gen(function* () {
			// Registration grants must revalidate the live Auth session, never trust a cached cookie or body ID.
			const url = new URL("/api/registration/session", apiOrigin);
			url.searchParams.set("disableCookieCache", "true");
			const response = yield* proxyFx(
				"get-session",
				new Request(url, {
					headers: {
						Cookie: request.headers.get("cookie") ?? "",
						Origin: apiOrigin ?? "",
					},
				}),
			);
			if (!response.ok)
				return yield* Effect.fail(
					new RegistrationError({
						reason:
							response.status === 401 || response.status === 403
								? "session"
								: "unavailable",
					}),
				);
			const candidate = yield* Effect.tryPromise({
				try: () => response.json(),
				catch: () =>
					new RegistrationError({
						reason: "unavailable",
					}),
			});
			const parsed = AuthSessionSchema.safeParse(candidate);
			const now = yield* Clock.currentTimeMillis;
			if (
				!parsed.success ||
				parsed.data.session.userId !== parsed.data.user.id ||
				Date.parse(parsed.data.session.expiresAt) <= now
			) {
				return yield* Effect.fail(
					new RegistrationError({
						reason: "session",
					}),
				);
			}
			return {
				user: RegistrationUserSchema.parse({
					id: parsed.data.user.id,
					email: parsed.data.user.email,
				}),
				cookies: response.headers.getSetCookie(),
			};
		});
	const app = new Hono();
	app.use("*", async (context, next) => {
		context.header("Cache-Control", "no-store");
		context.header("Referrer-Policy", "no-referrer");
		if (!configured)
			return context.json(
				{
					error: "Registration is currently unavailable.",
				},
				503,
			);
		if (context.req.method === "POST" && context.req.header("origin") !== myOrigin) {
			return context.json(
				{
					error: "Registration origin is not allowed.",
				},
				403,
			);
		}
		await next();
	});
	app.onError((_error, context) =>
		context.json(
			{
				error: "Registration could not be completed. Please try again.",
			},
			503,
		),
	);
	app.post("/", zValidator("json", RegistrationRequestSchema), async (context) => {
		const { email, version } = context.req.valid("json");
		if (version !== termsVersion)
			return context.json(
				{
					error: "The terms changed. Reload this page before registering.",
				},
				409,
			);
		const receipt = await runPromiseFn(
			acceptance.issueFx({
				email,
				version,
			}),
		);
		const callbackURL = new URL("/api/registration/callback", apiOrigin).href;
		const errorCallbackURL = new URL("/register/?error=link", myOrigin).href;
		const response = await runPromiseFn(
			proxyFx(
				"sign-in/magic-link",
				new Request(new URL("/api/registration", apiOrigin), {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Origin: myOrigin ?? "",
					},
					body: JSON.stringify({
						email,
						callbackURL,
						newUserCallbackURL: callbackURL,
						errorCallbackURL,
					}),
				}),
			),
		);
		for (const cookie of response.headers.getSetCookie())
			context.header("Set-Cookie", cookie, {
				append: true,
			});
		if (!response.ok)
			return context.json(
				{
					error: "The email could not be sent. Please try again.",
				},
				response.status === 429 ? 429 : 503,
			);
		context.header(
			"Set-Cookie",
			serializeSetCookie({
				name: acceptanceCookie,
				value: receipt,
				httpOnly: true,
				secure: true,
				sameSite: "lax",
				path: "/api/registration",
				maxAge: 1800,
			}),
			{
				append: true,
			},
		);
		return context.json({
			sent: true,
		});
	});
	app.get("/callback", async (context) => {
		const url = new URL("/api/registration/callback", apiOrigin);
		url.search = new URL(context.req.url).search;
		const errorURL = new URL("/register/?error=link", myOrigin);
		const result = await processAuthMiddleware({
			request: new Request(url, {
				headers: {
					Cookie: context.req.header("cookie") ?? "",
					Origin: apiOrigin ?? "",
				},
			}),
			pathname: url.pathname,
			skipRoutes: [],
			loginUrl: errorURL.href,
			baseUrl: authBaseUrl ?? "",
			cookieSecret: cookieSecret ?? "",
			sameSite: "lax",
		});
		for (const cookie of result.cookies ?? [])
			context.header("Set-Cookie", cookie, {
				append: true,
			});
		if (result.action === "redirect_oauth")
			return context.redirect(result.redirectUrl.href, 302);
		// A failed verifier must not fall back to a different, previously signed-in account.
		if (
			url.searchParams.has("neon_auth_session_verifier") ||
			result.action === "redirect_login"
		) {
			return context.redirect(errorURL.href, 302);
		}
		return context.redirect(new URL("/register/?complete=1", myOrigin).href, 302);
	});
	app.post("/complete", zValidator("json", z.strictObject({})), async (context) =>
		runPromiseFn(
			Effect.gen(function* () {
				const { user, cookies } = yield* readSessionFx(context.req.raw);
				for (const cookie of cookies)
					context.header("Set-Cookie", cookie, {
						append: true,
					});
				const agreed = yield* acceptance.readFx(
					getCookie(context, acceptanceCookie),
					user.email,
				);
				yield* withDatabaseTransactionFx({
					database,
					runFx: (transaction) =>
						Effect.gen(function* () {
							yield* Effect.tryPromise(() =>
								transaction
									.insertInto("user_terms")
									.values({
										user: user.id,
										...agreed,
									})
									.onConflict((conflict) =>
										conflict
											.columns([
												"user",
												"version",
											])
											.doNothing(),
									)
									.execute(),
							);
							yield* assignRoleFx({
								database: transaction,
								grant: {
									user: user.id,
									role: "user",
								},
							});
						}),
				});
				return user;
			}).pipe(
				Effect.match({
					onSuccess: (user) => context.json(user),
					onFailure: (error) => {
						const invalid =
							error instanceof RegistrationError && error.reason !== "unavailable";
						return context.json(
							{
								error: invalid
									? "Your verification link or acceptance has expired. Request a new one."
									: "Account setup could not be completed. Please try again.",
							},
							invalid ? 401 : 503,
						);
					},
				}),
			),
		),
	);
	return app;
});

export namespace createRegistrationApiFx {
	export interface Props {
		readonly database: Kysely<Database>;
		readonly authBaseUrl: string | undefined;
		readonly cookieSecret: string | undefined;
		readonly myOrigin: string | undefined;
		readonly apiOrigin: string | undefined;
		readonly termsVersion: string;
		readonly runPromiseFn: <A, E>(operation: Effect.Effect<A, E, never>) => Promise<A>;
	}
}
