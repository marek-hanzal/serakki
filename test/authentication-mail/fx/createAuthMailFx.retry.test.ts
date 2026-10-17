import { expect } from "vitest";
import { it } from "@effect/vitest";
import { Cause, Clock, Deferred, Effect, Exit, Fiber } from "effect";
import { TestClock } from "effect/testing";
import { createFixtureFn } from "./createAuthMailFx.test/fixture";

for (const status of [
	429,
	503,
]) {
	it.effect(`retries provider ${status} with the exact request and opaque key`, () =>
		Effect.gen(function* () {
			const fixture = yield* Effect.promise(() => createFixtureFn());
			const started = yield* Deferred.make<void>();
			fixture.fetchFn.mockImplementationOnce(async () => {
				Effect.runSync(Deferred.succeed(started, undefined));
				return new Response(null, {
					status,
				});
			});
			const fiber = yield* fixture.mail.sendFx(fixture.message).pipe(Effect.forkChild);
			yield* Deferred.await(started);
			yield* TestClock.adjust(249);
			expect(fixture.fetchFn).toHaveBeenCalledTimes(1);
			yield* TestClock.adjust(1);
			yield* Fiber.join(fiber);
			expect(fixture.fetchFn).toHaveBeenCalledTimes(2);
			expect(fixture.readRequestFn(1)).toEqual(fixture.readRequestFn(0));
		}),
	);
}

for (const format of [
	"seconds",
	"date",
	"malformed",
] as const) {
	it.effect(`honors the provider ${format} Retry-After policy without an early send`, () =>
		Effect.gen(function* () {
			const fixture = yield* Effect.promise(() => createFixtureFn());
			const now = yield* Clock.currentTimeMillis;
			const header = {
				date: new Date(now + 2_000).toUTCString(),
				seconds: "2",
				malformed: "-2",
			}[format];
			const delay = format === "malformed" ? 250 : 2_000;
			const started = yield* Deferred.make<void>();
			fixture.fetchFn.mockImplementationOnce(async () => {
				Effect.runSync(Deferred.succeed(started, undefined));
				return new Response(null, {
					status: 503,
					headers: {
						"Retry-After": header,
					},
				});
			});
			const fiber = yield* fixture.mail.sendFx(fixture.message).pipe(Effect.forkChild);
			yield* Deferred.await(started);
			yield* TestClock.adjust(delay - 1);
			expect(fixture.fetchFn).toHaveBeenCalledTimes(1);
			yield* TestClock.adjust(1);
			yield* Fiber.join(fiber);
			expect(fixture.fetchFn).toHaveBeenCalledTimes(2);
		}),
	);
}

it.effect(
	"exhausts three provider attempts with unchanged content and returns sanitized failure",
	() =>
		Effect.gen(function* () {
			const fixture = yield* Effect.promise(() => createFixtureFn());
			const started = yield* Deferred.make<void>();
			fixture.fetchFn.mockImplementation(async () => {
				Effect.runSync(Deferred.succeed(started, undefined));
				return Response.json(
					{
						message: fixture.message.url,
					},
					{
						status: 429,
					},
				);
			});
			const fiber = yield* fixture.mail
				.sendFx(fixture.message)
				.pipe(Effect.result, Effect.forkChild);
			yield* Deferred.await(started);
			yield* TestClock.adjust(250);
			expect(fixture.fetchFn).toHaveBeenCalledTimes(2);
			yield* TestClock.adjust(499);
			expect(fixture.fetchFn).toHaveBeenCalledTimes(2);
			yield* TestClock.adjust(1);
			const result = yield* Fiber.join(fiber);
			expect(result).toMatchObject({
				_tag: "Failure",
				failure: {
					reason: "unavailable",
					status: 429,
				},
			});
			expect(fixture.fetchFn).toHaveBeenCalledTimes(3);
			for (const index of [
				1,
				2,
			])
				expect(fixture.readRequestFn(index)).toEqual(fixture.readRequestFn(0));
			expect(JSON.stringify(result)).not.toContain(fixture.message.token);
			expect(JSON.stringify(result)).not.toContain(fixture.message.email);
		}),
);

