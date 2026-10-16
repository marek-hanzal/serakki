import { Effect } from "effect";
import { sql, type Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import { UserRateLimitError } from "~/user-rate-limit/error/UserRateLimitError";

const requestsPerMinute = 300;

/** One account shares one DB-clock window across documents, sessions and server instances. */
export const consumeUserRateLimitFx = ({
	database,
	user,
}: {
	readonly database: Kysely<Database>;
	readonly user: AuthenticatedUserSchema.Type;
}) =>
	Effect.tryPromise({
		try: async () => {
			// UPSERT owns the row lock and decision together; a rejected request never extends the window.
			const { rows } = await sql<{
				requests: number;
				retryAfter: number;
			}>`
				INSERT INTO rate_limit ("user", "expiresAt", requests)
				VALUES (${user.id}::uuid, statement_timestamp() + interval '1 minute', 1)
				ON CONFLICT ("user") DO UPDATE SET
					requests = CASE
						WHEN rate_limit."expiresAt" <= statement_timestamp() THEN 1
						ELSE least(rate_limit.requests + 1, ${requestsPerMinute + 1})
					END,
					"expiresAt" = CASE
						WHEN rate_limit."expiresAt" <= statement_timestamp() THEN EXCLUDED."expiresAt"
						ELSE rate_limit."expiresAt"
					END
				RETURNING requests,
					greatest(1, ceil(extract(epoch FROM ("expiresAt" - statement_timestamp()))))::integer AS "retryAfter"
			`.execute(database);
			const result = rows[0];
			if (result === undefined) throw new Error("User rate limit admission returned no row.");
			if (result.requests === 1) {
				// Cleanup runs after the UPSERT commits: deleting another user's row while holding
				// our own would let concurrent returning accounts deadlock each other.
				await sql`
					DELETE FROM rate_limit WHERE "user" IN (
						SELECT "user" FROM rate_limit
						WHERE "expiresAt" < statement_timestamp() - interval '1 day'
						ORDER BY "expiresAt"
						LIMIT 100 FOR UPDATE SKIP LOCKED
					)
				`.execute(database);
			}
			return result;
		},
		catch: () =>
			new UserRateLimitError({
				reason: "unavailable",
				retryAfter: 5,
			}),
	}).pipe(
		Effect.flatMap((result) =>
			result.requests <= requestsPerMinute
				? Effect.void
				: Effect.fail(
						new UserRateLimitError({
							reason: "limit",
							retryAfter: result.retryAfter,
						}),
					),
		),
	);
