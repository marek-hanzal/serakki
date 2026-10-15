import { Effect } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import type { Database } from "~/database/type/Database";
import { createRegistrationApiFx } from "~/registration/http/createRegistrationApiFx";

const callback = vi.hoisted(() => ({
	fail: false,
	dispatches: new Array<Request>(),
}));
vi.mock("~/authentication/fx/createHostedAuthFx", async () => {
	const { Effect } = await import("effect");
	return {
		createHostedAuthFx: () =>
			Effect.succeed({
				configured: true,
				callbackFx: ({
					successUrl,
					errorUrl,
				}: {
					readonly successUrl: string;
					readonly errorUrl: string;
				}) => Effect.succeed(Response.redirect(callback.fail ? errorUrl : successUrl)),
				proxyFx: (_path: string, request: Request) =>
					Effect.sync(() => {
						callback.dispatches.push(request);
						return Response.json({
							sent: true,
						});
					}),
				readSessionFx: () => Effect.die("Unexpected registration completion"),
			}),
	};
});

it("uses canonical account route/search contracts for registration dispatch and callback destinations", async () => {
	const database = new Kysely<Database>({
		dialect: new PostgresDialect({
			pool: new Pool(),
		}),
	});
	await database.destroy();
	const app = await Effect.runPromise(
		createRegistrationApiFx({
			database,
			authBaseUrl: "https://auth.serakki.test",
			cookieSecret: "registration-test-secret-at-least-32-characters",
			myOrigin: "https://my.serakki.test",
			apiOrigin: "https://api.serakki.test",
			termsVersion: "2026-10-15",
			runPromiseFn: (operation) => Effect.runPromise(operation),
		}),
	);
	const sent = await app.request("/", {
		method: "POST",
		headers: {
			Origin: "https://my.serakki.test",
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			email: "player@example.test",
			terms: true,
			version: "2026-10-15",
		}),
	});
	expect(sent.status).toBe(200);
	expect(await callback.dispatches[0]?.json()).toMatchObject({
		callbackURL: "https://api.serakki.test/api/registration/callback",
		newUserCallbackURL: "https://api.serakki.test/api/registration/callback",
		errorCallbackURL: "https://my.serakki.test/register/?error=link",
	});
	expect((await app.request("/callback")).headers.get("location")).toBe(
		"https://my.serakki.test/register/?complete=1",
	);
	callback.fail = true;
	expect((await app.request("/callback")).headers.get("location")).toBe(
		"https://my.serakki.test/register/?error=link",
	);
});
