import { zValidator } from "@hono/zod-validator";
import { serializeSetCookie } from "@neondatabase/auth/server";
import { Effect } from "effect";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { Kysely } from "kysely";
import { z } from "zod";
import type { Database } from "~/database/type/Database";
import { withDatabaseTransactionFx } from "~/database/fx/withDatabaseTransactionFx";
import { assignRoleFx } from "~/role/fx/assignRoleFx";
import { RegistrationError } from "../error/RegistrationError";
import { RegistrationRequestSchema } from "../schema/RegistrationRequestSchema";
import { createHostedAuthFx } from "~/authentication/fx/createHostedAuthFx";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { createRegistrationAcceptanceFx } from "../fx/createRegistrationAcceptanceFx";

const acceptanceCookie = "__Secure-serakki.registration";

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
	const auth = yield* createHostedAuthFx({
		authBaseUrl,
		cookieSecret,
		apiOrigin,
	});
	const configured = auth.configured && Boolean(myOrigin);
	const acceptance = yield* createRegistrationAcceptanceFx({
		secret: cookieSecret ?? "",
		issuer: apiOrigin ?? "",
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
			auth.proxyFx(
				"sign-in/magic-link",
				new Request(new URL("/api/registration", apiOrigin), {
					signal: context.req.raw.signal,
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
	app.get("/callback", (context) =>
		runPromiseFn(
			auth.callbackFx({
				request: context.req.raw,
				path: "/api/registration/callback",
				successUrl: new URL("/register/?complete=1", myOrigin).href,
				errorUrl: new URL("/register/?error=link", myOrigin).href,
			}),
		),
	);
	app.post("/complete", zValidator("json", z.strictObject({})), async (context) =>
		runPromiseFn(
			Effect.gen(function* () {
				const { user, cookies } = yield* auth.readSessionFx(context.req.raw);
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
							(error instanceof RegistrationError ||
								error instanceof HostedAuthError) &&
							error.reason !== "unavailable";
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
