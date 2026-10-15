import { zValidator } from "@hono/zod-validator";
import { Effect } from "effect";
import { Hono } from "hono";
import type { Kysely } from "kysely";
import { z } from "zod";
import type { Database } from "~/database/type/Database";
import type { HostedAuth } from "../type/HostedAuth";
import { LoginRequestSchema } from "../schema/LoginRequestSchema";
import { resolveAuthReturnFx } from "../fx/resolveAuthReturnFx";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";
import { HostedAccountRouteDefinitions } from "~/account-navigation/config/HostedAccountRouteDefinitions";
import { requestHostedLoginFx } from "../fx/requestHostedLoginFx";

/** Public auth entry is narrow; all account authority stays in the managed session. */
export const createHostedAuthApiFx = Effect.fn("createHostedAuthApiFx")(
	({
		auth,
		database,
		myOrigin,
		apiOrigin,
		origins,
		runPromiseFn,
	}: {
		readonly auth: HostedAuth;
		readonly database: Kysely<Database>;
		readonly myOrigin: string | undefined;
		readonly apiOrigin: string | undefined;
		readonly origins: readonly string[];
		readonly runPromiseFn: <A, E>(operation: Effect.Effect<A, E, never>) => Promise<A>;
	}) =>
		Effect.sync(() => {
			const app = new Hono();
			app.use("*", async (context, next) => {
				if (!auth.configured || !myOrigin || !apiOrigin)
					return context.json(
						{
							error: "Authentication is currently unavailable.",
						},
						503,
					);
				await next();
			});
			app.get("/session", (context) =>
				runPromiseFn(
					auth.readSessionFx(context.req.raw).pipe(
						Effect.match({
							onSuccess: ({ user, cookies }) => {
								for (const cookie of cookies)
									context.header("Set-Cookie", cookie, {
										append: true,
									});
								return context.json(user);
							},
							onFailure: (error) =>
								context.json(
									{
										error:
											error.reason === "session"
												? "Sign in to continue."
												: "Authentication is currently unavailable.",
									},
									error.reason === "session" ? 401 : 503,
								),
						}),
					),
				),
			);
			app.post("/login", zValidator("json", LoginRequestSchema), async (context) => {
				if (context.req.header("origin") !== myOrigin)
					return context.json(
						{
							error: "Login origin is not allowed.",
						},
						403,
					);
				const response = await runPromiseFn(
					requestHostedLoginFx({
						auth,
						database,
						input: context.req.valid("json"),
						myOrigin,
						apiOrigin,
						origins,
						signal: context.req.raw.signal,
					}),
				);
				if (response === undefined)
					return context.json({
						sent: true,
					});
				for (const cookie of response.headers.getSetCookie())
					context.header("Set-Cookie", cookie, {
						append: true,
					});
				if (!response.ok)
					return context.json(
						{
							error: "The login email could not be sent.",
						},
						response.status === 429 ? 429 : 503,
					);
				return context.json({
					sent: true,
				});
			});
			app.get("/callback", (context) =>
				runPromiseFn(
					Effect.gen(function* () {
						const successUrl = yield* resolveAuthReturnFx({
							value: context.req.query("return"),
							origins,
							fallback: new URL(
								HostedAccountRouter.buildLocation({
									to: "/",
								}).href,
								myOrigin,
							).href,
						});
						const loginError = HostedAccountRouter.buildLocation({
							to: HostedAccountRouteDefinitions.login.path,
							search: {
								error: "link",
							},
						});
						return yield* auth.callbackFx({
							request: context.req.raw,
							path: "/api/auth/callback",
							successUrl,
							errorUrl: new URL(loginError.href, myOrigin).href,
						});
					}),
				),
			);
			app.post("/logout", zValidator("json", z.strictObject({})), async (context) => {
				if (!origins.includes(context.req.header("origin") ?? ""))
					return context.json(
						{
							error: "Logout origin is not allowed.",
						},
						403,
					);
				const response = await runPromiseFn(
					auth.proxyFx(
						"sign-out",
						new Request(new URL("/api/auth/logout", apiOrigin), {
							method: "POST",
							headers: {
								Cookie: context.req.header("cookie") ?? "",
								Origin: apiOrigin ?? "",
								"Content-Type": "application/json",
							},
							body: "{}",
							signal: context.req.raw.signal,
						}),
					),
				);
				for (const cookie of response.headers.getSetCookie())
					context.header("Set-Cookie", cookie, {
						append: true,
					});
				return context.json(
					response.ok
						? null
						: {
								error: "Sign out could not be completed.",
							},
					response.ok ? 200 : 503,
				);
			});
			return app;
		}),
);
