import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { Pool } from "pg";
import { afterEach, expect, it, vi } from "vitest";
import { installLocalBackendFx } from "~/application-backend/fx/installLocalBackendFx";
import type { ServerRequestContext } from "~/application-backend/type/ServerRequestContext";
import type { ServerHost } from "~/application-backend/type/ServerHost";
import {
	invokeServerFunctionTestFn,
	invokeServerRouteTestFn,
} from "~test/application-backend/serverfn/mockStartServerFunctions";
import { createCloudFixtureFn } from "~test/authentication/http/CloudServerFns.test/fixture";
import { createApplicationApiTestHarnessFx } from "~test/application-backend/fx/createApplicationApiFx.test/createApplicationApiTestHarnessFx";
import {
	createMcpHarness,
	cleanupMcpHarnesses,
} from "~test/authoring-mcp/http/support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("lends no cloud capabilities throughout native startup, operation and retirement", async () => {
	const connectFn = vi
		.spyOn(Pool.prototype, "connect")
		.mockRejectedValue(new Error("Synthetic database outage"));
	const fixture = await createCloudFixtureFn();
	const { authLoginFn } = await import("~/authentication/serverfn/authLoginFn");
	const { authSessionFn } = await import("~/authentication/serverfn/authSessionFn");
	const { ownership, repository } = await createMcpHarness();
	const api = Effect.runSync(
		createApplicationApiTestHarnessFx(ownership, {
			type: "ready",
			repository,
		}),
	);
	const { Route: accountRoute } = await import("~/@routes/api/my");
	const [registration, catalog, webhook, storage, health] = await Promise.all([
		import("~/@routes/api/registration"),
		import("~/@routes/api/catalog/refresh"),
		import("~/@routes/api/stripe/webhook"),
		import("~/@routes/api/my/storage"),
		import("~/@routes/api/health"),
	]);
	storage.Route.options.getParentRoute = () => accountRoute;
	const createHostFn = vi.fn(() => ({
		cloudHost: fixture.serverHost.cloudHost,
		disposeFn: async () => {},
	}));
	vi.doMock("~/application-backend/fx/createCloudHostFx", () => ({
		createCloudHostFx: Effect.sync(createHostFn),
	}));
	const acquireAuthFn = vi.spyOn(
		await import("~/authentication/fx/createHostedAuthFx"),
		"createHostedAuthFx",
	);
	const runCloudFn = vi.spyOn(fixture.serverHost.cloudHost, "runPromiseFn");
	const start = await import("@tanstack/react-start/server");
	const hosts: (ServerHost | undefined)[] = [];
	vi.doMock("@tanstack/react-start/server", () => ({
		...start,
		defaultStreamHandler: vi.fn(),
		createStartHandler:
			() =>
			async (
				request: Request,
				options?: {
					context?: ServerRequestContext;
				},
			) => {
				const host = options?.context?.serverHost;
				hosts.push(host);
				const path = new URL(request.url).pathname;
				if (path === "/auth/login" || path === "/auth/session")
					return invokeServerFunctionTestFn(
						path === "/auth/login" ? authLoginFn : authSessionFn,
						request,
						undefined,
						host,
					);
				const route = new Map<string, unknown>([
					[
						"/api/registration",
						registration.Route,
					],
					[
						"/api/catalog/refresh",
						catalog.Route,
					],
					[
						"/api/stripe/webhook",
						webhook.Route,
					],
					[
						"/api/my/storage",
						storage.Route,
					],
					[
						"/api/health",
						health.Route,
					],
				]).get(path);
				return route === undefined
					? api.fetch(request)
					: invokeServerRouteTestFn(route, request, host);
			},
	}));
	const { default: app } = await import("~/server");
	let retireFn = () => {};
	try {
		for (const local of [
			undefined,
			api.backend,
			undefined,
		]) {
			retireFn();
			retireFn =
				local === undefined ? () => {} : Effect.runSync(installLocalBackendFx(local));
			const options = {
				context: {
					serverHost: {
						type: "local",
						local,
					},
				},
			} as const;
			expect(
				(await app.fetch(new Request("http://localhost/api/health"), options)).status,
			).toBe(200);
			for (const [path, method] of [
				[
					"/api/registration",
					"GET",
				],
				[
					"/api/catalog/refresh",
					"POST",
				],
				[
					"/api/stripe/webhook",
					"POST",
				],
				[
					"/api/my/storage",
					"GET",
				],
				[
					"/auth/login",
					"POST",
				],
				[
					"/auth/session",
					"GET",
				],
			]) {
				const response = await app.fetch(
					new Request(`http://localhost${path}`, {
						method,
					}),
					options,
				);
				expect(response.status).toBe(404);
				expect(response.headers.get("cache-control")).toBe("no-store");
			}
			if (local !== undefined) {
				expect(
					(
						await app.fetch(
							new Request("http://localhost/api/client/open", {
								method: "POST",
								headers: {
									"x-serakki-client": crypto.randomUUID(),
								},
							}),
							options,
						)
					).status,
				).toBe(200);
				const media = new URL("http://localhost/api/media/studio");
				media.search = new URLSearchParams({
					projectId: JSON.stringify("missing"),
					resourceUid: JSON.stringify("missing"),
					version: "1",
				}).toString();
				expect((await app.fetch(new Request(media), options)).status).toBe(404);
			}
		}
		expect(hosts.every((host) => host?.type === "local" && !("cloudHost" in host))).toBe(true);
		expect(createHostFn).not.toHaveBeenCalled();
		expect(acquireAuthFn).not.toHaveBeenCalled();
		expect(runCloudFn).not.toHaveBeenCalled();
		expect(fixture.sessionFn).not.toHaveBeenCalled();
		expect(fixture.authRequestFn).not.toHaveBeenCalled();
		expect(connectFn).not.toHaveBeenCalled();
		const available = await app.fetch(
			new Request("https://dev.serakki.test/api/registration"),
			{
				context: undefined,
			},
		);
		expect(available.status).toBe(200);
		expect(await available.json()).toEqual({
			status: "unavailable",
		});
		expect(createHostFn).toHaveBeenCalledOnce();
		expect(acquireAuthFn).toHaveBeenCalledOnce();
		expect(connectFn).toHaveBeenCalledOnce();
	} finally {
		retireFn();
		api.backend.clients.closeFn();
	}
});
