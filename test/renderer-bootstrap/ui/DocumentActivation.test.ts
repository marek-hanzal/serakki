// @vitest-environment jsdom
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { createMemoryHistory } from "@tanstack/react-router";
import { Cause, Deferred, Effect, Exit, Layer, ManagedRuntime, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { RootContext } from "~/application-shell/context/RootContext";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import { GameEngineResourceLayer } from "~/installed-game/layer/GameEngineResourceLayer";
import type { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";

const probes = vi.hoisted<{
	cloudFx?: RootContext["cloudActivationFx"];
	desktopFx?: RootContext["desktopActivationFx"];
	studioDemoFx?: RootContext["studioDemoActivationFx"];
	installed: boolean;
	authFx?: Effect.Effect<BrowserAuth, unknown>;
	preferencesFx?: Effect.Effect<void>;
	authCreateFn?: typeof import("~/authentication/fx/createBrowserAuthFx").createBrowserAuthFx;
	repository?: ProjectRepository.Service;
	gameRuntime?: ManagedRuntime.ManagedRuntime<GameEngineResourceFx, never>;
	retireRoutesFx?: Effect.Effect<void>;
	requestLoginFn?: (props: { readonly returnToCurrent: boolean }) => void;
	cloudFn: ReturnType<typeof vi.fn<() => void>>;
	desktopFn: ReturnType<typeof vi.fn<() => void>>;
	studioDemoFn: ReturnType<typeof vi.fn<() => void>>;
	installFn: ReturnType<typeof vi.fn<() => void>>;
}>(() => ({
	installed: false,
	cloudFn: vi.fn(),
	desktopFn: vi.fn(),
	studioDemoFn: vi.fn(),
	installFn: vi.fn(),
}));
vi.mock("~/entitlement/serverfn/readEntitlementsFn", () => ({
	readEntitlementsFn: async () =>
		[
			"studio",
			"serakki",
		].map((feature) => ({
			product: "exact-product",
			code: "fixture",
			feature,
		})),
}));
vi.mock("~/purchase-contract/serverfn/readPendingPurchaseContractsFn", () => ({
	readPendingPurchaseContractsFn: async () => [],
}));

vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "",
}));
vi.mock("~/site-playground/fn/readWebsiteResourceUrlFn", () => ({
	readWebsiteResourceUrlFn: () => "",
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));
vi.mock("~/site-home/ui/Home", () => ({
	Home: () => null,
}));
vi.mock("~/registration/ui/Registration", () => ({
	Registration: () => null,
}));
vi.mock("~/renderer-bootstrap/fx/activateCloudDocumentFx", () => ({
	activateCloudDocumentFx: () => {
		probes.cloudFn();
		return probes.cloudFx ?? Effect.die("Cloud activation fixture missing.");
	},
}));
vi.mock("~/renderer-bootstrap/fx/activateDesktopDocumentFx", () => ({
	activateDesktopDocumentFx: () => {
		probes.desktopFn();
		return probes.desktopFx ?? Effect.die("Desktop activation fixture missing.");
	},
}));
vi.mock("~/renderer-bootstrap/fx/activateStudioDemoDocumentFx", () => ({
	activateStudioDemoDocumentFx: () => {
		probes.studioDemoFn();
		return probes.studioDemoFx ?? Effect.die("Demo activation fixture missing.");
	},
}));
vi.mock("~/cloud-game/fx/bootstrapHostedGameFx", () => ({
	bootstrapHostedGameFx: () => probes.preferencesFx ?? Effect.void,
}));
vi.mock("~/application-runtime/fx/bootstrapRendererLifecycleFx", () => ({
	bootstrapRendererLifecycleFx: () => Effect.void,
}));
vi.mock("~/authentication/serverfn/authSessionFn", () => ({
	authSessionFn: async ({ fetch: fetchFn }: { fetch: typeof fetch }) => {
		const response = await fetchFn("/_serverFn/auth-session");
		return response.ok ? response.json() : response;
	},
}));

vi.mock("~/authentication/serverfn/authLogoutFn", () => ({
	authLogoutFn: async ({ fetch: fetchFn }: { fetch: typeof fetch }) =>
		fetchFn("/_serverFn/auth-logout"),
}));
vi.mock("~/authentication/fx/createBrowserAuthFx", () => ({
	createBrowserAuthFx: (
		props: Parameters<
			typeof import("~/authentication/fx/createBrowserAuthFx").createBrowserAuthFx
		>[0],
	) => {
		probes.requestLoginFn = props.requestLoginFn;
		return probes.authCreateFn?.(props) ?? probes.authFx ?? Effect.die("Auth fixture missing.");
	},
}));
vi.mock("~/cloud-runtime/layer/CloudRendererLayer", () => ({
	CloudRendererLayer: () => Layer.empty,
}));

vi.mock("~/application-shell/fx/createDocumentRouteSessionFx", () => ({
	createDocumentRouteSessionFx: ({ context }: { readonly context: RootContext }) =>
		Effect.addFinalizer(() => probes.retireRoutesFx ?? Effect.void).pipe(
			Effect.as(context.rendererRuntime),
		),
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		isInstalledFn: () => probes.installed,
		retireCommandsFx: Effect.void,
		installFx: () => {
			probes.installFn();
			probes.installed = true;
			return Effect.void;
		},
		runPromise: (
			effect: Effect.Effect<unknown, unknown, ProjectRepository | GameEngineResourceFx>,
			options?: Effect.RunOptions,
		) => {
			const repository = probes.repository;
			const runtime = probes.gameRuntime;
			if (repository === undefined || runtime === undefined)
				throw new Error("Missing document capability fixture.");
			return runtime.runPromise(
				effect.pipe(Effect.provideService(ProjectRepository, repository)),
				options,
			);
		},
		runSync: Effect.runSync,
		runPromiseExit: (
			effect: Effect.Effect<unknown, unknown, ProjectRepository | GameEngineResourceFx>,
			options?: Effect.RunOptions,
		) => {
			const repository = probes.repository;
			const runtime = probes.gameRuntime;
			if (repository === undefined || runtime === undefined)
				throw new Error("Missing document capability fixture.");
			return runtime.runPromiseExit(
				effect.pipe(Effect.provideService(ProjectRepository, repository)),
				options,
			);
		},
	},
}));

