import { Effect } from "effect";
import { sql, type Kysely } from "kysely";
import { z } from "zod";
import type { Database } from "~/database/type/Database";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import type { RegistrationAvailabilitySchema } from "../schema/RegistrationAvailabilitySchema";

/** A soft verified-account cap; only the public estimate is cached, never admission. */
export const createRegistrationCapacityFx = Effect.fn("createRegistrationCapacityFx")(function* ({
	database,
	limit,
}: {
	readonly database: Kysely<Database>;
	readonly limit: string | undefined;
}) {
	const configured = z
		.string()
		.regex(/^\d+$/)
		.transform(Number)
		.pipe(z.number().int().nonnegative().safe())
		.safeParse(limit);
	const unavailable = new HostedAuthError({
		reason: "unavailable",
	});
	const readCountFx = Effect.tryPromise({
		try: () =>
			sql<{
				count: number;
			}>`SELECT count(*)::integer AS count FROM auth."user" WHERE "emailVerified" = true`.execute(
				database,
			),
		catch: () => unavailable,
	}).pipe(
		Effect.flatMap(({ rows }) =>
			rows[0] === undefined ? Effect.fail(unavailable) : Effect.succeed(rows[0].count),
		),
		Effect.timeoutOrElse({
			duration: "5 seconds",
			orElse: () => Effect.fail(unavailable),
		}),
	);
	const readFx = yield* Effect.cachedWithTTL(
		Effect.gen(function* (): Effect.fn.Return<
			RegistrationAvailabilitySchema.Type,
			HostedAuthError
		> {
			if (!configured.success) return yield* Effect.fail(unavailable);
			const remaining = Math.max(configured.data - (yield* readCountFx), 0);
			if (remaining === 0)
				return {
					status: "closed",
				};
			if (remaining < 10)
				return {
					status: "few",
				};
			return {
				status: "open",
				places: Math.round(remaining / 10) * 10,
			};
		}).pipe(
			Effect.catchTag("HostedAuthError", () =>
				Effect.succeed({
					status: "unavailable",
				} as const),
			),
		),
		"30 minutes",
	);
	const admitFx = Effect.fn("RegistrationCapacity.admitFx")(function* (email: string) {
		// Login and registration share OTP verification. An already verified account always passes.
		const { rows } = yield* Effect.tryPromise({
			try: () =>
				sql<{
					verified: boolean;
				}>`SELECT EXISTS (SELECT 1 FROM auth."user" WHERE lower(email) = ${email.toLowerCase()} AND "emailVerified" = true) AS verified`.execute(
					database,
				),
			catch: () => unavailable,
		}).pipe(
			Effect.timeoutOrElse({
				duration: "5 seconds",
				orElse: () => Effect.fail(unavailable),
			}),
		);
		if (rows[0]?.verified === true) return;
		if (rows[0] === undefined || !configured.success) return yield* Effect.fail(unavailable);
		if ((yield* readCountFx) >= configured.data)
			return yield* Effect.fail(
				new HostedAuthError({
					reason: "overcrowded",
				}),
			);
	});
	return {
		admitFx,
		readFx,
	} satisfies createRegistrationCapacityFx.Output;
});

export namespace createRegistrationCapacityFx {
	export interface Output {
		readonly admitFx: (email: string) => Effect.Effect<void, HostedAuthError>;
		readonly readFx: Effect.Effect<RegistrationAvailabilitySchema.Type>;
	}
}