it.effect("rejects a three-day cooldown without shortening it or waiting beyond the deadline", () =>
	Effect.gen(function* () {
		for (const header of [
			"259200",
			new Date((yield* Clock.currentTimeMillis) + 259_200_000).toUTCString(),
		]) {
			const fixture = yield* Effect.promise(() => createFixtureFn());
			fixture.fetchFn.mockResolvedValue(
				new Response(null, {
					status: 503,
					headers: {
						"Retry-After": header,
					},
				}),
			);
			const result = yield* fixture.mail.sendFx(fixture.message).pipe(Effect.result);
			expect(result).toMatchObject({
				_tag: "Failure",
				failure: {
					reason: "unavailable",
				},
			});
			expect(fixture.fetchFn).toHaveBeenCalledTimes(1);
		}
	}),
);

it.effect("shares the four-second deadline across a slow rejection, backoff and active retry", () =>
	Effect.gen(function* () {
		const fixture = yield* Effect.promise(() => createFixtureFn());
		const started = yield* Deferred.make<void>();
		const rejection = yield* Deferred.make<Response>();
		let signal: AbortSignal | null | undefined;
		fixture.fetchFn.mockImplementationOnce(() => {
			Effect.runSync(Deferred.succeed(started, undefined));
			return Effect.runPromise(Deferred.await(rejection));
		});
		fixture.fetchFn.mockImplementationOnce((_input, init) => {
			signal = init?.signal;
			return new Promise<Response>(() => undefined);
		});
		const fiber = yield* fixture.mail
			.sendFx(fixture.message)
			.pipe(Effect.result, Effect.forkChild);
		yield* Deferred.await(started);
		yield* TestClock.adjust(3_000);
		yield* Deferred.succeed(
			rejection,
			new Response(null, {
				status: 429,
			}),
		);
		yield* TestClock.adjust(250);
		expect(fixture.fetchFn).toHaveBeenCalledTimes(2);
		yield* TestClock.adjust(749);
		expect(signal?.aborted).toBe(false);
		yield* TestClock.adjust(1);
		expect(yield* Fiber.join(fiber)).toMatchObject({
			_tag: "Failure",
			failure: {
				reason: "unavailable",
			},
		});
		expect(signal?.aborted).toBe(true);
	}),
);

for (const cancellation of [
	"request",
	"fiber",
] as const) {
	it.effect(
		`${cancellation} cancellation retires the cooldown without dispatching another mail`,
		() =>
			Effect.gen(function* () {
				const fixture = yield* Effect.promise(() => createFixtureFn());
				const controller = new AbortController();
				const started = yield* Deferred.make<void>();
				fixture.fetchFn.mockImplementationOnce(async () => {
					Effect.runSync(Deferred.succeed(started, undefined));
					return new Response(null, {
						status: 429,
						headers: {
							"Retry-After": "2",
						},
					});
				});
				const fiber = yield* fixture.mail
					.sendFx({
						...fixture.message,
						signal: controller.signal,
					})
					.pipe(Effect.forkChild);
				yield* Deferred.await(started);
				yield* TestClock.adjust(100);
				if (cancellation === "request") controller.abort();
				else yield* Fiber.interrupt(fiber);
				const exit = yield* Fiber.await(fiber);
				expect(Exit.isFailure(exit)).toBe(true);
				if (Exit.isFailure(exit)) {
					if (cancellation === "fiber")
						expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
					else
						expect(Cause.findErrorOption(exit.cause)).toMatchObject({
							value: {
								reason: "unavailable",
							},
						});
				}
				yield* TestClock.adjust(2_000);
				expect(fixture.fetchFn).toHaveBeenCalledTimes(1);
			}),
	);
}