const auth: BrowserAuth = {
	user: {
		id: "exact-user",
		email: "player@example.test",
	},
	fetchFn: fetch,
	isRevokedFn: () => false,
	signOutFx: Effect.void,
};
beforeEach(() => {
	probes.requestLoginFn = undefined;
	probes.installed = false;
	probes.authCreateFn = undefined;
	probes.preferencesFx = undefined;
	probes.retireRoutesFx = undefined;
	probes.repository = Effect.runSync(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	probes.gameRuntime = ManagedRuntime.make(
		GameEngineResourceLayer({
			createResourceFx: () => Effect.die("Document activation must not acquire a Game."),
			clearSaveFx: () => Effect.die("Document activation must not clear saves."),
		}),
	);
});
afterEach(async () => {
	await probes.gameRuntime?.dispose();
});

it.each([
	"cloud",
	"desktop",
	"studio-demo",
] as const)(
	"retains the document-owned %s activation when a route waiter aborts, then reentry joins the same host",
	async (host) => {
		const scope = Scope.makeUnsafe();
		const started = Deferred.makeUnsafe<void>();
		const ready = Deferred.makeUnsafe<void>();
		const retiredFn = vi.fn();
		const output = {
			cloudAuth: auth,
			cloudPreferencesFx: Effect.void,
			demoProjectId: "cloud.project",
			rendererRuntime: RendererRuntime,
		};
		const activationFx = Effect.acquireRelease(Effect.void, () => Effect.sync(retiredFn)).pipe(
			Effect.andThen(Deferred.succeed(started, undefined)),
			Effect.andThen(Deferred.await(ready)),
			Effect.as(output),
			Effect.provideService(Scope.Scope, scope),
		);
		probes.cloudFx = activationFx;
		probes.desktopFx = activationFx;
		probes.studioDemoFx = activationFx;
		const router = Effect.runSync(
			createSerakkiRouterFx({
				pendingComponent: LoadingScreen,
				rendererRuntime: RendererRuntime,
				documentScope: scope,
			}),
		);
		const operationFx = {
			cloud: router.options.context.cloudActivationFx,
			desktop: router.options.context.desktopActivationFx,
			"studio-demo": router.options.context.studioDemoActivationFx,
		}[host];
		const controller = new AbortController();
		try {
			const first = Effect.runPromiseExit(operationFx, {
				signal: controller.signal,
			});
			await Effect.runPromise(Deferred.await(started));
			controller.abort();
			expect(Exit.isFailure(await first)).toBe(true);
			expect(retiredFn).not.toHaveBeenCalled();
			const second = Effect.runPromise(operationFx);
			Effect.runSync(Deferred.succeed(ready, undefined));
			expect(await second).toBe(output);
			expect(await Effect.runPromise(operationFx)).toBe(output);
			expect(
				{
					cloud: probes.cloudFn,
					desktop: probes.desktopFn,
					"studio-demo": probes.studioDemoFn,
				}[host],
			).toHaveBeenCalledOnce();
		} finally {
			await Effect.runPromise(Scope.close(scope, Exit.void));
			router.history.destroy();
		}
		expect(retiredFn).toHaveBeenCalledOnce();
	},
);

it("document retirement interrupts pending activation and never installs its late host", async () => {
	const scope = Scope.makeUnsafe();
	const started = Deferred.makeUnsafe<void>();
	const interruptedFn = vi.fn();
	const installFn = vi.fn();
	let completeFn: (() => void) | undefined;
	probes.cloudFx = Deferred.succeed(started, undefined).pipe(
		Effect.andThen(
			Effect.promise(
				() =>
					new Promise<void>((resolveFn) => {
						completeFn = resolveFn;
					}),
			),
		),
		Effect.andThen(Effect.sync(installFn)),
		Effect.as({
			cloudAuth: auth,
			cloudPreferencesFx: Effect.void,
			rendererRuntime: RendererRuntime,
		}),
		Effect.onInterrupt(() => Effect.sync(interruptedFn)),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			documentScope: scope,
		}),
	);
	const waiting = Effect.runPromiseExit(router.options.context.cloudActivationFx);
	await Effect.runPromise(Deferred.await(started));
	await Effect.runPromise(Scope.close(scope, Exit.void));
	expect(Exit.isFailure(await waiting)).toBe(true);
	completeFn?.();
	await Promise.resolve();
	expect(interruptedFn).toHaveBeenCalledOnce();
	expect(installFn).not.toHaveBeenCalled();
	router.history.destroy();
});

