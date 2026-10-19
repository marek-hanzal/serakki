// @vitest-environment jsdom
import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createBrowserAuthFx } from "~/authentication/fx/createBrowserAuthFx";
import { DocumentAccountHeader } from "~/authentication/constant/DocumentAccountHeader";

vi.mock("~/authentication/serverfn/AuthServerFns", () => ({
	authSessionFn: async ({
		fetch: fetchFn,
		signal,
	}: {
		readonly fetch: typeof fetch;
		readonly signal: AbortSignal;
	}) => {
		const response = await fetchFn("/session", {
			signal,
		});
		return response.ok ? response.json() : response;
	},
}));

const user = {
	id: "original-user",
	email: "original@example.test",
};
const other = {
	id: "other-user",
	email: "other@example.test",
};

it("initial admission ignores a pre-hide account response and admits only the returned document's account", async () => {
	const scope = Scope.makeUnsafe();
	const previous = Promise.withResolvers<Response>();
	const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
	const fetchFn = vi
		.fn<typeof fetch>()
		.mockImplementationOnce(() => previous.promise)
		.mockImplementation(async () => Response.json(other));
	const reloadFn = vi.fn();
	const requestLoginFn = vi.fn();
	const pending = Effect.runPromise(
		createBrowserAuthFx({
			fetchFn,
			reloadFn,
			requestLoginFn,
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	try {
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledOnce());
		const previousSignal = fetchFn.mock.calls[0]?.[1]?.signal;
		visibility.mockReturnValue("hidden");
		document.dispatchEvent(new Event("visibilitychange"));
		window.dispatchEvent(
			new PageTransitionEvent("pagehide", {
				persisted: true,
			}),
		);
		visibility.mockReturnValue("visible");
		document.dispatchEvent(new Event("visibilitychange"));
		window.dispatchEvent(
			new PageTransitionEvent("pageshow", {
				persisted: true,
			}),
		);
		window.dispatchEvent(new Event("focus"));
		previous.resolve(Response.json(user));
		const auth = await pending;
		expect(auth.user).toEqual(other);
		expect(previousSignal?.aborted).toBe(true);
		expect(fetchFn).toHaveBeenCalledTimes(2);
		expect(reloadFn).not.toHaveBeenCalled();
		expect(requestLoginFn).not.toHaveBeenCalled();
	} finally {
		previous.resolve(Response.json(user));
		await pending.catch(() => undefined);
		await Effect.runPromise(Scope.close(scope, Exit.void));
		visibility.mockRestore();
	}
});

it.each([
	"bfcache",
	"visibility",
] as const)(
	"starts a fresh check on %s return instead of trusting a pre-hide response",
	async (mode) => {
		const scope = Scope.makeUnsafe();
		const previous = Promise.withResolvers<Response>();
		const reloadFn = vi.fn();
		const requestLoginFn = vi.fn();
		const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
		const fetchFn = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(Response.json(user))
			.mockImplementationOnce(() => previous.promise)
			.mockResolvedValue(Response.json(other));
		try {
			const auth = await Effect.runPromise(
				createBrowserAuthFx({
					fetchFn,
					reloadFn,
					requestLoginFn,
				}).pipe(Effect.provideService(Scope.Scope, scope)),
			);
			window.dispatchEvent(new Event("focus"));
			await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));
			const previousSignal = fetchFn.mock.calls[1]?.[1]?.signal;
			if (mode === "bfcache") {
				window.dispatchEvent(
					new PageTransitionEvent("pagehide", {
						persisted: true,
					}),
				);
				window.dispatchEvent(
					new PageTransitionEvent("pageshow", {
						persisted: true,
					}),
				);
			} else {
				visibility.mockReturnValue("hidden");
				document.dispatchEvent(new Event("visibilitychange"));
				visibility.mockReturnValue("visible");
				document.dispatchEvent(new Event("visibilitychange"));
			}
			window.dispatchEvent(new Event("focus"));
			await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(3));
			expect(previousSignal?.aborted).toBe(true);
			previous.resolve(Response.json(user));
			await vi.waitFor(() => expect(reloadFn).toHaveBeenCalledOnce());
			expect(auth.isRevokedFn()).toBe(true);
			expect(requestLoginFn).not.toHaveBeenCalled();
			expect(auth.user).toEqual(user);
		} finally {
			previous.resolve(Response.json(user));
			await Effect.runPromise(Scope.close(scope, Exit.void));
			visibility.mockRestore();
		}
	},
);

it.each([
	401,
	409,
])("ignores a retired pre-hide check's late %s after a fresh healthy check", async (status) => {
	const scope = Scope.makeUnsafe();
	const previous = Promise.withResolvers<Response>();
	const reloadFn = vi.fn();
	const requestLoginFn = vi.fn();
	const fetchFn = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(user))
		.mockImplementationOnce(() => previous.promise)
		.mockImplementation(async () => Response.json(user));
	try {
		const auth = await Effect.runPromise(
			createBrowserAuthFx({
				fetchFn,
				reloadFn,
				requestLoginFn,
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		window.dispatchEvent(new Event("focus"));
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(2));
		window.dispatchEvent(
			new PageTransitionEvent("pagehide", {
				persisted: true,
			}),
		);
		window.dispatchEvent(
			new PageTransitionEvent("pageshow", {
				persisted: true,
			}),
		);
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(3));
		// The healthy response and its promise callbacks settle before the obsolete transport returns.
		await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
		previous.resolve(
			new Response(null, {
				status,
				headers: {
					[DocumentAccountHeader]: "changed",
				},
			}),
		);
		await new Promise<void>((resolveFn) => setTimeout(resolveFn, 0));
		expect(auth.isRevokedFn()).toBe(false);
		expect(reloadFn).not.toHaveBeenCalled();
		expect(requestLoginFn).not.toHaveBeenCalled();
		window.dispatchEvent(new Event("focus"));
		await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(4));
	} finally {
		previous.resolve(Response.json(user));
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

it.each([
	401,
	409,
])("a canceled product request's late %s cannot retire the document", async (status) => {
	const scope = Scope.makeUnsafe();
	const response = Promise.withResolvers<Response>();
	const reloadFn = vi.fn();
	const requestLoginFn = vi.fn();
	const fetchFn = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json(user))
		.mockImplementationOnce(() => response.promise);
	try {
		const auth = await Effect.runPromise(
			createBrowserAuthFx({
				fetchFn,
				reloadFn,
				requestLoginFn,
			}).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		const controller = new AbortController();
		const pending = auth.fetchFn("/private", {
			method: "POST",
			signal: controller.signal,
		});
		controller.abort();
		response.resolve(
			new Response(null, {
				status,
				headers: {
					[DocumentAccountHeader]: "changed",
				},
			}),
		);
		await expect(pending).rejects.toThrow();
		expect(auth.isRevokedFn()).toBe(false);
		expect(reloadFn).not.toHaveBeenCalled();
		expect(requestLoginFn).not.toHaveBeenCalled();
	} finally {
		response.resolve(Response.json(user));
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
