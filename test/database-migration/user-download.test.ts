import { randomUUID } from "node:crypto";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { sql } from "kysely";
import { describe, expect } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

describe.skipIf(!process.env.SERAKKI_TEST_DATABASE_URL)("download audit", () => {
	it.effect(
		"keeps identical appends without an id while retaining DB time and Auth cleanup",
		() =>
			Effect.scoped(
				Effect.gen(function* () {
					const { database, pool } = yield* createTestPostgresFx();
					const user = randomUUID();
					const other = randomUUID();
					yield* Effect.tryPromise(() =>
						pool.query(
							`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest($1::uuid[]) AS id`,
							[
								[
									user,
									other,
								],
							],
						),
					);
					const request = {
						user,
						url: "https://public.example.test/download/serakki-mini-windows-x64.exe",
						source: "/my/downloads",
						at: new Date("2026-01-01T00:00:00.000Z"),
					};
					const kept = {
						...request,
						user: other,
					};
					yield* Effect.tryPromise(() =>
						database
							.insertInto("user_download")
							.values([
								request,
								request,
								kept,
							])
							.execute(),
					);
					expect(
						yield* Effect.tryPromise(() =>
							database
								.selectFrom("user_download")
								.selectAll()
								.where("user", "=", user)
								.execute(),
						),
					).toEqual([
						request,
						request,
					]);
					yield* Effect.tryPromise(() =>
						database.transaction().execute(async (transaction) => {
							const started = await sql<{
								at: Date;
							}>`SELECT now() AS at`.execute(transaction);
							await sql`SELECT pg_sleep(0.02)`.execute(transaction);
							const row = await transaction
								.insertInto("user_download")
								.values({
									user,
									url: request.url,
									source: request.source,
								})
								.returningAll()
								.executeTakeFirstOrThrow();
							expect(row.at.getTime()).toBeGreaterThan(
								started.rows[0]?.at.getTime() ?? Number.POSITIVE_INFINITY,
							);
						}),
					);
					yield* Effect.tryPromise(() =>
						expect(
							database
								.insertInto("user_download")
								.values({
									...request,
									user: randomUUID(),
								})
								.execute(),
						).rejects.toMatchObject({
							code: "23503",
						}),
					);
					yield* Effect.tryPromise(() =>
						pool.query('DELETE FROM auth."user" WHERE id = $1', [
							user,
						]),
					);
					expect(
						yield* Effect.tryPromise(() =>
							database.selectFrom("user_download").selectAll().execute(),
						),
					).toEqual([
						kept,
					]);
				}),
			),
	);
});
