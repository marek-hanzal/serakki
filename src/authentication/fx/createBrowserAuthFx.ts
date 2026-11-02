import { authSessionFn } from "~/authentication/serverfn/authSessionFn";
import { authLogoutFn } from "~/authentication/serverfn/authLogoutFn";
import { Effect, Exit, Fiber } from "effect";
import { createBrowserRendererLifecycleFx } from "~/application-runtime/fx/createBrowserRendererLifecycleFx";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import { type BrowserAuth } from "~/authentication/type/BrowserAuth";
import { createRateLimitRetryFetchFx } from "~/backend-connection/fx/createRateLimitRetryFetchFx";
import { DocumentAccountHeader } from "~/authentication/constant/DocumentAccountHeader";
import { type IdSchema } from "~/game-value/schema/IdSchema";
/** Admission precedes product acquisition; cookies stay at the API and never enter application state. */
export const createBrowserAuthFx = Effect.fn("createBrowserAuthFx")(function* ({
	fetchFn = fetch,
	requestLoginFn,
	reloadFn,
	beforeSignOutFx = Effect.void,
}: {
	readonly fetchFn?: typeof fetch;
	readonly requestLoginFn: (props: { readonly returnToCurrent: boolean }) => void;
	readonly reloadFn: () => void;
	readonly beforeSignOutFx?: Effect.Effect<void, unknown>;
}) {
	// Bound each HTTP attempt independently from a provider's Retry-After wait.
	const timedFetchFn: typeof fetch = (input, init) =>
		fetchFn(input, {
			...init,
			signal: AbortSignal.any([
				...(init?.signal
					? [
							init.signal,
						]
					: []),
				AbortSignal.timeout(15_000),
			]),
		});
	const readFetchFn = yield* createRateLimitRetryFetchFx(timedFetchFn);
	const controller = yield* Effect.acquireRelease(
		Effect.sync(() => new AbortController()),
		(controller) => Effect.sync(() => controller.abort()),
	);
	let redirected = false;
	const accountRequestFn = async (
		input: RequestInfo | URL,
		init?: RequestInit,
		accountId?: IdSchema.Type,
	) => {
		const signal = AbortSignal.any([
			controller.signal,
			...(init?.signal
				? [
						init.signal,
					]
				: []),
			...(input instanceof Request
				? [
						input.signal,
					]
				: []),
		]);
		signal.throwIfAborted();
		const headers = new Headers(input instanceof Request ? input.headers : undefined);
		new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
		if (accountId !== undefined)
			headers.set(DocumentAccountHeader, encodeURIComponent(JSON.stringify(accountId)));
		const method = (
			init?.method ?? (input instanceof Request ? input.method : "GET")
		).toUpperCase();
		const sendFn = method === "GET" || method === "HEAD" ? readFetchFn : timedFetchFn;
		const response = await sendFn(input, {
			...init,
			headers,
			credentials: "include",
			cache: "no-store",
			signal,
		});
		signal.throwIfAborted();
		if (response.status === 409 && response.headers.get(DocumentAccountHeader) === "changed") {
			redirected = true;
			controller.abort();
			reloadFn();
			controller.signal.throwIfAborted();
		}
		if (response.status === 401 && !redirected) {
			redirected = true;
			controller.abort();
			requestLoginFn({
				returnToCurrent: true,
			});
		}
		return response;
	};
	const sessionFetchFn: typeof fetch = (input, init) => accountRequestFn(input, init);
	const checkFx = Effect.gen(function* () {
		const requestController = new AbortController();
		return yield* Effect.tryPromise({
			try: async () => {
				return AuthenticatedUserSchema.parse(
					await authSessionFn({
						fetch: sessionFetchFn,
						signal: requestController.signal,
					}),
				);
			},
			catch: (cause) =>
				cause instanceof HostedAuthError
					? cause
					: new HostedAuthError({
							reason: redirected ? "session" : "unavailable",
						}),
		}).pipe(
			// The SDK can reject at headers with an unread Response; settlement retires that transfer.
			Effect.ensuring(Effect.sync(() => requestController.abort())),
		);
	});
	const scope = yield* Effect.scope;
	const lifecycle = yield* createBrowserRendererLifecycleFx();
	let user: AuthenticatedUserSchema.Type | undefined;
	let pending: Fiber.Fiber<AuthenticatedUserSchema.Type, HostedAuthError> | undefined;
	const startCheckFx = Effect.gen(function* () {
		const request = yield* Effect.forkIn(checkFx, scope);
		pending = request;
		return request;
	});
	const retireCheckFn = () => {
		const previous = pending;
		pending = undefined;
		previous?.interruptUnsafe();
	};
	const recheckFn = () => {
		const admitted = user;
		if (admitted === undefined || controller.signal.aborted || pending !== undefined) return;
		const request = Effect.runSync(startCheckFx);
		request.addObserver((exit) => {
			if (pending !== request) return;
			pending = undefined;
			if (controller.signal.aborted || redirected || Exit.isFailure(exit)) return;
			if (exit.value.id === admitted.id && exit.value.email === admitted.email) return;
			// Retire requests before a fresh document can acquire the account now represented by cookies.
			redirected = true;
			controller.abort();
			reloadFn();
		});
	};
	const visibilityFn = () => {
		if (document.visibilityState === "hidden") retireCheckFn();
		else recheckFn();
	};
	const restoreFn = (event: PageTransitionEvent) => {
		if (!event.persisted) return;
		if (controller.signal.aborted) reloadFn();
		else recheckFn();
	};
	// Register before bootstrap: a request from before hiding cannot admit or validate a returned document.
	yield* Effect.acquireRelease(
		Effect.sync(() => {
			window.addEventListener("focus", recheckFn);
			window.addEventListener("pagehide", retireCheckFn);
			window.addEventListener("pageshow", restoreFn);
			document.addEventListener("visibilitychange", visibilityFn);
		}),
		() =>
			Effect.sync(() => {
				window.removeEventListener("focus", recheckFn);
				window.removeEventListener("pagehide", retireCheckFn);
				window.removeEventListener("pageshow", restoreFn);
				document.removeEventListener("visibilitychange", visibilityFn);
				retireCheckFn();
			}),
	);
	while (user === undefined) {
		const request = yield* startCheckFx;
		const exit = yield* Fiber.await(request);
		if (pending !== request) {
			yield* lifecycle.waitUntilVisibleFx;
			continue;
		}
		pending = undefined;
		user = yield* exit;
	}
	const accountId = user.id;
	const authenticatedFetchFn: typeof fetch = (input, init) =>
		accountRequestFn(input, init, accountId);
	const signOutFx = beforeSignOutFx.pipe(
		Effect.andThen(
			Effect.gen(function* () {
				const requestController = new AbortController();
				return yield* Effect.tryPromise({
					try: async () => {
						const result: unknown = await authLogoutFn({
							fetch: authenticatedFetchFn,
							signal: requestController.signal,
						});
						if (result instanceof Response && !result.ok)
							throw new Error("Sign out failed.");
						requestController.signal.throwIfAborted();
						redirected = true;
						controller.abort();
						requestLoginFn({
							returnToCurrent: false,
						});
					},
					catch: (cause) => cause,
				}).pipe(Effect.ensuring(Effect.sync(() => requestController.abort())));
			}),
		),
		Effect.mapError(
			() =>
				new HostedAuthError({
					reason: "unavailable",
				}),
		),
	);
	return {
		user,
		fetchFn: authenticatedFetchFn,
		isRevokedFn: () => controller.signal.aborted,
		signOutFx,
	} satisfies BrowserAuth;
});
