import { Effect } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import type { Database } from "~/database/type/Database";
import { requestHostedLoginFx } from "~/authentication/fx/requestHostedLoginFx";
import { getRouter } from "~/router";
import type { HostedAuth } from "~/authentication/type/HostedAuth";

it("rejects an unavailable account lookup with a typed Auth failure before dispatching any magic link", async () => {
	const database = new Kysely<Database>({
		dialect: new PostgresDialect({
			pool: new Pool(),
		}),
	});
	await database.destroy();
	const proxyFx = vi.fn<HostedAuth["proxyFx"]>(() =>
		Effect.succeed(
			Response.json({
				status: true,
			}),
		),
	);
	const result = await Effect.runPromise(
		requestHostedLoginFx({
			router: getRouter(),
			database,
			auth: {
				configured: true,
				proxyFx,
				readSessionFx: () => Effect.die("Unexpected session read"),
				callbackFx: () => Effect.die("Unexpected callback exchange"),
			},
			input: {
				email: "player@example.test",
			},
			myOrigin: "https://my.example.test",
			apiOrigin: "https://api.example.test",
			origins: [
				"https://my.example.test",
			],
			signal: new AbortController().signal,
		}).pipe(Effect.result),
	);
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "HostedAuthError",
			reason: "unavailable",
		},
	});
	expect(proxyFx).not.toHaveBeenCalled();
});
