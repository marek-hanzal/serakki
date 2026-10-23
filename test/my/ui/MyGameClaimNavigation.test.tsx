// @vitest-environment jsdom
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	Outlet,
	RouterProvider,
	type RootRouteOptions,
} from "@tanstack/react-router";
import { Context, Effect, Exit, Layer, ManagedRuntime, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeEach, expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import { MyCatalog } from "~/my/service/MyCatalog";
import { MyAuthContext } from "~/my/ui/MyAuthContext";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";

const rpc = vi.hoisted(() => ({
	readFn: vi.fn(),
	refreshFn: vi.fn(),
	checkoutFn: vi.fn(),
	confirmFn: vi.fn(),
}));
vi.mock("~/entitlement/serverfn/readEntitlementsFn", () => ({
	readEntitlementsFn: rpc.readFn,
}));
vi.mock("~/purchase-contract/serverfn/readPurchaseContractsFn", () => ({
	readPurchaseContractsFn: async () => [],
}));
vi.mock("~/purchase-contract/serverfn/readPendingPurchaseContractsFn", () => ({
	readPendingPurchaseContractsFn: async () => [],
}));

vi.mock("~/entitlement/serverfn/syncEntitlementsFn", () => ({
	syncEntitlementsFn: rpc.refreshFn,
}));
vi.mock("~/stripe/serverfn/stripeCheckoutFn", () => ({
	stripeCheckoutFn: rpc.checkoutFn,
}));
vi.mock("@stripe/stripe-js/pure", () => ({
	loadStripe: async () => ({
		initCheckoutElementsSdk: () => ({
			loadActions: async () => ({
				type: "success",
				actions: {
					getSession: () => ({
						id: "cs_mini",
						total: {
							total: {
								minorUnitsAmount: 0,
							},
						},
					}),
					confirm: rpc.confirmFn,
				},
			}),
		}),
	}),
}));
vi.mock("~/stripe/fn/readConfiguredOfferFn", () => ({
	readConfiguredOfferFn: (license: string) => ({
		license,
		name: "Fixture game",

		regular: 0,
		amount: 0,
		discount: null,
	}),
}));
vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "/artwork.svg",
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const grants: EntitlementSchema.Type[] = [
	{
		product: "mini-product",
		code: "serakki-mini",
		feature: "mini",
	},
];
const confirmation = {
	type: "success",
	session: {
		status: {
			type: "complete",
		},
	},
};

beforeEach(() => {
	rpc.readFn.mockReset().mockResolvedValue([]);
	rpc.refreshFn.mockReset().mockResolvedValue(grants);
	rpc.confirmFn.mockReset().mockResolvedValue(confirmation);
	rpc.checkoutFn.mockReset().mockResolvedValue({
		id: "cs_mini",
		publicKey: "pk_test_fixture",
		clientSecret: "cs_mini_secret_fixture",
		ui: "elements",
	});
});

async function mountClaimFn(edition: "mini" | "serakki" = "mini") {
	// Warm only the real lazy views; the route and its completion callback stay unmodified.
	await Promise.all([
		import("~/my/ui/MyMiniClaim"),
		import("~/my/ui/MySerakkiClaim"),
		import("~/my/ui/MyMiniHome"),
		import("~/my/ui/MyGameWelcome"),
		import("~/my/ui/MyGames"),
	]);
	const scope = Scope.makeUnsafe();
	const registry = AtomRegistry.make();
	const fetchFn = vi.fn<typeof fetch>(async () => {
		throw new Error("Unexpected account network request.");
	});
	const publicFetchFn = vi.fn<typeof fetch>(async () => {
		throw new Error("Mini claim must not read public catalogs.");
	});
	const auth: BrowserAuth = {
		user: {
			id: "account-a",
			email: "a@example.test",
		},
		fetchFn,
		isRevokedFn: () => false,
		signOutFx: Effect.void,
	};
	const catalog = Effect.runSync(
		createMyCatalogFx({
			catalogUrls: [],
			fetchFn,
			publicFetchFn,
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	const context = Context.make(MyCatalog, catalog).pipe(
		Context.add(BackendConnection, {
			baseUrl: "https://api.example.test",
			clientId: "fixture-client",
			fetchFn,
			readyFx: Effect.void,
			subscribeSessionReplacedFn: () => () => {},
		}),
	);
	const runtime = ManagedRuntime.make(
		Layer.succeedContext(Context.makeUnsafe<unknown>(context.mapUnsafe)),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime: runtime,
			documentScope: scope,
		}),
	);
	const rootOptions = {
		component: () => (
			<RegistryContext value={registry}>
				<Outlet />
			</RegistryContext>
		),
		shellComponent: ({ children }) => children,
	} satisfies RootRouteOptions;
	router.routeTree.update(rootOptions);
	router.routesById["/my"].update({
		component: () => (
			<MyAuthContext value={auth}>
				<Outlet />
			</MyAuthContext>
		),
	});
	router.update({
		context: {
			...router.options.context,
			cloudActivationFx: Effect.succeed({
				cloudAuth: auth,
				rendererRuntime: runtime,
				cloudPreferencesFx: Effect.die("Mini claim must not read preferences."),
			}),
		},
		history: createMemoryHistory({
			initialEntries: [
				`/my/${edition}/claim`,
			],
		}),
	});
	const destinations: string[] = [];
	const unsubscribeFn = router.subscribe("onBeforeNavigate", ({ toLocation }) => {
		destinations.push(toLocation.pathname);
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	await act(async () => {
		await router.load();
		root.render(<RouterProvider router={router} />);
	});
	await vi.waitFor(() =>
		expect(
			container.querySelector(
				`[data-action="${edition === "mini" ? "accept mini adventure" : "get serakki"}"]`,
			),
		).not.toBeNull(),
	);
	return {
		router,
		container,
		destinations,
		fetchFn,
		publicFetchFn,
		async clickFn(action: string) {
			const control = container.querySelector(`[data-action="${action}"]`);
			if (!(control instanceof HTMLButtonElement || control instanceof HTMLAnchorElement))
				throw new Error(`Missing control: ${action}`);
			await act(async () => control.click());
		},
		async closeFn() {
			await act(async () => root.unmount());
			unsubscribeFn();
			registry.dispose();
			await Effect.runPromise(Scope.close(scope, Exit.void));
			await runtime.dispose();
			router.history.destroy();
			container.remove();
		},
	};
}

it("keeps a real pending Hub departure when the retained claim finishes after ownership expiry", async () => {
	const confirm = Promise.withResolvers<unknown>();
	const reconcile = Promise.withResolvers<EntitlementSchema.Type[]>();
	const read = Promise.withResolvers<EntitlementSchema.Type[]>();
	rpc.confirmFn.mockReturnValue(confirm.promise);
	rpc.refreshFn.mockReturnValue(reconcile.promise);
	rpc.readFn.mockResolvedValueOnce([]).mockReturnValue(read.promise);
	const fixture = await mountClaimFn();
	const nowFn = Date.now.bind(Date);
	try {
		expect(rpc.readFn).toHaveBeenCalledOnce();
		// Expire the real thirty-second cache without invalidation or advancing SDK timers.
		vi.spyOn(Date, "now").mockImplementation(() => nowFn() + 31_000);
		await fixture.clickFn("accept mini adventure");
		await vi.waitFor(() => expect(rpc.confirmFn).toHaveBeenCalledOnce());
		await fixture.clickFn("return to hub");
		await vi.waitFor(() => expect(rpc.readFn).toHaveBeenCalledTimes(2));
		expect(fixture.router.state.location.pathname).toBe("/my/hub");
		expect(fixture.router.state.status).toBe("pending");
		expect(fixture.container.querySelector('[data-ui="MyGameClaimProgress"]')).not.toBeNull();
		await act(async () => confirm.resolve(confirmation));
		await vi.waitFor(() => expect(rpc.refreshFn).toHaveBeenCalledOnce());
		await act(async () => reconcile.resolve(grants));
		await vi.waitFor(() =>
			expect(
				fixture.container.querySelectorAll(
					'[data-ui="MyMiniClaimStep"][data-ui-status="complete"]',
				),
			).toHaveLength(3),
		);
		expect(fixture.router.state.location.pathname).toBe("/my/hub");
		expect(fixture.router.state.status).toBe("pending");
		expect(fixture.destinations).not.toContain("/my/mini/claim/welcome");
		await act(async () => read.resolve(grants));
		await vi.waitFor(() => expect(fixture.router.state.status).toBe("idle"));
		expect(fixture.router.state.location.pathname).toBe("/my/hub");
		expect(fixture.destinations).not.toContain("/my/mini/claim/welcome");
		expect(rpc.checkoutFn).toHaveBeenCalledOnce();
		expect(rpc.confirmFn).toHaveBeenCalledOnce();
		expect(rpc.refreshFn).toHaveBeenCalledWith(
			expect.objectContaining({
				fetch: fixture.fetchFn,
			}),
		);
		expect(fixture.publicFetchFn).not.toHaveBeenCalled();
	} finally {
		confirm.resolve(confirmation);
		reconcile.resolve(grants);
		read.resolve(grants);
		vi.restoreAllMocks();
		await fixture.closeFn();
	}
});

// @PLAYTEST The Serakki case covers its temporary free invitation; retain Mini and guarded navigation proofs.
it.each([
	"mini",
	"serakki",
] as const)(
	"opens %s Welcome after native Back and reconciliation, including Mini with Serakki",
	async (edition) => {
		const owned =
			edition === "mini"
				? grants
				: [
						{
							product: "serakki-product",
							code: "serakki",
							feature: "serakki",
						},
						{
							product: "serakki-product",
							code: "serakki",
							feature: "mini",
						},
						{
							product: "serakki-product",
							code: "serakki",
							feature: "serapack-mini",
						},
						{
							product: "serakki-product",
							code: "serakki",
							feature: "studio",
						},
					];
		rpc.refreshFn.mockImplementation(async () => {
			rpc.readFn.mockResolvedValue(owned);
			return owned;
		});
		const departingRead = Promise.withResolvers<EntitlementSchema.Type[]>();
		rpc.readFn.mockResolvedValueOnce([]).mockReturnValueOnce(departingRead.promise);
		const fixture = await mountClaimFn(edition);
		try {
			const visit = fixture.router.state.location;
			const claimControl = fixture.container.querySelector('[data-action="return to hub"]');
			if (!(claimControl instanceof HTMLAnchorElement)) throw new Error("Missing Claim Back");
			const starts = (
				edition === "mini"
					? [
							"claim mini",
							"accept mini adventure",
						]
					: [
							"get serakki",
							"get full serakki game",
						]
			).map((action) => {
				const button = fixture.container.querySelector(`[data-action="${action}"]`);
				if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing ${action}`);
				return button;
			});
			expect(typeof visit.state.__TSR_key).toBe("string");
			expect(claimControl).not.toBeNull();
			await act(() => {
				claimControl.click();
				for (const start of starts) start.click();
			});
			await vi.waitFor(() => expect(rpc.readFn).toHaveBeenCalledTimes(2));
			expect(fixture.router.state.status).toBe("pending");
			expect(fixture.router.state.location.pathname).toBe("/my/hub");
			expect(rpc.checkoutFn).not.toHaveBeenCalled();
			for (const start of starts) expect(start.disabled).toBe(true);
			await act(async () => fixture.router.history.back());
			await vi.waitFor(() => expect(fixture.router.state.status).toBe("idle"));
			expect(fixture.router.state.location).not.toBe(visit);
			expect(fixture.router.state.location.state.__TSR_key).toBe(visit.state.__TSR_key);
			expect(fixture.container.querySelector('[data-action="return to hub"]')).toBe(
				claimControl,
			);
			for (const start of starts) {
				expect(start.isConnected).toBe(true);
				expect(start.disabled).toBe(false);
			}
			departingRead.resolve([]);
			await fixture.clickFn(edition === "mini" ? "accept mini adventure" : "get serakki");
			await vi.waitFor(() =>
				expect(fixture.router.state.location.pathname).toBe(`/my/${edition}/claim/welcome`),
			);
			await vi.waitFor(() =>
				expect(fixture.container.querySelector('[data-ui="MyGameWelcome"]')).not.toBeNull(),
			);
			expect(rpc.checkoutFn).toHaveBeenCalledOnce();
			expect(rpc.confirmFn).toHaveBeenCalledOnce();
			expect(rpc.refreshFn).toHaveBeenCalledExactlyOnceWith(
				expect.objectContaining({
					fetch: fixture.fetchFn,
				}),
			);
			expect(rpc.readFn).toHaveBeenCalledTimes(4);
			expect(fixture.publicFetchFn).not.toHaveBeenCalled();
			if (edition === "mini") {
				const welcome = fixture.container.querySelector('[data-ui="MyGameWelcome"]');
				const explore = fixture.container.querySelector('[data-action="open mini home"]');
				const play = fixture.container.querySelector('[data-action="play mini"]');
				if (!(explore instanceof HTMLAnchorElement && play instanceof HTMLAnchorElement))
					throw new Error("Mini Welcome entries are missing.");
				expect(new URL(play.href).pathname).toBe("/my/game/serakki-mini/board");
				const departure = Promise.withResolvers<void>();
				const profile = fixture.router.routesById["/my/profile"];
				const profileLoaderFn = profile.options.loader;
				profile.options.loader = () => departure.promise;
				try {
					await act(() => {
						void fixture.router.navigate({
							to: "/my/profile",
						});
						explore.click();
						play.click();
					});
					expect(fixture.router.state.location.pathname).toBe("/my/profile");
					expect(fixture.router.state.status).toBe("pending");
					expect(fixture.container.querySelector('[data-ui="MyGameWelcome"]')).toBe(
						welcome,
					);
					expect(explore.dataset.uiDisabled).toBe("true");
					expect(play.dataset.uiDisabled).toBe("true");
					await act(() => fixture.router.history.back());
					await vi.waitFor(() => expect(fixture.router.state.status).toBe("idle"));
					expect(fixture.container.querySelector('[data-ui="MyGameWelcome"]')).toBe(
						welcome,
					);
					expect(explore.dataset.uiDisabled).toBe("false");
					expect(play.dataset.uiDisabled).toBe("false");
					await fixture.clickFn("open mini home");
					await vi.waitFor(() =>
						expect(fixture.router.state.location.pathname).toBe("/my/mini/home"),
					);
					expect(rpc.checkoutFn).toHaveBeenCalledOnce();
					expect(rpc.confirmFn).toHaveBeenCalledOnce();
				} finally {
					await act(() => departure.resolve());
					profile.options.loader = profileLoaderFn;
				}
			}
			if (edition === "serakki") {
				await act(async () => {
					await fixture.router.navigate({
						to: "/my/mini/home",
					});
				});
				await vi.waitFor(() =>
					expect(
						fixture.container.querySelector('[data-ui="MyMiniHome"]'),
					).not.toBeNull(),
				);
				expect(rpc.checkoutFn).toHaveBeenCalledOnce();
				expect(rpc.readFn).toHaveBeenCalledTimes(5);
			}
		} finally {
			departingRead.resolve([]);
			await fixture.closeFn();
		}
	},
);
