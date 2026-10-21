import { Cause, Deferred, Effect, Exit, Fiber, Option } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { requestBrowserLoginFx } from "~/authentication/fx/requestBrowserLoginFx";

import { completeBrowserRegistrationFx } from "~/registration/fx/completeBrowserRegistrationFx";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { RegistrationError } from "~/registration/error/RegistrationError";

vi.mock("~/authentication/serverfn/authLoginFn", () => ({
	authLoginFn: ({
		fetch: fetchFn,
		signal,
	}: {
		readonly fetch: typeof fetch;
		readonly signal: AbortSignal;
	}) =>
		fetchFn("/_serverFn/auth-login", {
			signal,
		}),
}));
vi.mock("~/registration/serverfn/registrationCompleteFn", () => ({
	registrationCompleteFn: async ({
		fetch: fetchFn,
		signal,
	}: {
		readonly fetch: typeof fetch;
		readonly signal: AbortSignal;
	}) => {
		const response = await fetchFn("/_serverFn/registration-complete", {
			signal,
		});
		return response.ok ? response.json() : response;
	},
}));

it.effect("code request timeout aborts transport and becomes an expected failure", () =>
	Effect.gen(function* () {
		let signal: AbortSignal | null | undefined;
		const fetchFn = vi.fn<typeof fetch>((_input, init) => {
			signal = init?.signal;
			return new Promise<Response>(() => undefined);
		});
		const fiber = yield* requestBrowserLoginFx({
			fetchFn,
			input: {
				email: "player@example.test",
			},
		}).pipe(Effect.exit, Effect.forkChild);
		yield* TestClock.adjust(14_999);
		expect(signal?.aborted).toBe(false);
		yield* TestClock.adjust(1);
		const exit = yield* Fiber.join(fiber);
		expect(signal?.aborted).toBe(true);
		expect(Exit.isFailure(exit) && Cause.hasFails(exit.cause)).toBe(true);
		expect(Exit.isFailure(exit) ? Cause.findErrorOption(exit.cause) : undefined).toEqual(
			Option.some(
				new HostedAuthError({
					reason: "unavailable",
				}),
			),
		);
		expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(false);
	}),
);
it.effect("code requests retire transport after headers and interruption", () =>
	Effect.gen(function* () {
		let signal: AbortSignal | null | undefined;
		const fetchFn = vi.fn<typeof fetch>((_input, init) => {
			signal = init?.signal;
			return new Promise<Response>(() => undefined);
		});
		fetchFn.mockImplementationOnce(async (_input, init) => {
			signal = init?.signal;
			return Response.json({
				sent: true,
			});
		});
		yield* requestBrowserLoginFx({
			fetchFn,
			input: {
				email: "player@example.test",
			},
		});
		expect(signal?.aborted).toBe(true);
		const fiber = yield* requestBrowserLoginFx({
			fetchFn,
			input: {
				email: "player@example.test",
			},
		}).pipe(Effect.forkChild);
		yield* Effect.yieldNow;
		expect(signal?.aborted).toBe(false);
		yield* Fiber.interrupt(fiber);
		const exit = yield* Fiber.await(fiber);
		expect(signal?.aborted).toBe(true);
		expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
	}),
);

it.effect("completion transport owns decoding, failure and interruption", () =>
	Effect.gen(function* () {
		let signal: AbortSignal | null | undefined;
		let resolveBodyFn: ((body: unknown) => void) | undefined;
		const decoding = yield* Deferred.make<void>();
		const response = new Response(null, {
			status: 200,
		});
		const decodedFn = vi.spyOn(response, "json").mockImplementation(
			() =>
				new Promise<unknown>((resolve) => {
					Effect.runSync(Deferred.succeed(decoding, undefined));
					resolveBodyFn = resolve;
				}),
		);
		const fetchFn = vi.fn<typeof fetch>(async (_input, init) => {
			signal = init?.signal;
			return response;
		});
		fetchFn.mockImplementationOnce(async (_input, init) => {
			signal = init?.signal;
			throw new Response("Setup failed.", {
				status: 503,
			});
		});
		const rejection = yield* completeBrowserRegistrationFx({
			fetchFn,
		}).pipe(Effect.exit);
		expect(
			Exit.isFailure(rejection) ? Cause.findErrorOption(rejection.cause) : undefined,
		).toEqual(
			Option.some(
				new RegistrationError({
					reason: "unavailable",
				}),
			),
		);
		expect(signal?.aborted).toBe(true);
		const fiber = yield* completeBrowserRegistrationFx({
			fetchFn,
		}).pipe(Effect.forkChild);
		yield* Deferred.await(decoding);
		expect(decodedFn).toHaveBeenCalledOnce();
		expect(signal?.aborted).toBe(false);
		yield* Fiber.interrupt(fiber);
		expect(signal?.aborted).toBe(true);
		resolveBodyFn?.({
			id: "late-user",
			email: "late@example.test",
		});
		const exit = yield* Fiber.await(fiber);
		expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
	}),
);

it.effect("completion RPC decoding shares the request deadline after transport headers", () =>
	Effect.gen(function* () {
		let signal: AbortSignal | null | undefined;
		const decoding = yield* Deferred.make<void>();
		const response = new Response(null, {
			status: 200,
		});
		const decodedFn = vi.spyOn(response, "json").mockImplementation(
			() =>
				new Promise<unknown>(() => {
					Effect.runSync(Deferred.succeed(decoding, undefined));
				}),
		);
		const fetchFn = vi.fn<typeof fetch>(async (_input, init) => {
			signal = init?.signal;
			return response;
		});
		const fiber = yield* completeBrowserRegistrationFx({
			fetchFn,
		}).pipe(Effect.exit, Effect.forkChild);
		yield* Deferred.await(decoding);
		expect(decodedFn).toHaveBeenCalledOnce();
		yield* TestClock.adjust(30_000);
		expect(signal?.aborted).toBe(true);
		const exit = yield* Fiber.join(fiber);
		expect(Exit.isFailure(exit) && Cause.hasFails(exit.cause)).toBe(true);
	}),
);
