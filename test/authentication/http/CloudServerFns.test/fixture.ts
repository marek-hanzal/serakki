import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { afterEach, vi } from "vitest";
import {
	NEON_AUTH_SESSION_CHALLENGE_COOKIE_NAME,
	NEON_AUTH_SESSION_COOKIE_NAME,
} from "@neondatabase/auth/server";
import {
	invokeServerFunctionTestFn,
	invokeServerRouteTestFn,
} from "~test/application-backend/serverfn/mockStartServerFunctions";

export const appOrigin = "https://dev.serakki.test";
export const authBaseUrl = "https://managed.neon.test/app/auth";
export const sessionCookie = `${NEON_AUTH_SESSION_COOKIE_NAME}=verified-session`;
export const challengeCookie = `${NEON_AUTH_SESSION_CHALLENGE_COOKIE_NAME}=challenge`;
const runtimes: {
	readonly dispose: () => Promise<void>;
}[] = [];

afterEach(async () => {
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
});

/** Start declarations use the shared test harness; Layers, Neon SDK and domain operations are real. */
export const createCloudFixtureFn = async ({
	connectionString = "",
	user = randomUUID(),
	catalog = [],
	authConfigured = true,
	sessionCookies = [],
	mockUserAdmission = false,
	registrationRegistered,
}: {
	readonly connectionString?: string;
	readonly user?: string;
	readonly catalog?: unknown;
	readonly authConfigured?: boolean;
	readonly sessionCookies?: readonly string[];
	/** Domain-focused unit scenarios may replace admission; DB integration leaves it real. */
	readonly mockUserAdmission?: boolean;
	/** Navigation scenarios replace only the completed-account lookup; DB suites keep it real. */
	readonly registrationRegistered?: boolean;
} = {}) => {
	vi.resetModules();
	vi.doUnmock("~/application-backend/fx/admitCloudUserRequestFx");
	if (mockUserAdmission)
		vi.doMock("~/application-backend/fx/admitCloudUserRequestFx", () => ({
			admitCloudUserRequestFx: () => Effect.void,
		}));
	for (const [key, value] of Object.entries({
		DATABASE_URL: connectionString,
		SERAKKI_APP_ORIGIN: appOrigin,
		NEON_AUTH_BASE_URL: authConfigured ? authBaseUrl : "",
		SERAKKI_AUTH_SECRET: "hosted-auth-test-secret-at-least-32-characters",
		SERAKKI_CATALOG_STORAGE: JSON.stringify(catalog),
	}))
		vi.stubEnv(key, value);
	const state: {
		mode: "valid" | "none" | "expired" | "unverified" | "unavailable" | "mismatch";
		user: string;
		sendStatus: number;
		sendFailure: boolean;
		sendCookies: readonly string[];
		receipt: string | undefined;
	} = {
		mode: "valid",
		user,
		sendStatus: 200,
		sendFailure: false,
		sendCookies: [],
		receipt: undefined,
	};
	const upstreamFn = vi.fn<typeof fetch>(async (input, init) => {
		const url = new URL(input instanceof Request ? input.url : input.toString());
		if (!url.href.startsWith(authBaseUrl)) throw new Error("Unexpected managed Auth request.");
		if (url.pathname.endsWith("sign-in/magic-link")) {
			if (state.sendFailure) throw new TypeError("Managed Auth unavailable.");
			const headers = new Headers();
			for (const cookie of state.sendCookies) headers.append("Set-Cookie", cookie);
			return Response.json(
				{
					status: true,
				},
				{
					status: state.sendStatus,
					headers,
				},
			);
		}
		if (url.pathname.endsWith("sign-out")) {
			state.mode = "none";
			return Response.json(null, {
				headers: {
					"Set-Cookie": `${NEON_AUTH_SESSION_COOKIE_NAME}=; Max-Age=0; Path=/; HttpOnly; Secure`,
				},
			});
		}
		if (state.mode === "unavailable")
			return new Response(null, {
				status: 503,
			});
		const cookie = new Headers(init?.headers).get("cookie") ?? "";
		const exchange = url.searchParams.get("neon_auth_session_verifier") === "valid-verifier";
		if (state.mode === "none" || (!exchange && !cookie.includes(sessionCookie)))
			return Response.json(null);
		if (url.searchParams.has("neon_auth_session_verifier") && !exchange)
			return new Response(null, {
				status: 401,
			});
		const headers = new Headers();
		for (const cookie of exchange
			? [
					`${sessionCookie}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned`,
				]
			: sessionCookies)
			headers.append("Set-Cookie", cookie);
		return Response.json(
			{
				user: {
					id: state.user,
					email: "player@example.test",
					emailVerified: state.mode !== "unverified",
					role: "admin",
					createdAt: "2026-01-01T00:00:00.000Z",
					updatedAt: "2026-01-01T00:00:00.000Z",
				},
				session: {
					id: "session",
					token: "never-return-to-browser",
					createdAt: "2026-01-01T00:00:00.000Z",
					updatedAt: "2026-01-01T00:00:00.000Z",
					userId: state.mode === "mismatch" ? "other" : state.user,
					expiresAt:
						state.mode === "expired"
							? "2020-01-01T00:00:00.000Z"
							: "2099-01-01T00:00:00.000Z",
				},
			},
			{
				headers,
			},
		);
	});
	vi.stubGlobal("fetch", upstreamFn);
	const [
		runtime,
		auth,
		registration,
		game,
		saves,
		projects,
		preferences,
		clients,
		catalogFns,
		authCallback,
		registrationCallback,
		health,
	] = await Promise.all([
		import("~/application-backend/layer/CloudLayer"),
		import("~/authentication/serverfn/AuthServerFns"),
		import("~/registration/serverfn/RegistrationServerFns"),
		import("~/game-catalog/serverfn/GameServerFns"),
		import("~/game-persistence/serverfn/SaveServerFns"),
		import("~/project-authoring/serverfn/ProjectDataServerFns"),
		import("~/application-backend/serverfn/PreferenceServerFns"),
		import("~/application-backend/serverfn/ClientServerFns"),
		import("~/pack-catalog/serverfn/PackCatalogServerFns"),
		import("~/@routes/api/auth/callback"),
		import("~/@routes/api/registration/callback"),
		import("~/@routes/health"),
	]);
	runtimes.push(runtime.cloudRuntime);
	if (registrationRegistered !== undefined) {
		const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
		const cloud = await runtime.cloudRuntime.runPromise(CloudBackend);
		vi.spyOn(cloud.database.getExecutor(), "executeQuery").mockResolvedValue({
			rows: [
				{
					found: registrationRegistered,
				},
			],
		});
	}
	const requestFn = (
		method = "POST",
		origin: string | undefined = appOrigin,
		signal?: AbortSignal,
	) =>
		new Request(`${appOrigin}/__server-function`, {
			method,
			headers: {
				...(origin === undefined
					? {}
					: {
							Origin: origin,
						}),
				Cookie: `${sessionCookie}; __Secure-serakki.registration=${state.receipt ?? ""}`,
			},
			signal,
		});
	const invokeFn = (serverFnFn: unknown, data?: unknown, request = requestFn()) =>
		invokeServerFunctionTestFn(serverFnFn, request, data);
	const authCallbackFn = (request: Request) =>
		invokeServerRouteTestFn(authCallback.Route, request);
	const registrationCallbackFn = (request: Request) =>
		invokeServerRouteTestFn(registrationCallback.Route, request);
	const healthFn = () =>
		invokeServerRouteTestFn(health.Route, new Request(`${appOrigin}/health`));

	return {
		state,
		user,
		upstreamFn,
		requestFn,
		invokeFn,
		auth,
		registration,
		game,
		saves,
		projects,
		preferences,
		clients,
		catalogFns,
		authCallbackFn,
		registrationCallbackFn,
		healthFn,
		runtime: runtime.cloudRuntime,
	};
};