it.each([
	{
		pathname: "/my/serakki/home",
		routeId: "/my/serakki/home",
	},
	{
		pathname: "/my/game/cloud-game/board",
		routeId: "/my/game/$packageId",
	},
	{
		pathname: "/my/studio/home/items/list",
		routeId: "/my/studio/$projectId",
	},
] as const)("awaits lazy preferences before loading $routeId", async ({ pathname, routeId }) => {
	const scope = Scope.makeUnsafe();
	const started = Deferred.makeUnsafe<void>();
	const ready = Deferred.makeUnsafe<void>();
	const readFn = vi.fn();
	probes.authFx = Effect.succeed(auth);
	probes.preferencesFx = Effect.sync(readFn).pipe(
		Effect.andThen(Deferred.succeed(started, undefined)),
		Effect.andThen(Deferred.await(ready)),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			documentScope: scope,
		}),
	);
	const { activateCloudDocumentFx } = await vi.importActual<
		typeof import("~/renderer-bootstrap/fx/activateCloudDocumentFx")
	>("~/renderer-bootstrap/fx/activateCloudDocumentFx");
	probes.cloudFx = activateCloudDocumentFx({
		context: router.options.context,
		router,
	});
	const childFn = vi.fn();
	const loader = router.routesById[routeId].options.loader;
	router.routesById[routeId].options.loader = childFn;
	router.update({
		context: router.options.context,
		history: createMemoryHistory({
			initialEntries: [
				"/my/profile",
			],
		}),
	});
	try {
		await router.load();
		expect(readFn).not.toHaveBeenCalled();
		if (routeId === "/my/studio/$projectId") {
			const home = router.routesById["/my/studio/home"];
			const homeLoader = home.options.loader;
			home.options.loader = vi.fn(async () => undefined);
			try {
				router.history.replace("/my/studio");
				await router.load();
				expect(router.state.location.pathname).toBe("/my/studio/home");
				expect(readFn).not.toHaveBeenCalled();
			} finally {
				home.options.loader = homeLoader;
			}
		}
		router.history.replace(pathname);
		const loading = router.load();
		await Effect.runPromise(Deferred.await(started));
		expect(childFn).not.toHaveBeenCalled();
		const admitted = await Effect.runPromise(router.options.context.cloudActivationFx);
		const controller = new AbortController();
		const cancelledWaiter = Effect.runPromiseExit(admitted.cloudPreferencesFx, {
			signal: controller.signal,
		});
		controller.abort();
		expect(Exit.isFailure(await cancelledWaiter)).toBe(true);
		Effect.runSync(Deferred.succeed(ready, undefined));
		await loading;
		expect(childFn).toHaveBeenCalledOnce();
		if (pathname === "/my/studio/home/items/list")
			expect(
				router.state.matches.find((match) => match.routeId === routeId)?.params,
			).toMatchObject({
				projectId: "home",
			});
		await Effect.runPromise(admitted.cloudPreferencesFx);
		expect(readFn).toHaveBeenCalledOnce();
	} finally {
		Effect.runSync(Deferred.succeed(ready, undefined));
		router.routesById[routeId].options.loader = loader;
		await Effect.runPromise(Scope.close(scope, Exit.void));
		router.history.destroy();
	}
});

