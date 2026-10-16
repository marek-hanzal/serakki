import { randomUUID } from "node:crypto";
import { Effect } from "effect";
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
		pool.query('INSERT INTO neon_auth."user" (id) VALUES ($1), ($2)', [
			user,
			other,
		]),
	);
	const fixture = yield* Effect.acquireRelease(
		Effect.promise(() =>
			createCloudFixtureFn({
				connectionString,
				user,
			}),
		),
		(fixture) => Effect.promise(() => fixture.runtime.dispose()),
	);
	const { CloudBackend } = yield* Effect.promise(
		() => import("~/application-backend/service/CloudBackend"),
	);
	const cloud = yield* Effect.promise(() => fixture.runtime.runPromise(CloudBackend));
	const { acceptance, termsVersion } = cloud;
	fixture.state.receipt = yield* acceptance.issueFx({
		email: "player@example.test",
		version: termsVersion,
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
		database,
		pool,
		user,
		other,
		acceptance,
		agreed,
		requestRegistrationFn,
		completeRegistrationFn,
		termsVersion,
	};
});
