import { Clock, Effect, Exit, Scope } from "effect";
import { vi } from "vitest";
import { createCloudFixtureFn, appOrigin, sessionCookie } from "../CloudServerFns.test/fixture";
import { fetchServerFunctionTestFn } from "~test/application-backend/serverfn/mockStartServerFunctions";

/** Real BrowserAuth, Start declarations, account middleware, signer and filesystem; only transport/session are synthetic. */
export const createBrowserAccountFixtureFn = async (user = "account-A") => {
	vi.stubEnv("SERAKKI_USER_DATA_ORIGIN", "https://private.example.test");
	vi.stubEnv("SERAKKI_USER_DATA_KEY", "synthetic-cdn-key");
	vi.stubEnv(
		"SERAKKI_USER_DATA_STORAGE",
		JSON.stringify({
			endpoint: "https://storage.example.test",
			region: "de",
			bucket: "users",
			accessKeyId: "synthetic",
			secretAccessKey: "synthetic",
		}),
	);
	const cloud = await createCloudFixtureFn({
		user,
		mockUserAdmission: true,
		features: [
			"serakki",
			"studio",
		],
		sessionCookies: [
			"renewed=session; Path=/; HttpOnly; Secure",
		],
	});
	const admission = await import("~/application-backend/fx/admitCloudUserRequestFx");
	const budgetFx = vi.spyOn(admission, "admitCloudUserRequestFx");
	const { Route: accountRoute } = await import("~/@routes/api/my");
	const { Route } = await import("~/@routes/api/my/files");
	const { Route: storageRoute } = await import("~/@routes/api/my/storage");
	// Exercise the real inherited account middleware without loading unrelated UI routes.
	Route.options.getParentRoute = () => accountRoute;
	storageRoute.options.getParentRoute = () => accountRoute;
	const { UserDataFileSigner } = await import("~/user-data/service/UserDataFileSigner");
	const signer = await cloud.runtime.runPromise(UserDataFileSigner);
	const signFx = vi.spyOn(signer, "signFx");
	const { UserDataCdn } = await import("~/user-data/service/UserDataCdn");
	const cdn = await cloud.runtime.runPromise(UserDataCdn);
	const mediaGrantFx = vi.spyOn(cdn, "issueAccessFx");
	const { createBrowserAuthFx } = await import("~/authentication/fx/createBrowserAuthFx");
	const { createRemoteFileSystemFx } = await import(
		"~/remote-filesystem/fx/createRemoteFileSystemFx"
	);
	const scope = Scope.makeUnsafe();
	const reloadFn = vi.fn();
	const requestLoginFn = vi.fn();
	let holdSession = false;
	let releaseSessionFn: (() => void) | undefined;
	const sessionStartedFn = vi.fn();
	const requests: Request[] = [];
	const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
		const request = new Request(
			input instanceof Request ? input : new URL(String(input), appOrigin),
			init,
		);
		const headers = new Headers(request.headers);
		headers.set("origin", appOrigin);
		headers.set("cookie", sessionCookie);
		const incoming = new Request(request, {
			headers,
		});
		requests.push(incoming);
		if (new URL(incoming.url).pathname === "/api/my/files")
			return cloud.invokeRouteFn(Route, incoming);
		if (new URL(incoming.url).pathname === "/api/my/storage")
			return cloud.invokeRouteFn(storageRoute, incoming);
		if (holdSession) {
			holdSession = false;
			sessionStartedFn();
			await new Promise<void>((resolveFn) => {
				releaseSessionFn = resolveFn;
			});
		}
		return fetchServerFunctionTestFn(incoming, cloud.serverHost);
	});
	const auth = await Effect.runPromise(
		createBrowserAuthFx({
			fetchFn,
			reloadFn,
			requestLoginFn,
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	const puts: {
		readonly path: string;
		readonly bytes: Uint8Array;
	}[] = [];
	const dataFetchFn = vi.fn<typeof fetch>(async (input, init) => {
		if (init?.method === "PUT")
			puts.push({
				path: new URL(String(input)).pathname,
				bytes: new Uint8Array(await new Response(init.body).arrayBuffer()),
			});
		return new Response(null);
	});
	let now = Date.now();
	const parentClock = Effect.runSync(Clock.Clock);
	const clock: Clock.Clock = {
		currentTimeMillis: Effect.sync(() => now),
		currentTimeMillisUnsafe: () => now,
		currentTimeNanos: parentClock.currentTimeNanos,
		currentTimeNanosUnsafe: () => parentClock.currentTimeNanosUnsafe(),
		monotonicTimeNanos: parentClock.monotonicTimeNanos,
		monotonicTimeNanosUnsafe: () => parentClock.monotonicTimeNanosUnsafe(),
		sleep: (duration) => parentClock.sleep(duration),
	};
	const files = await Effect.runPromise(
		createRemoteFileSystemFx(
			{
				baseUrl: `${appOrigin}/api`,
				clientId: "document-A",
				fetchFn: auth.fetchFn,
				readyFx: Effect.suspend(() =>
					auth.isRevokedFn() ? Effect.fail(new Error("Retired document")) : Effect.void,
				),
				subscribeSessionReplacedFn: () => () => {},
			},
			dataFetchFn,
			auth.user.id,
		).pipe(Effect.provideService(Clock.Clock, clock)),
	);
	// Each scenario starts after the initial session bootstrap has spent its admission.
	budgetFx.mockClear();
	return {
		cloud,
		auth,
		files,
		signFx,
		mediaGrantFx,
		puts,
		reloadFn,
		requestLoginFn,
		fetchFn,
		dataFetchFn,
		requests,
		budgetFx,
		Route,
		sessionStartedFn,
		advanceClockFn: (duration: number) => {
			now += duration;
		},
		holdSessionFn: () => {
			holdSession = true;
		},
		releaseSessionFn: () => releaseSessionFn?.(),
		closeFn: async () => {
			releaseSessionFn?.();
			await Effect.runPromise(Scope.close(scope, Exit.void));
		},
	};
};
