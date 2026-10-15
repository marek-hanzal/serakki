import { Effect } from "effect";
import { HostedAuthError } from "../error/HostedAuthError";
import { AuthenticatedUserSchema } from "../schema/AuthenticatedUserSchema";
import type { BrowserAuth } from "../type/BrowserAuth";

/** Admission precedes product acquisition; cookies stay at the API and never enter application state. */
export const createBrowserAuthFx = Effect.fn("createBrowserAuthFx")(function* ({
	apiUrl,
	myUrl,
	fetchFn = fetch,
	readUrlFn = () => window.location.href,
	redirectFn = (url) => window.location.replace(url),
	reloadFn = () => window.location.reload(),
}: {
	readonly apiUrl: string;
	readonly myUrl: string;
	readonly fetchFn?: typeof fetch;
	readonly readUrlFn?: () => string;
	readonly redirectFn?: (url: string) => void;
	readonly reloadFn?: () => void;
}) {
	const controller = yield* Effect.acquireRelease(
		Effect.sync(() => new AbortController()),
		(controller) => Effect.sync(() => controller.abort()),
	);
	let redirected = false;
	const authenticatedFetchFn: typeof fetch = async (input, init) => {
		controller.signal.throwIfAborted();
		const response = await fetchFn(input, {
			...init,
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
				AbortSignal.timeout(15_000),
			]),
		});
		controller.signal.throwIfAborted();
		if (response.status === 401 && !redirected) {
			redirected = true;
			const login = new URL("/login/", myUrl);
			login.searchParams.set("return", readUrlFn());
			redirectFn(login.href);
		}
		return response;
	};
	const checkFx = Effect.tryPromise({
		try: async () => {
			const response = await authenticatedFetchFn(
				`${apiUrl.replace(/\/$/, "")}/auth/session`,
			);
			if (!response.ok)
				throw new HostedAuthError({
					reason: response.status === 401 ? "session" : "unavailable",
				});
			return AuthenticatedUserSchema.parse(await response.json());
		},
		catch: (cause) =>
			cause instanceof HostedAuthError
				? cause
				: new HostedAuthError({
						reason: "unavailable",
					}),
	});
	const user = yield* checkFx;
	// Restored/cross-tab documents revalidate on return, without a polling loop or duplicate runtime.
	yield* Effect.acquireRelease(
		Effect.sync(() => {
			const recheckFn = () => {
				if (!controller.signal.aborted)
					void Effect.runPromise(checkFx)
						.then((current) => {
							if (controller.signal.aborted || redirected) return;
							if (current.id === user.id && current.email === user.email) return;
							// Every product view belongs to its admitted identity. Retire requests
							// before reload can acquire the account now represented by the cookies.
							redirected = true;
							controller.abort();
							reloadFn();
						})
						.catch(() => undefined);
			};
			const restoreFn = (event: PageTransitionEvent) => {
				if (event.persisted) recheckFn();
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
	const signOutFx = Effect.tryPromise({
		try: async () => {
			const response = await authenticatedFetchFn(
				`${apiUrl.replace(/\/$/, "")}/auth/logout`,
				{
					method: "POST",
					headers: {
						"Content-Type": "application/json",
					},
					body: "{}",
				},
			);
			if (!response.ok) throw new Error("Sign out failed.");
			redirectFn(new URL("/login/", myUrl).href);
		},
		catch: () =>
			new HostedAuthError({
				reason: "unavailable",
			}),
	});
	return {
		user,
		fetchFn: authenticatedFetchFn,
		signOutFx,
	} satisfies BrowserAuth;
});
