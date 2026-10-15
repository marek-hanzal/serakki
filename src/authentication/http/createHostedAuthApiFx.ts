import { zValidator } from "@hono/zod-validator";
import { Effect } from "effect";
import { Hono } from "hono";
import { sql, type Kysely } from "kysely";
import { z } from "zod";
import type { Database } from "~/database/type/Database";
import type { HostedAuth } from "../type/HostedAuth";
import { LoginRequestSchema } from "../schema/LoginRequestSchema";
import { resolveAuthReturnFn } from "../fn/resolveAuthReturnFn";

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
				const input = context.req.valid("json");
				// Login never silently registers another account; unknown addresses receive the same acknowledgement.
				const result = await sql<{
					found: boolean;
				}>`SELECT EXISTS (SELECT 1 FROM neon_auth."user" WHERE lower(email) = ${input.email.toLowerCase()}) AS found`.execute(
					database,
				);
				if (!result.rows[0]?.found)
					return context.json({
						sent: true,
					});
				const destination = resolveAuthReturnFn(
					input.return,
					origins,
					new URL("/", myOrigin).href,
				);
				const callback = new URL("/api/auth/callback", apiOrigin);
				callback.searchParams.set("return", destination);
				const response = await runPromiseFn(
					auth.proxyFx(
						"sign-in/magic-link",
						new Request(new URL("/api/auth/login", apiOrigin), {
							method: "POST",
							headers: {
								"Content-Type": "application/json",
								Origin: myOrigin ?? "",
							},
							body: JSON.stringify({
								email: input.email,
								callbackURL: callback.href,
								errorCallbackURL: new URL("/login/?error=link", myOrigin).href,
							}),
							signal: context.req.raw.signal,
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
					auth.callbackFx({
						request: context.req.raw,
						path: "/api/auth/callback",
						successUrl: resolveAuthReturnFn(
							context.req.query("return"),
							origins,
							new URL("/", myOrigin).href,
						),
						errorUrl: new URL("/login/?error=link", myOrigin).href,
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
