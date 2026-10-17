import { authSessionFn, authLogoutFn } from "~/authentication/serverfn/AuthServerFns";
import { Effect } from "effect";
import { HostedAuthError } from "../error/HostedAuthError";
import { AuthenticatedUserSchema } from "../schema/AuthenticatedUserSchema";
import type { BrowserAuth } from "../type/BrowserAuth";
import { createRateLimitRetryFetchFx } from "~/backend-connection/fx/createRateLimitRetryFetchFx";
import { DocumentAccountHeader } from "../constant/DocumentAccountHeader";
import type { IdSchema } from "~/game-value/schema/IdSchema";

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
		controller.signal.throwIfAborted();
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
			signal: AbortSignal.any([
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
			]),
		});
		controller.signal.throwIfAborted();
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
	const checkFx = Effect.tryPromise({
		try: async () => {
			return AuthenticatedUserSchema.parse(
				await authSessionFn({
					fetch: sessionFetchFn,
				}),
			);
		},
		catch: (cause) =>
			cause instanceof HostedAuthError
				? cause
				: new HostedAuthError({
						reason: redirected ? "session" : "unavailable",
					}),
	});
	const user = yield* checkFx;
	const authenticatedFetchFn: typeof fetch = (input, init) =>
		accountRequestFn(input, init, user.id);
	// Restored/cross-tab documents revalidate on return, without a polling loop or duplicate runtime.
	yield* Effect.acquireRelease(
		Effect.sync(() => {
			let pending: Promise<void> | undefined;
			const recheckFn = () => {
				if (!controller.signal.aborted && pending === undefined)
					pending = Effect.runPromise(checkFx)
						.then((current) => {
							if (controller.signal.aborted || redirected) return;
							if (current.id === user.id && current.email === user.email) return;
							// Every product view belongs to its admitted identity. Retire requests
							// before reload can acquire the account now represented by the cookies.
							redirected = true;
							controller.abort();
							reloadFn();
						})
						.catch(() => undefined)
						.finally(() => {
							// Only overlapping events share a check; later events always read live session state.
							pending = undefined;
						});
			};
			const restoreFn = (event: PageTransitionEvent) => {
				if (!event.persisted) return;
				if (controller.signal.aborted) reloadFn();
				else recheckFn();
			};
			window.addEventListener("focus", recheckFn);
			window.addEventListener("pageshow", restoreFn);
			return () => {
				window.removeEventListener("focus", recheckFn);
				window.removeEventListener("pageshow", restoreFn);
			};
		}),
		(removeFn) => Effect.sync(removeFn),
	);
	const signOutFx = beforeSignOutFx.pipe(
		Effect.andThen(
			Effect.tryPromise({
				try: async (signal) => {
					const result: unknown = await authLogoutFn({
						fetch: authenticatedFetchFn,
						signal,
					});
					if (result instanceof Response && !result.ok)
						throw new Error("Sign out failed.");
					signal.throwIfAborted();
					redirected = true;
					controller.abort();
					requestLoginFn({
						returnToCurrent: false,
					});
				},
				catch: (cause) => cause,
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
