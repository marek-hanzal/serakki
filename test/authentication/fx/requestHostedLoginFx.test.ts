import { Cause, Effect, Exit } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import type { Database } from "~/database/type/Database";
import { requestHostedLoginFx } from "~/authentication/fx/requestHostedLoginFx";
import { getRouter } from "~/router";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";

it("rejects an unavailable account lookup with a typed Auth failure before dispatching any magic link", async () => {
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
			router: getRouter(),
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
	expect(requestFx).not.toHaveBeenCalled();
});

it("propagates delivery rejection and typed failure while preserving successful cookies, defects and interruption", async () => {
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
	const success = Response.json(
		{
			status: true,
		},
		{
			headers: {
				"Set-Cookie": "delivery=accepted; Path=/; HttpOnly; Secure",
			},
		},
	);
	const defect = new Error("Unexpected provider defect");
	for (const [proxy, expected] of [
		[
			Effect.succeed(success),
			"success",
		],
		[
			Effect.succeed(
				new Response(null, {
					status: 429,
				}),
			),
			"unavailable",
		],
		[
			Effect.succeed(
				new Response(null, {
					status: 503,
				}),
			),
			"unavailable",
		],
		[
			Effect.fail(
				new HostedAuthError({
					reason: "unavailable",
				}),
			),
			"unavailable",
		],
		[
			Effect.die(defect),
			"defect",
		],
		[
			Effect.interrupt,
			"interrupted",
		],
	] as const) {
		const exit = await Effect.runPromise(
			requestHostedLoginFx({
				router: getRouter(),
				database,
				auth: {
					configured: true,
					requestFx: () => proxy,
					readSessionFx: () => Effect.die("Unexpected session read"),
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
			}).pipe(Effect.exit),
		);
		if (expected === "defect") {
			expect(Exit.isFailure(exit) && Cause.hasDies(exit.cause)).toBe(true);
		} else if (expected === "interrupted") {
			expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		} else if (expected === "unavailable") {
			expect(exit).toMatchObject({
				_tag: "Failure",
				cause: expect.anything(),
			});
			expect(Exit.isFailure(exit) && Cause.hasFails(exit.cause)).toBe(true);
			if (Exit.isFailure(exit))
				expect(Cause.findErrorOption(exit.cause)).toMatchObject({
					value: {
						_tag: "HostedAuthError",
						reason: "unavailable",
					},
				});
		} else {
			expect(Exit.isSuccess(exit)).toBe(true);
			if (Exit.isSuccess(exit)) expect(exit.value).toBe(success);
		}
	}
});
