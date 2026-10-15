import { Effect } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import type { Database } from "~/database/type/Database";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import { createHostedAuthApiFx } from "~/authentication/http/createHostedAuthApiFx";

it("returns magic-link callbacks to the exact admitted product URL and sends entry loops to the canonical account root", async () => {
	const database = new Kysely<Database>({
		dialect: new PostgresDialect({
			pool: new Pool(),
		}),
	});
	await database.destroy();
	const callbackFx = vi.fn<HostedAuth["callbackFx"]>((props) =>
		Effect.succeed(Response.redirect(props.successUrl)),
	);
	const app = Effect.runSync(
		createHostedAuthApiFx({
			auth: {
				configured: true,
				callbackFx,
				proxyFx: () => Effect.die("Unexpected login dispatch"),
				readSessionFx: () => Effect.die("Unexpected session read"),
			},
			database,
			myOrigin: "https://my.serakki.test",
			apiOrigin: "https://api.serakki.test",
			origins: [
				"https://my.serakki.test",
				"https://studio.serakki.test",
				"https://game.serakki.test",
			],
			runPromiseFn: (operation) => Effect.runPromise(operation),
		}),
	);
	const destination =
		"https://studio.serakki.test/editor/~%22a%5Cu002eb%20%2F%20%3F%23%22/editor/items/list/?raw=a+b%20c#notes%2Fone";
	const accepted = await app.request(`/callback?return=${encodeURIComponent(destination)}`);
	expect(accepted.headers.get("location")).toBe(destination);
	expect(
		(
			await app.request(
				`/callback?return=${encodeURIComponent("https://game.serakki.test/login/?newGame=true")}`,
			)
		).headers.get("location"),
	).toBe("https://game.serakki.test/login/?newGame=true");
	for (const value of [
		"https://my.serakki.test/%6cogin/",
		"https://foreign.test/",
		"https://user:secret@studio.serakki.test/editor/a/",
	]) {
		const denied = await app.request(`/callback?return=${encodeURIComponent(value)}`);
		expect(denied.headers.get("location")).toBe("https://my.serakki.test/");
	}
	expect(
		callbackFx.mock.calls.every(
			([props]) =>
				props.path === "/api/auth/callback" &&
				props.errorUrl === "https://my.serakki.test/login/?error=link",
		),
	).toBe(true);
});
