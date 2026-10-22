import { kyselyAdapter } from "@better-auth/kysely-adapter";
import { betterAuth } from "better-auth/minimal";
import { Clock, Effect } from "effect";
import { sql, type Kysely } from "kysely";
import { z } from "zod";
import type { Database } from "~/database/type/Database";
import type { AuthMail } from "~/authentication-mail/service/AuthMail";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { HostedAuthError } from "../error/HostedAuthError";
import { createAuthOptionsFn } from "../fn/createAuthOptionsFn";
import { AuthenticatedUserSchema } from "../schema/AuthenticatedUserSchema";
import type { HostedAuth } from "../type/HostedAuth";
import type { createRegistrationCapacityFx } from "~/registration/fx/createRegistrationCapacityFx";

// Auth owns additional fields; only a verified identity with an unexpired session crosses admission.
const SessionSchema = z.object({
	user: AuthenticatedUserSchema.extend({
		emailVerified: z.literal(true),
	}).strip(),
	session: z.object({
		userId: IdSchema,
		expiresAt: z.iso.datetime(),
	}),
});

export const createHostedAuthFx = Effect.fn("createHostedAuthFx")(function* ({
	database,
	origin,
	secret,
	origins,
	sendFn,
	registration,
}: {
	readonly database: Kysely<Database> | undefined;
	readonly origin: string | undefined;
	readonly secret: string | undefined;
	readonly origins?: readonly string[];
	readonly sendFn?: (message: AuthMail.Message) => Promise<void>;
	readonly registration: createRegistrationCapacityFx.Output;
}) {
	const configured =
		database !== undefined && z.url().safeParse(origin).success && (secret?.length ?? 0) >= 32;
	const admitMailFx = (email: string) =>
		Effect.gen(function* () {
			if (database === undefined)
				return yield* Effect.fail(
					new HostedAuthError({
						reason: "unavailable",
					}),
				);
			const key = yield* Effect.tryPromise({
				try: async () =>
					Buffer.from(
						await crypto.subtle.digest(
							"SHA-256",
							new TextEncoder().encode(email.toLowerCase()),
						),
					).toString("hex"),
				catch: () =>
					new HostedAuthError({
						reason: "unavailable",
					}),
			});
			const { rows } = yield* Effect.tryPromise({
				try: () =>
					sql<{
						count: number;
					}>`
				INSERT INTO auth.rate (id, key, count, "lastRequest")
				VALUES (gen_random_uuid(), ${`auth/mail/${key}`}, 1, floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint)
				ON CONFLICT (key) DO UPDATE SET
					count = CASE WHEN auth.rate."lastRequest" <= floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint - 900000 THEN 1 ELSE auth.rate.count + 1 END,
					"lastRequest" = CASE WHEN auth.rate."lastRequest" <= floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint - 900000 THEN EXCLUDED."lastRequest" ELSE auth.rate."lastRequest" END
				WHERE auth.rate."lastRequest" <= floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint - 900000 OR auth.rate.count < 5
				RETURNING count
			`.execute(database),
				catch: () =>
					new HostedAuthError({
						reason: "unavailable",
					}),
			});
			if (rows[0]?.count === 1)
				yield* Effect.tryPromise({
					// Cleanup holds no current budget lock and allocates no rows for invalid verification tokens.
					try: () =>
						sql`
				DELETE FROM auth.rate WHERE id IN (
					SELECT id FROM auth.rate WHERE "lastRequest" < floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint - 86400000
					ORDER BY "lastRequest" LIMIT 100 FOR UPDATE SKIP LOCKED
				)
			`.execute(database),
					catch: () =>
						new HostedAuthError({
							reason: "unavailable",
						}),
				});
			return rows.length > 0;
		});
	// Better Auth initializes its adapter on construction. Keep that work behind the first Auth request.
	const nativeFx = yield* Effect.cached(
		Effect.gen(function* () {
			if (!configured || database === undefined)
				return yield* Effect.fail(
					new HostedAuthError({
						reason: "unavailable",
					}),
				);
			return yield* Effect.try({
				try: () => {
					const options = createAuthOptionsFn({
						database,
						origin,
						secret,
						origins,
					});
					return betterAuth({
						...options,
						database: kyselyAdapter(
							options.database.db.withSchema(options.database.schemaName),
							{
								type: options.database.type,
								transaction: options.database.transaction,
							},
						),
					});
				},
				catch: () =>
					new HostedAuthError({
						reason: "unavailable",
					}),
			});
		}),
	);
	const withOtpTransactionFx = <A>(
		email: string,
		request: Request,
		operationFn: (
			auth: Pick<Effect.Success<typeof nativeFx>, "api" | "handler">,
			signal: AbortSignal,
		) => Promise<A>,
	) =>
		Effect.gen(function* () {
			const native = yield* nativeFx;
			return yield* Effect.tryPromise({
				try: async (effectSignal) => {
					// Native schema introspection acquires a connection and cannot run inside a transaction.
					await (await native.$context).checkSchema?.();
					if (!configured || database === undefined)
						throw new Error("Auth is unavailable.");
					const signal = AbortSignal.any([
						effectSignal,
						request.signal,
					]);
					signal.throwIfAborted();
					return database.transaction().execute(async (transaction) => {
						// Native wrong-code verification consumes then restores its record. Mint and verification
						// must share this database lock through settlement, including across API instances.
						await sql`SELECT pg_advisory_xact_lock(hashtextextended(${`serakki/auth/otp/${email.toLowerCase()}`}, 0))`.execute(
							transaction,
						);
						signal.throwIfAborted();
						const options = createAuthOptionsFn({
							database: transaction,
							origin,
							secret,
							origins,
						});
						const auth = betterAuth({
							...options,
							advanced: {
								...options.advanced,
								database: {
									...options.advanced.database,
									validateSchema: false,
								},
							},
							database: kyselyAdapter(
								transaction.withSchema(options.database.schemaName),
								{
									type: options.database.type,
									transaction: false,
								},
							),
							databaseHooks: {
								verification: {
									create: {
										async before(data) {
											// Use the native stored identifier; replacement must not depend on timestamp order.
											await sql`DELETE FROM auth.verification WHERE identifier = ${data.identifier}`.execute(
												transaction,
											);
											return {
												data,
											};
										},
									},
								},
							},
						});
						return operationFn(auth, signal);
					});
				},
				catch: () =>
					new HostedAuthError({
						reason: "unavailable",
					}),
			});
		});
	const requestFx: HostedAuth["requestFx"] = (path, request) =>
		Effect.gen(function* () {
			const auth = yield* nativeFx;
			if (path === "email-otp/send-verification-otp") {
				const { email } = yield* Effect.tryPromise({
					try: async () =>
						z
							.strictObject({
								email: z.email(),
								type: z.literal("sign-in"),
							})
							.parse(await request.json()),
					catch: () =>
						new HostedAuthError({
							reason: "unavailable",
						}),
				});
				if (!(yield* admitMailFx(email)))
					return Response.json(
						{
							error: "Too many email requests.",
						},
						{
							status: 429,
						},
					);
				if (sendFn === undefined)
					return yield* Effect.fail(
						new HostedAuthError({
							reason: "unavailable",
						}),
					);
				const otp = yield* withOtpTransactionFx(email, request, (native) =>
					native.api.createVerificationOTP({
						body: {
							email,
							type: "sign-in",
						},
					}),
				);
				return yield* Effect.tryPromise({
					try: async (signal) => {
						// Delivery starts only after the new code has committed and released its lock.
						await sendFn({
							email,
							otp,
							signal: AbortSignal.any([
								signal,
								request.signal,
							]),
						});
						return Response.json({
							sent: true,
						});
					},
					catch: () =>
						new HostedAuthError({
							reason: "unavailable",
						}),
				});
			}
			if (path === "sign-in/email-otp" && request.method === "POST") {
				const { email } = yield* Effect.tryPromise({
					try: async () =>
						z
							.object({
								email: z.email(),
							})
							.parse(await request.clone().json()),
					catch: () =>
						new HostedAuthError({
							reason: "unavailable",
						}),
				});
				yield* registration.admitFx(email);
				return yield* withOtpTransactionFx(email, request, async (native, signal) => {
					const url = new URL(`/api/auth/${path}`, origin);
					url.search = new URL(request.url).search;
					const response = await native.handler(
						new Request(
							url,
							new Request(request, {
								signal,
							}),
						),
					);
					if (response.status >= 500)
						throw new Error("Auth verification is unavailable.");
					// Invalid/exhausted codes are normal Responses: commit their attempt budget too.
					return response;
				});
			}
			if (path === "sign-out") {
				if (request.method !== "POST")
					return new Response("Method not allowed.", {
						status: 405,
						headers: {
							Allow: "POST",
							"Cache-Control": "no-store",
						},
					});
				if (
					![
						origin,
						...(origins ?? []),
					].includes(request.headers.get("origin") ?? "")
				)
					return new Response("Forbidden.", {
						status: 403,
						headers: {
							"Cache-Control": "no-store",
						},
					});
				yield* Effect.tryPromise({
					try: async () => {
						const current = await auth.api.getSession({
							headers: request.headers,
							query: {
								disableCookieCache: true,
								disableRefresh: true,
							},
						});
						// Native signOut swallows deletion failure. Revoke durably before it clears any cookie.
						if (current !== null && database !== undefined)
							await sql`
								DELETE FROM auth.session WHERE id = ${current.session.id}::uuid
									AND "userId" = ${current.user.id}::uuid AND token = ${current.session.token}
							`.execute(database);
					},
					catch: () =>
						new HostedAuthError({
							reason: "unavailable",
						}),
				});
			}
			return yield* Effect.tryPromise({
				try: (signal) => {
					const url = new URL(`/api/auth/${path}`, origin);
					url.search = new URL(request.url).search;
					return auth.handler(
						new Request(
							url,
							new Request(request, {
								signal: AbortSignal.any([
									signal,
									request.signal,
								]),
							}),
						),
					);
				},
				catch: () =>
					new HostedAuthError({
						reason: "unavailable",
					}),
			});
		});
	const readSessionFx: HostedAuth["readSessionFx"] = (request) =>
		Effect.gen(function* () {
			if (!configured)
				return yield* Effect.fail(
					new HostedAuthError({
						reason: "unavailable",
					}),
				);
			const url = new URL("/api/auth/get-session", origin);
			const response = yield* requestFx(
				"get-session",
				new Request(url, {
					headers: {
						Cookie: request.headers.get("cookie") ?? "",
						Origin: origin ?? "",
					},
					signal: request.signal,
				}),
			);
			if (!response.ok)
				return yield* Effect.fail(
					new HostedAuthError({
						reason:
							response.status === 401 || response.status === 403
								? "session"
								: "unavailable",
					}),
				);
			const candidate = yield* Effect.tryPromise({
				try: () => response.json(),
				catch: () =>
					new HostedAuthError({
						reason: "unavailable",
					}),
			});
			const parsed = SessionSchema.safeParse(candidate);
			const now = yield* Clock.currentTimeMillis;
			if (
				!parsed.success ||
				parsed.data.session.userId !== parsed.data.user.id ||
				Date.parse(parsed.data.session.expiresAt) <= now
			)
				return yield* Effect.fail(
					new HostedAuthError({
						reason: "session",
					}),
				);
			return {
				user: AuthenticatedUserSchema.parse({
					id: parsed.data.user.id,
					email: parsed.data.user.email,
				}),
				cookies: response.headers.getSetCookie(),
			};
		});

	return {
		configured,
		requestFx,
		readSessionFx,
	} satisfies HostedAuth;
});