it("document retirement interrupts the shared preference producer and suppresses late publication", async () => {
	const scope = Scope.makeUnsafe();
	const started = Deferred.makeUnsafe<void>();
	const publishedFn = vi.fn();
	const interruptedFn = vi.fn();
	let completeFn: (() => void) | undefined;
	probes.authFx = Effect.succeed(auth);
	probes.preferencesFx = Deferred.succeed(started, undefined).pipe(
		Effect.andThen(
			Effect.promise(
				() =>
					new Promise<void>((resolveFn) => {
						completeFn = resolveFn;
					}),
			),
		),
		Effect.andThen(Effect.sync(publishedFn)),
		Effect.onInterrupt(() => Effect.sync(interruptedFn)),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			documentScope: scope,
		}),
	);
	const { activateCloudDocumentFx } = await vi.importActual<
		typeof import("~/renderer-bootstrap/fx/activateCloudDocumentFx")
	>("~/renderer-bootstrap/fx/activateCloudDocumentFx");
	try {
		const admitted = await Effect.runPromise(
			activateCloudDocumentFx({
				context: router.options.context,
				router,
			}),
		);
		const waiting = Effect.runPromiseExit(admitted.cloudPreferencesFx);
		await Effect.runPromise(Deferred.await(started));
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(Exit.isFailure(await waiting)).toBe(true);
		completeFn?.();
		await Promise.resolve();
		expect(interruptedFn).toHaveBeenCalledOnce();
		expect(publishedFn).not.toHaveBeenCalled();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		router.history.destroy();
	}
});

it("preserves the Welcome continuation on runtime session expiry and treats deliberate sign-out as ordinary login", async () => {
	const scope = Scope.makeUnsafe();
	probes.authFx = Effect.succeed(auth);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			documentScope: scope,
		}),
	);
	const beforeLoadFn = router.routesById["/my"].options.beforeLoad;
	const loader = router.routesById["/my/welcome"].options.loader;
	router.routesById["/my"].options.beforeLoad = undefined;
	router.routesById["/my/welcome"].options.loader = undefined;
	router.update({
		context: router.options.context,
		history: createMemoryHistory({
			initialEntries: [
				"/my/welcome?return=%2Fmy%2Fserapacks",
			],
		}),
	});
	const { activateCloudDocumentFx } = await vi.importActual<
		typeof import("~/renderer-bootstrap/fx/activateCloudDocumentFx")
	>("~/renderer-bootstrap/fx/activateCloudDocumentFx");
	try {
		await router.load();
		await Effect.runPromise(
			activateCloudDocumentFx({
				context: router.options.context,
				router,
			}),
		);
		const navigateFn = vi.spyOn(router, "navigate").mockResolvedValue();
		probes.requestLoginFn?.({
			returnToCurrent: true,
		});
		expect(navigateFn).toHaveBeenLastCalledWith({
			to: "/login",
			search: {
				return: "/my/welcome?return=%2Fmy%2Fserapacks",
			},
			replace: true,
			reloadDocument: true,
		});
		probes.requestLoginFn?.({
			returnToCurrent: false,
		});
		expect(navigateFn).toHaveBeenLastCalledWith({
			to: "/login",
			search: {
				return: undefined,
			},
			replace: true,
			reloadDocument: true,
		});
	} finally {
		router.routesById["/my"].options.beforeLoad = beforeLoadFn;
		router.routesById["/my/welcome"].options.loader = loader;
		await Effect.runPromise(Scope.close(scope, Exit.void));
		router.history.destroy();
	}
});

