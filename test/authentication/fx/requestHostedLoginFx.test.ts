import { Effect } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import type { Database } from "~/database/type/Database";
import { requestHostedLoginFx } from "~/authentication/fx/requestHostedLoginFx";
import type { HostedAuth } from "~/authentication/type/HostedAuth";

it("rejects an unavailable account lookup with a typed Auth failure before dispatching any email code", async () => {
	const database = new Kysely<Database>({
		dialect: new PostgresDialect({
			pool: new Pool(),
		}),
	});
	await database.destroy();
	const requestFx = vi.fn<HostedAuth["requestFx"]>(() =>
		Effect.succeed(
			Response.json({
				status: true,
			}),
		),
	);
	const result = await Effect.runPromise(
		requestHostedLoginFx({
			database,
			auth: {
				configured: true,
				requestFx,
				readSessionFx: () => Effect.die("Unexpected session read"),
			},
			input: {
				email: "player@example.test",
			},
			myOrigin: "https://my.example.test",
			apiOrigin: "https://api.example.test",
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
	expect(requestFx).not.toHaveBeenCalled();
});

it("rejects a failed delivery with a typed Auth failure", async () => {
	const database = new Kysely<Database>({
		dialect: new PostgresDialect({
			pool: new Pool(),
		}),
	});
	await database.destroy();
	vi.spyOn(database.getExecutor(), "executeQuery").mockResolvedValue({
		rows: [
			{
				found: true,
			},
		],
	});
	const result = await Effect.runPromise(
		requestHostedLoginFx({
			database,
			auth: {
				configured: true,
				requestFx: () =>
					Effect.succeed(
						new Response(null, {
							status: 503,
						}),
					),
				readSessionFx: () => Effect.die("Unexpected session read"),
			},
			input: {
				email: "player@example.test",
			},
			myOrigin: "https://my.example.test",
			apiOrigin: "https://api.example.test",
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
});
