// @vitest-environment jsdom
import { Deferred, Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createBrowserAuthFx } from "~/authentication/fx/createBrowserAuthFx";
import { mountAuthenticatedDocumentFx } from "~/authentication/fx/mountAuthenticatedDocumentFx";

const apiUrl = "https://api.serakki.test/api";
const myUrl = "https://my.serakki.test/";
const user = {
	id: "verified-user",
	email: "player@example.test",
};

it("denies product acquisition and returns to the exact query/hash after anonymous entry", async () => {
	const redirectFn = vi.fn();
	const mountFn = vi.fn();
	const source = "https://studio.serakki.test/?projectId=example#/editor/example/items";
	const result = await Effect.runPromise(
		Effect.scoped(
			createBrowserAuthFx({
				apiUrl,
				myUrl,
				fetchFn: vi.fn<typeof fetch>(
					async () =>
						new Response(null, {
							status: 401,
						}),
				),
				readUrlFn: () => source,
				redirectFn,
			}).pipe(
				Effect.tap(() => Effect.sync(mountFn)),
				Effect.result,
			),
		),
	);
	expect(result._tag).toBe("Failure");
	expect(mountFn).not.toHaveBeenCalled();
	expect(redirectFn).toHaveBeenCalledTimes(1);
	const login = new URL(redirectFn.mock.calls[0]?.[0]);
	expect(login.origin + login.pathname).toBe(`${myUrl}login/`);
	expect(login.searchParams.get("return")).toBe(source);
});

it("revalidates a restored document, redirects once on revocation and retires its listener ownership", async () => {
	const scope = Effect.runSync(Scope.make());
	const redirectFn = vi.fn();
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
				apiUrl,
				myUrl,
				fetchFn,
				redirectFn,
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		window.dispatchEvent(new Event("focus"));
		await vi.waitFor(() => expect(redirectFn).toHaveBeenCalledTimes(1));
		window.dispatchEvent(
			new PageTransitionEvent("pageshow", {
				persisted: true,
			}),
		);
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(3));
		expect(redirectFn).toHaveBeenCalledTimes(1);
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
	expect(fetchFn).toHaveBeenCalledTimes(3);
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
				apiUrl,
				myUrl,
				fetchFn,
				reloadFn,
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		window.dispatchEvent(new Event("focus"));
		await vi.waitFor(() => expect(reloadFn).toHaveBeenCalledTimes(1));
		await expect(auth.fetchFn(`${apiUrl}/games/list`)).rejects.toThrow();
		window.dispatchEvent(
			new PageTransitionEvent("pageshow", {
				persisted: true,
			}),
		);
		expect(fetchFn).toHaveBeenCalledTimes(2);
		expect(reloadFn).toHaveBeenCalledTimes(1);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it("discards a pending admission without mounting after its late response", async () => {
	const pending = Effect.runSync(Deferred.make<Response>());
	const started = Effect.runSync(Deferred.make<void>());
	const mountFn = vi.fn(() => Effect.void);
	let signal: AbortSignal | null | undefined;
	vi.stubGlobal(
		"fetch",
		vi.fn<typeof fetch>((_input, init) => {
			signal = init?.signal;
			Effect.runSync(Deferred.succeed(started, undefined));
			return Effect.runPromise(Deferred.await(pending));
		}),
	);
	const element = document.createElement("div");
	const lifetime = Effect.runPromise(
		mountAuthenticatedDocumentFx({
			element,
			apiUrl,
			myUrl,
			mountFx: mountFn,
		}),
	);
	await Effect.runPromise(Deferred.await(started));
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	await lifetime;
	expect(signal?.aborted).toBe(true);
	Effect.runSync(Deferred.succeed(pending, Response.json(user)));
	await Promise.resolve();
	expect(mountFn).not.toHaveBeenCalled();
});

it("closes partially acquired product resources before presenting a startup failure", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn<typeof fetch>(async () => Response.json(user)),
	);
	vi.spyOn(console, "error").mockImplementation(() => undefined);
	const releasedFn = vi.fn();
	const removeListener = vi.spyOn(window, "removeEventListener");
	const element = document.createElement("div");
	await Effect.runPromise(
		mountAuthenticatedDocumentFx({
			element,
			apiUrl,
			myUrl,
			mountFx: () =>
				Effect.acquireRelease(Effect.void, () => Effect.sync(releasedFn)).pipe(
					Effect.andThen(Effect.fail(new Error("Product failed"))),
				),
		}),
	);
	expect(releasedFn).toHaveBeenCalledTimes(1);
	expect(element.querySelector("button")).not.toBeNull();
	expect(removeListener).toHaveBeenCalledWith("focus", expect.any(Function));
	expect(removeListener).toHaveBeenCalledWith("pagehide", expect.any(Function));
});

it("discards a pending product import without mounting after its late completion", async () => {
	vi.stubGlobal(
		"fetch",
		vi.fn<typeof fetch>(async () => Response.json(user)),
	);
	const pending = Effect.runSync(Deferred.make<void>());
	const started = Effect.runSync(Deferred.make<void>());
	const mountFn = vi.fn();
	const lifetime = Effect.runPromise(
		mountAuthenticatedDocumentFx({
			element: document.createElement("div"),
			apiUrl,
			myUrl,
			mountFx: () =>
				Effect.tryPromise(() => {
					Effect.runSync(Deferred.succeed(started, undefined));
					return Effect.runPromise(Deferred.await(pending));
				}).pipe(Effect.andThen(Effect.sync(mountFn))),
		}),
	);
	await Effect.runPromise(Deferred.await(started));
	window.dispatchEvent(
		new PageTransitionEvent("pagehide", {
			persisted: false,
		}),
	);
	await lifetime;
	Effect.runSync(Deferred.succeed(pending, undefined));
	await Promise.resolve();
	expect(mountFn).not.toHaveBeenCalled();
});
