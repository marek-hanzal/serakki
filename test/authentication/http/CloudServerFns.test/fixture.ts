import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { afterEach, vi } from "vitest";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { DocumentAccountHeader } from "~/authentication/constant/DocumentAccountHeader";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import {
	invokeServerFunctionTestFn,
	invokeServerRouteTestFn,
} from "~test/application-backend/serverfn/mockStartServerFunctions";

export const appOrigin = "https://dev.serakki.test";
export const sessionCookie = "__Secure-serakki.session_token=verified-session";
const runtimes: {
	readonly dispose: () => Promise<void>;
}[] = [];

afterEach(async () => {
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
});

/** Start declarations, middleware and domain operations are real; session admission is injected. */
export const createCloudFixtureFn = async ({
	connectionString = "",
	user = randomUUID(),
	catalog = [],
	authConfigured = true,
	sessionCookies = [],
	mockUserAdmission = false,
	registrationRegistered,
	features,
}: {
	readonly features?: readonly string[];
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
	} = {
		mode: "valid",
		user,
		sendStatus: 200,
		sendFailure: false,
		sendCookies: [],
	};
	const sessionFn = vi.fn<HostedAuth["readSessionFx"]>((request) =>
		Effect.suspend(() => {
			if (state.mode === "unavailable")
				return Effect.fail(
					new HostedAuthError({
						reason: "unavailable",
					}),
				);
			if (state.mode !== "valid" || !request.headers.get("cookie")?.includes(sessionCookie))
				return Effect.fail(
					new HostedAuthError({
						reason: "session",
					}),
				);
			return Effect.succeed({
				user: {
					id: state.user,
					email: "player@example.test",
				},
				cookies: sessionCookies,
			});
		}),
	);
	const authRequestFn = vi.fn<HostedAuth["requestFx"]>((path) =>
		Effect.suspend(() => {
			if (path === "sign-out") {
				state.mode = "none";
				return Effect.succeed(
					Response.json(null, {
						headers: {
							"Set-Cookie":
								"__Secure-serakki.session_token=; Max-Age=0; Path=/; HttpOnly; Secure",
						},
					}),
				);
			}
			if (path !== "email-otp/send-verification-otp" && path !== "sign-in/email-otp")
				throw new Error("Unexpected Auth capability request.");
			if (state.sendFailure)
				return Effect.fail(
					new HostedAuthError({
						reason: "unavailable",
					}),
				);
			const headers = new Headers();
			for (const cookie of state.sendCookies) headers.append("Set-Cookie", cookie);
			return Effect.succeed(
				Response.json(
					{
						...(path === "sign-in/email-otp"
							? {
									token: "private-session-token",
									user: {
										id: state.user,
									},
								}
							: {
									status: true,
								}),
					},
					{
						status: state.sendStatus,
						headers,
					},
				),
			);
		}),
	);
	vi.doMock("~/authentication/fx/createHostedAuthFx", () => ({
		createHostedAuthFx: () =>
			Effect.succeed({
				configured: authConfigured,
				requestFx: authRequestFn,
				readSessionFx: sessionFn,
			} satisfies HostedAuth),
	}));
	const [
		runtime,
		auth,
		registration,
		game,
		saves,
		projects,
		preferences,
		clients,
		stripe,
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
		Promise.all([
			import("~/stripe/serverfn/StripeServerFns"),
			import("~/entitlement/serverfn/EntitlementServerFns"),
		]).then(([stripe, entitlements]) => ({
			...stripe,
			...entitlements,
		})),
		import("~/@routes/health"),
	]);
	runtimes.push(runtime.cloudRuntime);
	if (features !== undefined) {
		const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
		const cloud = await runtime.cloudRuntime.runPromise(CloudBackend);
		vi.spyOn(cloud, "readEntitlementsFx").mockImplementation(() =>
			Effect.succeed(
				features.map((feature) => ({
					product: "prod_fixture",
					code: "fixture",
					feature,
				})),
			),
		);
	}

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
				Cookie: sessionCookie,
				[DocumentAccountHeader]: encodeURIComponent(JSON.stringify(state.user)),
			},
			signal,
		});
	const invokeFn = (serverFnFn: unknown, data?: unknown, request = requestFn()) =>
		invokeServerFunctionTestFn(serverFnFn, request, data);
	const healthFn = () =>
		invokeServerRouteTestFn(health.Route, new Request(`${appOrigin}/health`));

	return {
		state,
		user,
		authRequestFn,
		sessionFn,
		requestFn,
		invokeFn,
		auth,
		registration,
		game,
		saves,
		projects,
		preferences,
		clients,
		stripe,
		healthFn,
		runtime: runtime.cloudRuntime,
	};
};
