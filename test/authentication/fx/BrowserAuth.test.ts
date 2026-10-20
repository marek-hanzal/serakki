// @vitest-environment jsdom
import { it as effectIt } from "@effect/vitest";
import { Deferred, Effect, Exit, Fiber, Scope } from "effect";
import { TestClock } from "effect/testing";
import { expect, it, vi } from "vitest";
import { createBrowserAuthFx } from "~/authentication/fx/createBrowserAuthFx";

vi.mock("~/authentication/serverfn/authSessionFn", () => ({
	authSessionFn: async ({ fetch: fetchFn }: { readonly fetch: typeof fetch }) => {
		const response = await fetchFn("/_serverFn/auth-session");
		return response.ok ? response.json() : response;
	},
}));
vi.mock("~/authentication/serverfn/authLogoutFn", () => ({
	authLogoutFn: ({
		fetch: fetchFn,
		signal,
	}: {
		readonly fetch: typeof fetch;
		readonly signal: AbortSignal;
	}) =>
		fetchFn("/_serverFn/auth-logout", {
			method: "POST",
			signal,
		}),
}));

const user = {
	id: "verified-user",
	email: "player@example.test",
};

effectIt.effect(
	"recovers account admission after capacity rejection but never replays an authenticated mutation",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const requestLoginFn = vi.fn();
				const fetchFn = vi
					.fn<typeof fetch>()
					.mockResolvedValueOnce(
						new Response(null, {
							status: 429,
						}),
					)
					.mockResolvedValueOnce(Response.json(user))
					.mockResolvedValueOnce(
						new Response(null, {
							status: 429,
						}),
					);
				const pending = yield* createBrowserAuthFx({
					fetchFn,
					requestLoginFn,
					reloadFn: vi.fn(),
				}).pipe(Effect.forkChild);
				yield* TestClock.adjust(1_000);
				const auth = yield* Fiber.join(pending);
				expect(auth.user).toEqual(user);
				const response = yield* Effect.tryPromise(() =>
					auth.fetchFn("/_serverFn/mutate", {
						method: "POST",
					}),
				);
				expect(response.status).toBe(429);
				expect(fetchFn).toHaveBeenCalledTimes(3);
				expect(requestLoginFn).not.toHaveBeenCalled();
			}),
		),
);

it("denies product acquisition and asks the host to retain its current route after anonymous entry", async () => {
	const requestLoginFn = vi.fn();
	const mountFn = vi.fn();
	const result = await Effect.runPromise(
		Effect.scoped(
			createBrowserAuthFx({
				fetchFn: vi.fn<typeof fetch>(
					async () =>
						new Response(null, {
							status: 401,
						}),
				),
				requestLoginFn,
				reloadFn: vi.fn(),
			}).pipe(
				Effect.tap(() => Effect.sync(mountFn)),
				Effect.result,
			),
		),
	);
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			reason: "session",
		},
	});
	expect(mountFn).not.toHaveBeenCalled();
	expect(requestLoginFn).toHaveBeenCalledExactlyOnceWith({
		returnToCurrent: true,
	});
});

