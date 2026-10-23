import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { afterEach, vi } from "vitest";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { DocumentAccountHeader } from "~/authentication/constant/DocumentAccountHeader";
import { type HostedAuth } from "~/authentication/type/HostedAuth";
import type { ServerHost } from "~/application-backend/type/ServerHost";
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
	for (const [key, value] of Object.entries({
		DATABASE_URL: connectionString,
		SERAKKI_APP_ORIGIN: appOrigin,
		SERAKKI_AUTH_SECRET: "hosted-auth-test-secret-at-least-32-characters",
		SERAKKI_REGISTRATION_LIMIT: "250",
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
		import("~/application-backend/fx/createCloudHostFx").then(({ createCloudHostFx }) => {
			const host = Effect.runSync(createCloudHostFx);
			return {
				cloudRuntime: {
					runPromise: host.cloudHost.runPromiseFn,
					dispose: host.disposeFn,
				},
				serverHost: {
					type: "cloud",
					cloudHost: host.cloudHost,
				} satisfies ServerHost,
			};
		}),
		Promise.all([
			import("~/authentication/serverfn/authSessionFn"),
			import("~/authentication/serverfn/authLoginFn"),
			import("~/authentication/serverfn/authVerifyOtpFn"),
			import("~/authentication/serverfn/authLogoutFn"),
		]).then(([owner0, owner1, owner2, owner3]) => ({
			...owner0,
			...owner1,
			...owner2,
			...owner3,
		})),
		Promise.all([
			import("~/registration/serverfn/registrationRequestFn"),
			import("~/registration/serverfn/registrationCompleteFn"),
		]).then(([owner0, owner1]) => ({
			...owner0,
			...owner1,
		})),
		Promise.all([
			import("~/game-catalog/serverfn/gamesListFn"),
			import("~/game-catalog/serverfn/gamesReadFn"),
			import("~/game-catalog/serverfn/gamesRegisterFn"),
			import("~/game-catalog/serverfn/gamesRemoveFn"),
			import("~/game-catalog/serverfn/gamesReleaseFn"),
			import("~/game-catalog/serverfn/gamesInstallBuildFn"),
			import("~/game-catalog/serverfn/gamesRenewResourcesFn"),
		]).then(([owner0, owner1, owner2, owner3, owner4, owner5, owner6]) => ({
			...owner0,
			...owner1,
			...owner2,
			...owner3,
			...owner4,
			...owner5,
			...owner6,
		})),
		Promise.all([
			import("~/game-persistence/serverfn/savesReadFn"),
			import("~/game-persistence/serverfn/savesWriteFn"),
			import("~/game-persistence/serverfn/savesRestoreFn"),
			import("~/game-persistence/serverfn/savesListFn"),
			import("~/game-persistence/serverfn/savesClearFn"),
		]).then(([owner0, owner1, owner2, owner3, owner4]) => ({
			...owner0,
			...owner1,
			...owner2,
			...owner3,
			...owner4,
		})),
		Promise.all([
			import("~/project-authoring/serverfn/projectListFn"),
			import("~/project-authoring/serverfn/projectDeleteFn"),
		]).then(([listing, removal]) => ({
			...listing,
			...removal,
		})),
		Promise.all([
			import("~/application-backend/serverfn/preferencesAccentReadFn"),
			import("~/application-backend/serverfn/preferencesAccentWriteFn"),
			import("~/application-backend/serverfn/preferencesCheatsReadFn"),
			import("~/application-backend/serverfn/preferencesCheatsWriteFn"),
			import("~/application-backend/serverfn/preferencesSoundReadFn"),
			import("~/application-backend/serverfn/preferencesSoundWriteFn"),
			import("~/application-backend/serverfn/preferencesLastPlayedReadFn"),
			import("~/application-backend/serverfn/preferencesLastPlayedWriteFn"),
		]).then(([owner0, owner1, owner2, owner3, owner4, owner5, owner6, owner7]) => ({
			...owner0,
			...owner1,
			...owner2,
			...owner3,
			...owner4,
			...owner5,
			...owner6,
			...owner7,
		})),
		Promise.all([
			import("~/application-backend/serverfn/clientOpenFn"),
			import("~/application-backend/serverfn/clientCloseFn"),
		]).then(([owner0, owner1]) => ({
			...owner0,
			...owner1,
		})),
		Promise.all([
			import("~/stripe/serverfn/stripeCheckoutFn"),
			Promise.all([
				import("~/entitlement/serverfn/requireStudioFn"),
				import("~/entitlement/serverfn/readEntitlementsFn"),
				import("~/entitlement/serverfn/syncEntitlementsFn"),
			]).then(([owner0, owner1, owner2]) => ({
				...owner0,
				...owner1,
				...owner2,
			})),
		]).then(([stripe, entitlements]) => ({
			...stripe,
			...entitlements,
		})),
		import("~/@routes/health"),
	]);
	runtimes.push(runtime.cloudRuntime);
	if (mockUserAdmission)
		vi.spyOn(
			await import("~/application-backend/fx/admitCloudUserRequestFx"),
			"admitCloudUserRequestFx",
		).mockReturnValue(Effect.void);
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
					verified: false,
					count: 0,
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
		invokeServerFunctionTestFn(serverFnFn, request, data, runtime.serverHost);
	const invokeRouteFn = (route: unknown, request: Request) =>
		invokeServerRouteTestFn(route, request, runtime.serverHost);
	const healthFn = () =>
		invokeServerRouteTestFn(health.Route, new Request(`${appOrigin}/health`));

	return {
		state,
		user,
		authRequestFn,
		sessionFn,
		requestFn,
		invokeFn,
		invokeRouteFn,
		serverHost: runtime.serverHost,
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