it("rejects an absent cloud session through the native parent redirect before any child or host admission", async () => {
	const scope = Scope.makeUnsafe();
	const { createBrowserAuthFx } = await vi.importActual<
		typeof import("~/authentication/fx/createBrowserAuthFx")
	>("~/authentication/fx/createBrowserAuthFx");
	const { activateCloudDocumentFx } = await vi.importActual<
		typeof import("~/renderer-bootstrap/fx/activateCloudDocumentFx")
	>("~/renderer-bootstrap/fx/activateCloudDocumentFx");
	probes.authCreateFn = createBrowserAuthFx;
	vi.stubGlobal(
		"fetch",
		vi.fn(
			async () =>
				new Response(null, {
					status: 401,
				}),
		),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			documentScope: scope,
		}),
	);
	probes.cloudFx = activateCloudDocumentFx({
		context: router.options.context,
		router,
	});
	const childFn = vi.fn();
	const loader = router.routesById["/my/studio/$projectId"].options.loader;
	router.routesById["/my/studio/$projectId"].options.loader = childFn;
	router.update({
		context: router.options.context,
		history: createMemoryHistory({
			initialEntries: [
				"/my/studio/cloud.project/notes",
			],
		}),
	});
	const navigateFn = vi.spyOn(router, "navigate").mockResolvedValue(undefined);
	try {
		await router.load();
		expect(navigateFn).toHaveBeenCalledWith(
			expect.objectContaining({
				href: "/login?return=%2Fmy%2Fstudio%2Fcloud.project%2Fnotes",
				reloadDocument: true,
				replace: true,
			}),
		);
		expect(childFn).not.toHaveBeenCalled();
		expect(probes.installFn).not.toHaveBeenCalled();
		expect(probes.desktopFn).not.toHaveBeenCalled();
	} finally {
		router.routesById["/my/studio/$projectId"].options.loader = loader;
		await Effect.runPromise(Scope.close(scope, Exit.void));
		router.history.destroy();
		vi.unstubAllGlobals();
	}
});

it("retains a public page after a late 401 and rejects cached cloud reentry with a document login redirect", async () => {
	const scope = Scope.makeUnsafe();
	const { createBrowserAuthFx } = await vi.importActual<
		typeof import("~/authentication/fx/createBrowserAuthFx")
	>("~/authentication/fx/createBrowserAuthFx");
	const { activateCloudDocumentFx } = await vi.importActual<
		typeof import("~/renderer-bootstrap/fx/activateCloudDocumentFx")
	>("~/renderer-bootstrap/fx/activateCloudDocumentFx");
	probes.authCreateFn = createBrowserAuthFx;
	let lateResponseFn: ((response: Response) => void) | undefined;
	const fetchFn = vi.fn<typeof fetch>((input) =>
		input === "/_serverFn/auth-session"
			? Promise.resolve(Response.json(auth.user))
			: new Promise((resolveFn) => {
					lateResponseFn = resolveFn;
				}),
	);
	vi.stubGlobal("fetch", fetchFn);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			documentScope: scope,
		}),
	);
	probes.cloudFx = activateCloudDocumentFx({
		context: router.options.context,
		router,
	});
	router.update({
		context: router.options.context,
		history: createMemoryHistory({
			initialEntries: [
				"/my/profile",
			],
		}),
	});
	try {
		await router.load();
		const admitted = await Effect.runPromise(router.options.context.cloudActivationFx);
		const pending = admitted.cloudAuth.fetchFn("/_serverFn/late-product-request");
		await router.navigate({
			to: "/legal/terms",
		});
		const originalNavigateFn = router.navigate.bind(router);
		const navigateFn = vi.spyOn(router, "navigate");
		lateResponseFn?.(
			new Response(null, {
				status: 401,
			}),
		);
		await pending;
		expect(admitted.cloudAuth.isRevokedFn()).toBe(true);
		expect(navigateFn).not.toHaveBeenCalled();
		expect(router.state.location.pathname).toBe("/legal/terms");
		navigateFn.mockImplementation((options) =>
			options.reloadDocument ? Promise.resolve() : originalNavigateFn(options),
		);
		router.history.replace("/my/profile");
		await router.load();
		expect(navigateFn).toHaveBeenCalledWith(
			expect.objectContaining({
				href: "/login?return=%2Fmy%2Fprofile",
				reloadDocument: true,
				replace: true,
			}),
		);
		expect(probes.installFn).toHaveBeenCalledOnce();
		expect(fetchFn).toHaveBeenCalledTimes(2);
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		router.history.destroy();
		vi.unstubAllGlobals();
	}
});