it("revalidates a restored document, redirects once on revocation and retires its listener ownership", async () => {
	const scope = Effect.runSync(Scope.make());
	const requestLoginFn = vi.fn();
	const reloadFn = vi.fn();
	const fetchFn = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(user))
		.mockImplementation(
			async () =>
				new Response(null, {
					status: 401,
				}),
		);
	try {
		const auth = await Effect.runPromise(
			createBrowserAuthFx({
				fetchFn,
				requestLoginFn,
				reloadFn,
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		window.dispatchEvent(new Event("focus"));
		await vi.waitFor(() => expect(requestLoginFn).toHaveBeenCalledTimes(1));
		window.dispatchEvent(
			new PageTransitionEvent("pageshow", {
				persisted: true,
			}),
		);
		await vi.waitFor(() => expect(reloadFn).toHaveBeenCalledOnce());
		expect(fetchFn).toHaveBeenCalledTimes(2);
		expect(requestLoginFn).toHaveBeenCalledTimes(1);
		expect(auth.user).toEqual(user);
		expect(
			fetchFn.mock.calls.every(
				([, init]) => init?.credentials === "include" && init.cache === "no-store",
			),
		).toBe(true);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
	window.dispatchEvent(new Event("focus"));
	expect(fetchFn).toHaveBeenCalledTimes(2);
});

it("retires the admitted identity and reloads once when another tab changes the account", async () => {
	const scope = Effect.runSync(Scope.make());
	const reloadFn = vi.fn();
	const fetchFn = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(user))
		.mockImplementation(async () =>
			Response.json({
				id: "another-user",
				email: "another@example.test",
			}),
		);
	try {
		const auth = await Effect.runPromise(
			createBrowserAuthFx({
				fetchFn,
				reloadFn,
				requestLoginFn: vi.fn(),
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		window.dispatchEvent(new Event("focus"));
		await vi.waitFor(() => expect(reloadFn).toHaveBeenCalledTimes(1));
		await expect(auth.fetchFn("/_serverFn/game-list")).rejects.toThrow();
		window.dispatchEvent(new Event("focus"));
		expect(fetchFn).toHaveBeenCalledTimes(2);
		expect(reloadFn).toHaveBeenCalledTimes(1);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it("cancels a retired sign-out request and blocks redirect even if transport later returns", async () => {
	const scope = Effect.runSync(Scope.make());
	const requestLoginFn = vi.fn();
	const response = Effect.runSync(Deferred.make<Response>());
	const started = Effect.runSync(Deferred.make<void>());
	let transportSignal: AbortSignal | null | undefined;
	let transportDone: Promise<Response> | undefined;
	const fetchFn = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(user))
		.mockImplementation((_input, init) => {
			transportSignal = init?.signal;
			transportDone = Effect.runPromise(Deferred.await(response));
			Effect.runSync(Deferred.succeed(started, undefined));
			return transportDone;
		});
	try {
		const auth = await Effect.runPromise(
			createBrowserAuthFx({
				fetchFn,
				requestLoginFn,
				reloadFn: vi.fn(),
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		const controller = new AbortController();
		const pending = Effect.runPromiseExit(auth.signOutFx, {
			signal: controller.signal,
		});
		await Effect.runPromise(Deferred.await(started));
		controller.abort();
		const exit = await pending;
		expect(Exit.isFailure(exit)).toBe(true);
		expect(transportSignal?.aborted).toBe(true);
		Effect.runSync(
			Deferred.succeed(
				response,
				new Response(null, {
					status: 200,
				}),
			),
		);
		await transportDone;
		expect(requestLoginFn).not.toHaveBeenCalled();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it("requests a fresh login only after sign-out settles, without returning to the authenticated route", async () => {
	const scope = Effect.runSync(Scope.make());
	const requestLoginFn = vi.fn();
	const response = Effect.runSync(Deferred.make<Response>());
	const started = Effect.runSync(Deferred.make<void>());
	const fetchFn = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(user))
		.mockImplementation(() => {
			Effect.runSync(Deferred.succeed(started, undefined));
			return Effect.runPromise(Deferred.await(response));
		});
	try {
		const auth = await Effect.runPromise(
			createBrowserAuthFx({
				fetchFn,
				requestLoginFn,
				reloadFn: vi.fn(),
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		const pending = Effect.runPromise(auth.signOutFx);
		await Effect.runPromise(Deferred.await(started));
		expect(requestLoginFn).not.toHaveBeenCalled();
		Effect.runSync(
			Deferred.succeed(
				response,
				new Response(null, {
					status: 200,
				}),
			),
		);
		await pending;
		expect(requestLoginFn).toHaveBeenCalledExactlyOnceWith({
			returnToCurrent: false,
		});
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it("keeps the admitted identity active when sign-out is rejected by a raw server response", async () => {
	const scope = Scope.makeUnsafe();
	const requestLoginFn = vi.fn();
	const fetchFn = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(user))
		.mockResolvedValueOnce(
			new Response(null, {
				status: 503,
			}),
		)
		.mockResolvedValueOnce(
			new Response(null, {
				status: 200,
			}),
		);
	try {
		const auth = await Effect.runPromise(
			createBrowserAuthFx({
				fetchFn,
				requestLoginFn,
				reloadFn: vi.fn(),
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		expect(auth.isRevokedFn()).toBe(false);
		const result = await Effect.runPromise(auth.signOutFx.pipe(Effect.result));
		expect(result).toMatchObject({
			_tag: "Failure",
			failure: {
				reason: "unavailable",
			},
		});
		expect(auth.isRevokedFn()).toBe(false);
		expect(requestLoginFn).not.toHaveBeenCalled();
		expect((await auth.fetchFn("/_serverFn/still-admitted")).ok).toBe(true);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
