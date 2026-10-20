import { Cause, Deferred, Effect, Exit, Fiber, Option } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { vi } from "vitest";
import { requestBrowserLoginFx } from "~/authentication/fx/requestBrowserLoginFx";
import { requestBrowserRegistrationFx } from "~/registration/fx/requestBrowserRegistrationFx";
import { completeBrowserRegistrationFx } from "~/registration/fx/completeBrowserRegistrationFx";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import type { UnknownAccountError } from "~/authentication/error/UnknownAccountError";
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
vi.mock("~/registration/serverfn/registrationRequestFn", () => ({
	registrationRequestFn: ({
		fetch: fetchFn,
		signal,
	}: {
		readonly fetch: typeof fetch;
		readonly signal: AbortSignal;
	}) =>
		fetchFn("/_serverFn/registration-request", {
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

const requests: readonly {
	readonly name: string;
	readonly timeout: number;
	readonly unavailable: HostedAuthError | RegistrationError;
	readonly requestFx: (
		fetchFn: typeof fetch,
	) => Effect.Effect<unknown, HostedAuthError | UnknownAccountError | RegistrationError>;
}[] = [
	{
		name: "login",
		timeout: 15_000,
		unavailable: new HostedAuthError({
			reason: "unavailable",
		}),
		requestFx: (fetchFn) =>
			requestBrowserLoginFx({
				fetchFn,
				input: {
					email: "player@example.test",
				},
			}),
	},
	{
		name: "registration send",
		timeout: 15_000,
		unavailable: new RegistrationError({
			reason: "unavailable",
		}),
		requestFx: (fetchFn) =>
			requestBrowserRegistrationFx({
				fetchFn,
				input: {
					email: "player@example.test",
					terms: true,
				},
			}),
	},
	{
		name: "registration completion",
		timeout: 30_000,
		unavailable: new RegistrationError({
			reason: "unavailable",
		}),
		requestFx: (fetchFn) =>
			completeBrowserRegistrationFx({
				fetchFn,
			}),
	},
];

for (const { name, timeout, requestFx, unavailable } of requests) {
	it.effect(`${name} timeout aborts transport and becomes an expected failure`, () =>
		Effect.gen(function* () {
			let signal: AbortSignal | null | undefined;
			const fetchFn = vi.fn<typeof fetch>((_input, init) => {
				signal = init?.signal;
				return new Promise<Response>(() => undefined);
			});
			const fiber = yield* requestFx(fetchFn).pipe(Effect.exit, Effect.forkChild);
			yield* TestClock.adjust(timeout - 1);
			expect(signal?.aborted).toBe(false);
			yield* TestClock.adjust(1);
			const exit = yield* Fiber.join(fiber);
			expect(signal?.aborted).toBe(true);
			expect(Exit.isFailure(exit) && Cause.hasFails(exit.cause)).toBe(true);
			expect(Exit.isFailure(exit) ? Cause.findErrorOption(exit.cause) : undefined).toEqual(
				Option.some(unavailable),
			);
			expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(false);
		}),
	);
	it.effect(`${name} retirement aborts transport and preserves interruption`, () =>
		Effect.gen(function* () {
			let signal: AbortSignal | null | undefined;
			const fetchFn = vi.fn<typeof fetch>((_input, init) => {
				signal = init?.signal;
				return new Promise<Response>(() => undefined);
			});
			const fiber = yield* requestFx(fetchFn).pipe(Effect.forkChild);
			yield* Effect.yieldNow;
			yield* Fiber.interrupt(fiber);
			const exit = yield* Fiber.await(fiber);
			expect(signal?.aborted).toBe(true);
			expect(Exit.isFailure(exit) && Cause.hasInterruptsOnly(exit.cause)).toBe(true);
		}),
	);
}

it.effect("registration server rejection becomes unavailable after shared transport", () =>
	Effect.gen(function* () {
		const fetchFn = vi.fn<typeof fetch>(
			async () =>
				new Response(null, {
					status: 503,
				}),
		);
		const error = yield* requestBrowserRegistrationFx({
			fetchFn,
			input: {
				email: "player@example.test",
				terms: true,
			},
		}).pipe(Effect.flip);
		expect(error).toEqual(
			new RegistrationError({
				reason: "unavailable",
			}),
		);
	}),
);

it.effect("completion RPC decoding retains the cancellation signal until its value settles", () =>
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
		const fiber = yield* completeBrowserRegistrationFx({
			fetchFn,
		}).pipe(Effect.forkChild);
		yield* Deferred.await(decoding);
		expect(decodedFn).toHaveBeenCalledOnce();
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

it.effect(
	"allows Auth, database and Stripe retries to settle beyond the former15s completion budget",
	() =>
		Effect.gen(function* () {
			let signal: AbortSignal | null | undefined;
			let settleFn: ((response: Response) => void) | undefined;
			const received = yield* Deferred.make<void>();
			const fetchFn = vi.fn<typeof fetch>((_input, init) => {
				signal = init?.signal;
				return new Promise((resolveFn) => {
					settleFn = resolveFn;
					Effect.runSync(Deferred.succeed(received, undefined));
				});
			});
			const pending = yield* completeBrowserRegistrationFx({
				fetchFn,
			}).pipe(Effect.forkChild);
			yield* Deferred.await(received);
			yield* TestClock.adjust(21_000);
			expect(signal?.aborted).toBe(false);
			settleFn?.(
				Response.json({
					id: "account",
					email: "player@example.test",
				}),
			);
			expect(yield* Fiber.join(pending)).toEqual({
				id: "account",
				email: "player@example.test",
			});
		}),
);
