// @vitest-environment jsdom
import {
	createMemoryHistory,
	Outlet,
	RouterProvider,
	type RootRouteOptions,
} from "@tanstack/react-router";
import { Context, Effect, Exit, Layer, ManagedRuntime, Scope } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/createSerakkiRouterFx";
import { Route as GamesRoute } from "~/@routes/my/games";
import { MyGames } from "~/my/ui/MyGames";
import { MyAuthContext } from "~/my/ui/MyAuthContext";
import { MyCatalog } from "~/my/service/MyCatalog";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";

const rpc = vi.hoisted(() => ({
	readFn: vi.fn<
		(input: {
			fetch?: typeof fetch;
			signal?: AbortSignal;
		}) => Promise<EntitlementSchema.Type[] | Response>
	>(),
}));
vi.mock("~/entitlement/serverfn/EntitlementServerFns", () => ({
	readEntitlementsFn: rpc.readFn,
}));
vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
	readWebsiteImageSourceFn: () => "/artwork.svg",
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

async function mountEntryFn(path = "/my/games") {
	const scope = Scope.makeUnsafe();
	const auth: BrowserAuth = {
		user: {
			id: "account-a",
			email: "a@example.test",
		},
		fetchFn: vi.fn<typeof fetch>(),
		isRevokedFn: () => false,
		signOutFx: Effect.void,
	};
	const publicFetchFn = vi.fn<typeof fetch>(async () => {
		throw new Error("Mini entry must not read public catalogs.");
	});
	const catalog = Effect.runSync(
		createMyCatalogFx({
			catalogUrls: [
				"https://packs.example.test/",
			],
			fetchFn: auth.fetchFn,
			publicFetchFn,
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	const context = Context.make(MyCatalog, catalog);
	const runtime = ManagedRuntime.make(
		Layer.succeedContext(Context.makeUnsafe<unknown>(context.mapUnsafe)),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			rendererRuntime: runtime,
			documentScope: scope,
		}),
	);
	const rootOptions = {
		component: Outlet,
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
	const enterGameFn = vi.fn();
	// Keep the actual Mini link and route identity; Game lifecycle has its own boundary tests.
	router.routesById["/my/game/$packageId"].options.beforeLoad = ({ params }) => {
		enterGameFn(params.packageId);
	};
	router.routesById["/my/game/$packageId"].update({
		component: () => null,
	});
	// Keep the real loader-to-view binding without timing the first React.lazy import.
	router.routesById["/my/games"].update({
		component: () => <MyGames hasMini={GamesRoute.useLoaderData()} />,
	});
	router.routesById["/my/profile"].update({
		component: () => null,
	});
	router.update({
		context: {
			...router.options.context,
			cloudActivationFx: Effect.succeed({
				cloudAuth: auth,
				rendererRuntime: runtime,
				cloudPreferencesFx: Effect.die("Mini entry must not read preferences."),
			}),
		},
		history: createMemoryHistory({
			initialEntries: [
				path,
			],
		}),
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	await act(async () => {
		await router.load();
		root.render(<RouterProvider router={router} />);
	});
	return {
		auth,
		catalog,
		publicFetchFn,
		router,
		container,
		enterGameFn,
		async closeFn() {
			await act(async () => root.unmount());
			container.remove();
			await Effect.runPromise(Scope.close(scope, Exit.void));
			await runtime.dispose();
		},
	};
}

function readEntryLinkFn(container: HTMLElement) {
	const link = container.querySelector('[data-ui="MyGamesMini"] a');
	if (!(link instanceof HTMLAnchorElement)) throw new Error("Mini entry link is missing.");
	return link;
}

it.each([
	{
		feature: "mini",
		label: "My Games",
		path: "/my/mini/serapacks",
	},
	{
		feature: "desktop-mini",
		label: "Make it yours",
		path: "/my/mini/claim",
	},
])(
	"selects $label for the admitted account's $feature without a second entitlement request",
	async ({ feature, label, path }) => {
		rpc.readFn.mockReset().mockResolvedValue([
			{
				product: "exact-product",
				code: "bundle",
				feature,
			},
		]);
		const fixture = await mountEntryFn();
		try {
			const link = readEntryLinkFn(fixture.container);
			expect(link.textContent).toBe(label);
			expect(rpc.readFn).toHaveBeenCalledOnce();
			await act(async () => {
				link.dispatchEvent(
					new MouseEvent("mouseover", {
						bubbles: true,
					}),
				);
			});
			expect(rpc.readFn).toHaveBeenCalledOnce();
			await act(async () => {
				link.click();
			});
			await vi.waitFor(() => expect(fixture.router.state.location.pathname).toBe(path));
			expect(rpc.readFn).toHaveBeenCalledOnce();
			expect(rpc.readFn.mock.calls[0]?.[0].fetch).toBe(fixture.auth.fetchFn);
			expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);

it("redirects a bookmarked Mini collection without its runtime grant to Claim", async () => {
	rpc.readFn.mockReset().mockResolvedValue([
		{
			product: "exact-product",
			code: "bundle",
			feature: "serapack-mini",
		},
	]);
	const fixture = await mountEntryFn("/my/mini/serapacks");
	try {
		expect(fixture.router.state.location.pathname).toBe("/my/mini/claim");
		expect(rpc.readFn).toHaveBeenCalledOnce();
	} finally {
		await fixture.closeFn();
	}
});

it("starts the exact Mini Game from its whole card without preloading on hover", async () => {
	rpc.readFn.mockReset().mockResolvedValue([
		{
			product: "mini-product",
			code: "serakki-mini",
			feature: "mini",
		},
	]);
	const fixture = await mountEntryFn("/my/mini/serapacks");
	try {
		await vi.waitFor(() =>
			expect(fixture.container.querySelector('[data-action="play mini"]')).not.toBeNull(),
		);
		const play = fixture.container.querySelector('[data-action="play mini"]');
		if (!(play instanceof HTMLAnchorElement)) throw new Error("Mini Play link is missing.");
		expect(play.getAttribute("href")).toBe("/my/game/serakki-mini/board");
		await act(async () => {
			play.dispatchEvent(
				new MouseEvent("mouseover", {
					bubbles: true,
				}),
			);
			await new Promise((resolveFn) => setTimeout(resolveFn, 100));
		});
		expect(fixture.enterGameFn).not.toHaveBeenCalled();
		await act(async () => {
			play.click();
			await vi.waitFor(() =>
				expect(fixture.enterGameFn).toHaveBeenCalledExactlyOnceWith("serakki-mini"),
			);
		});
		expect(fixture.router.state.location.pathname).toBe("/my/game/serakki-mini/board");
		expect(rpc.readFn).toHaveBeenCalledOnce();
		expect(fixture.publicFetchFn).not.toHaveBeenCalled();
	} finally {
		await fixture.closeFn();
	}
});

it.each([
	"/my/games",
	"/my/mini/serapacks",
	"/my/mini/claim",
	"/my/mini/claim/welcome",
])(
	"keeps an unavailable read at %s as an error instead of suggesting a new claim",
	async (path) => {
		rpc.readFn.mockReset().mockResolvedValue(
			new Response(null, {
				status: 503,
			}),
		);
		const fixture = await mountEntryFn(path);
		try {
			expect(fixture.router.state.matches.at(-1)?.status).toBe("error");
			expect(fixture.router.state.location.pathname).toBe(path);
			expect(rpc.readFn).toHaveBeenCalledOnce();
			expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);

it.each([
	{
		path: "/my/mini/claim",
		feature: "mini",
		destination: "/my/mini/claim/welcome",
	},
	{
		path: "/my/mini/claim/welcome",
		feature: "desktop-mini",
		destination: "/my/mini/claim",
	},
])(
	"admits $path from the account projection and redirects to $destination",
	async ({ path, feature, destination }) => {
		rpc.readFn.mockReset().mockResolvedValue([
			{
				product: "mini-product",
				code: "serakki-mini",
				feature,
			},
		]);
		const fixture = await mountEntryFn(path);
		try {
			expect(fixture.router.state.location.pathname).toBe(destination);
			expect(rpc.readFn).toHaveBeenCalledOnce();
			expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);

it("aborts a refreshed Mini check on departure and ignores its late denial", async () => {
	rpc.readFn.mockReset().mockResolvedValue([
		{
			product: "exact-product",
			code: "bundle",
			feature: "mini",
		},
	]);
	const fixture = await mountEntryFn();
	let releaseFn = (_grants: EntitlementSchema.Type[]) => {};
	let signal: AbortSignal | undefined;
	try {
		await Effect.runPromise(fixture.catalog.invalidateFx);
		rpc.readFn.mockImplementation((input) => {
			signal = input.signal;
			return new Promise((resolveFn) => {
				releaseFn = resolveFn;
			});
		});
		await act(async () => {
			readEntryLinkFn(fixture.container).click();
		});
		await vi.waitFor(() => expect(signal).toBeDefined());
		await act(async () => {
			await fixture.router.navigate({
				to: "/my/profile",
			});
		});
		expect(signal?.aborted).toBe(true);
		await act(async () => {
			releaseFn([]);
		});
		expect(fixture.router.state.location.pathname).toBe("/my/profile");
		expect(rpc.readFn).toHaveBeenCalledTimes(2);
	} finally {
		await fixture.closeFn();
	}
});
