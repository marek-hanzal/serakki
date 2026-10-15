import { requestHostedRegistrationFx } from "../fx/requestHostedRegistrationFx";
import { completeHostedRegistrationFx } from "../fx/completeHostedRegistrationFx";
import { zValidator } from "@hono/zod-validator";
import { serializeSetCookie } from "@neondatabase/auth/server";
import { Effect } from "effect";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { Kysely } from "kysely";
import { z } from "zod";
import type { Database } from "~/database/type/Database";
import { RegistrationError } from "../error/RegistrationError";
import { RegistrationRequestSchema } from "../schema/RegistrationRequestSchema";
import { createHostedAuthFx } from "~/authentication/fx/createHostedAuthFx";
import { createRegistrationAcceptanceFx } from "../fx/createRegistrationAcceptanceFx";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";
import { HostedAccountRouteDefinitions } from "~/account-navigation/config/HostedAccountRouteDefinitions";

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
		const result = await runPromiseFn(
			requestHostedRegistrationFx({
				auth,
				acceptance,
				input: context.req.valid("json"),
				termsVersion,
				myOrigin,
				apiOrigin,
				signal: context.req.raw.signal,
			}).pipe(Effect.result),
		);
		if (result._tag === "Failure") {
			if (result.failure instanceof RegistrationError && result.failure.reason === "terms")
				return context.json(
					{
						error: "The terms changed. Reload this page before registering.",
					},
					409,
				);
			throw result.failure;
		}
		const { receipt, response } = result.success;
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
	app.get("/callback", (context) => {
		const registrationComplete = HostedAccountRouter.buildLocation({
			to: HostedAccountRouteDefinitions.register.path,
			search: {
				complete: 1,
			},
		});
		const registrationError = HostedAccountRouter.buildLocation({
			to: HostedAccountRouteDefinitions.register.path,
			search: {
				error: "link",
			},
		});
		return runPromiseFn(
			auth.callbackFx({
				request: context.req.raw,
				path: "/api/registration/callback",
				successUrl: new URL(registrationComplete.href, myOrigin).href,
				errorUrl: new URL(registrationError.href, myOrigin).href,
			}),
		);
	});
	app.post("/complete", zValidator("json", z.strictObject({})), async (context) =>
		runPromiseFn(
			completeHostedRegistrationFx({
				database,
				auth,
				acceptance,
				request: context.req.raw,
				receipt: getCookie(context, acceptanceCookie),
			}).pipe(
				Effect.match({
					onSuccess: ({ user, cookies }) => {
						for (const cookie of cookies)
							context.header("Set-Cookie", cookie, {
								append: true,
							});
						return context.json(user);
					},
					onFailure: (error) => {
						for (const cookie of error.cookies)
							context.header("Set-Cookie", cookie, {
								append: true,
							});
						const invalid = error.reason !== "unavailable";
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
