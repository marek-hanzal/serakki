import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

export const createFixtureFx = Effect.gen(function* () {
	const postgres = yield* createTestPostgresFx();
	const users = [
		randomUUID(),
		randomUUID(),
	];
	yield* Effect.tryPromise(async () => {
		await postgres.pool.query(
			`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest($1::uuid[]) AS id`,
			[
				users,
			],
		);
		await postgres.database
			.insertInto("stripe")
			.values(
				users.map((user, index) => ({
					user,
					customer: index === 0 ? "cus_owner" : "cus_other",
				})),
			)
			.execute();
	});
	return postgres;
});
