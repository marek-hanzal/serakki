import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { vi } from "vitest";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";
import {
	createCloudFixtureFn,
	appOrigin,
} from "~test/authentication/http/CloudServerFns.test/fixture";

export const createFixtureFx = Effect.gen(function* () {
	const { database, pool, connectionString } = yield* createTestPostgresFx();
	const user = yield* Effect.sync(randomUUID);
	const other = yield* Effect.sync(randomUUID);
	yield* Effect.tryPromise(() =>
		pool.query(
			`INSERT INTO auth."user" (id, name, email, "emailVerified", "createdAt", "updatedAt") SELECT id, id::text, id::text || '@example.test', true, now(), now() FROM unnest(ARRAY[$1, $2]::uuid[]) AS id`,
			[
				user,
				other,
			],
		),
	);
	yield* Effect.tryPromise(() =>
		pool.query('UPDATE auth."user" SET email = $1 WHERE id = $2', [
			"player@example.test",
			user,
		]),
	);
	vi.stubEnv("STRIPE_API_KEY", "fixture-stripe-key");
	vi.stubEnv("APP_ENV", "fixture");
	vi.stubEnv("SERAKKI_AUTH_MAIL_KEY", "fixture-mail-key");
	vi.stubEnv("SERAKKI_AUTH_MAIL_SENDER", "auth@dev.serakki.test");
	vi.stubEnv("SERAKKI_AUTH_MAIL_NAME", "Serakki Dev");
	const fixture = yield* Effect.acquireRelease(
		Effect.promise(() =>
			createCloudFixtureFn({
				connectionString,
				user,
			}),
		),
		(fixture) => Effect.promise(() => fixture.runtime.dispose()),
	);
	const stripeFn = vi.fn<typeof fetch>(async () =>
		Response.json({
			id: `cus_${user}`,
			object: "customer",
		}),
	);
	const mailFn = vi.fn<typeof fetch>(async () =>
		Response.json({
			id: "resend-welcome",
		}),
	);
	vi.stubGlobal("fetch", (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
		const url = new URL(input instanceof Request ? input.url : String(input));
		if (url.hostname === "api.stripe.com") return stripeFn(input, init);
		if (url.hostname === "api.resend.com") return mailFn(input, init);
		return Promise.reject(new Error("Unexpected outbound request."));
	});
	const { CloudBackend } = yield* Effect.promise(
		() => import("~/application-backend/service/CloudBackend"),
	);
	const cloud = yield* Effect.promise(() => fixture.runtime.runPromise(CloudBackend));
	const { acceptance } = cloud;
	fixture.state.receipt = yield* acceptance.issueFx({
		email: "player@example.test",
	});
	const agreed = yield* acceptance.readFx(fixture.state.receipt, "player@example.test");
	const requestRegistrationFn = (body: unknown, origin = appOrigin) =>
		fixture.invokeFn(
			fixture.registration.registrationRequestFn,
			body,
			fixture.requestFn("POST", origin),
		);
	const completeRegistrationFn = (body?: unknown) =>
		fixture.invokeFn(fixture.registration.registrationCompleteFn, body);
	return {
		...fixture,
		stripeFn,
		mailFn,
		database,
		pool,
		user,
		other,
		acceptance,
		agreed,
		requestRegistrationFn,
		completeRegistrationFn,
	};
});