it("preserves fatal project flush evidence on sign-out and retires producers before the final account-bound flush", async () => {
	const scope = Scope.makeUnsafe();
	const events: string[] = [];
	const persistenceCause = Cause.combine(
		Cause.combine(Cause.fail("storage rejection"), Cause.die(new Error("storage defect"))),
		Cause.interrupt(741),
	);
	let fatal = true;
	const { createBrowserAuthFx } = await vi.importActual<
		typeof import("~/authentication/fx/createBrowserAuthFx")
	>("~/authentication/fx/createBrowserAuthFx");
	const { activateCloudDocumentFx } = await vi.importActual<
		typeof import("~/renderer-bootstrap/fx/activateCloudDocumentFx")
	>("~/renderer-bootstrap/fx/activateCloudDocumentFx");
	probes.authCreateFn = createBrowserAuthFx;
	probes.retireRoutesFx = Effect.sync(() => {
		events.push("routes");
	});
	let admitted: BrowserAuth | undefined;
	let persistenceSignal: AbortSignal | null | undefined;
	vi.stubGlobal(
		"fetch",
		vi.fn<typeof fetch>(async (input, init) => {
			if (input === "/_serverFn/auth-session") return Response.json(auth.user);
			expect(input).toBe("/_serverFn/persist");
			persistenceSignal = init?.signal;
			expect(persistenceSignal?.aborted).toBe(false);
			events.push("persist");
			return new Response(null, {
				status: 200,
			});
		}),
	);
	const repository = probes.repository;
	if (repository === undefined) throw new Error("Missing fixture repository.");
	probes.repository = {
		...repository,
		awaitIdleFx: Effect.suspend(() =>
			fatal
				? Effect.die(persistenceCause)
				: Effect.promise(async () => {
						if (admitted === undefined)
							throw new Error("Cloud account was not admitted.");
						await admitted.fetchFn("/_serverFn/persist", {
							method: "POST",
						});
					}),
		),
	};
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			documentScope: scope,
		}),
	);
	try {
		const activation = await Effect.runPromise(
			activateCloudDocumentFx({
				context: router.options.context,
				router,
			}),
		);
		admitted = activation.cloudAuth;
		const signOut = await Effect.runPromiseExit(admitted.signOutFx);
		expect(Exit.isFailure(signOut)).toBe(true);
		if (Exit.isSuccess(signOut)) throw new Error("Fatal flush unexpectedly signed out.");
		expect(signOut.cause.reasons.find(Cause.isDieReason)?.defect).toBe(persistenceCause);
		expect(admitted.isRevokedFn()).toBe(false);
		expect(events).toEqual([]);
		fatal = false;
		await Effect.runPromise(Scope.close(scope, Exit.void));
		expect(events).toEqual([
			"routes",
			"persist",
		]);
		expect(persistenceSignal?.aborted).toBe(true);
		expect(admitted.isRevokedFn()).toBe(true);
	} finally {
		fatal = false;
		await Effect.runPromise(Scope.close(scope, Exit.void));
		router.history.destroy();
		vi.unstubAllGlobals();
	}
});
