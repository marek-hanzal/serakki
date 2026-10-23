// @vitest-environment jsdom
import { configuredOffer, flushFn, paid, rpc, sdk } from "./Checkout.test/fixture";
import { Context, Effect, Exit, Layer, ManagedRuntime, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	Outlet,
	RouterProvider,
	type RootRouteOptions,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import { MyCatalog } from "~/my/service/MyCatalog";
import { serakki } from "../../stripe/http/MiniCheckout.test/fixture";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const closeFn of cleanups.splice(0)) await closeFn();
});

async function mountPageFn(path: string) {
	await Promise.all([
		import("~/my/ui/MySerakkiClaim"),
		import("~/my/ui/MySerakkiCheckout"),
	]);
	const scope = Scope.makeUnsafe();
	const registry = AtomRegistry.make();
	const catalog = Effect.runSync(
		createMyCatalogFx({
			catalogUrls: [],
			fetchFn: fetch,
			publicFetchFn: async () =>
				Response.json([
					serakki,
				]),
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	const context = Context.make(MyCatalog, catalog).pipe(
		Context.add(AtomRegistry.AtomRegistry, registry),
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
			<TranslationTestProvider>
				<RegistryContext value={registry}>
					<Outlet />
				</RegistryContext>
			</TranslationTestProvider>
		),
		shellComponent: ({ children }) => children,
	} satisfies RootRouteOptions;
	router.routeTree.update(rootOptions);
	router.routesById["/my"].update({
		component: Outlet,
	});
	router.routesById["/my/hub"].options.loader = undefined;
	router.routesById["/my/hub"].update({
		component: () => null,
	});
	router.routesById["/my/serakki/claim/welcome"].update({
		component: () => null,
	});
	router.update({
		context: {
			...router.options.context,
			cloudActivationFx: Effect.succeed({
				cloudAuth: {
					user: {
						id: "account-a",
						email: "a@example.test",
					},
					fetchFn: fetch,
					isRevokedFn: () => false,
					signOutFx: Effect.void,
				},
				rendererRuntime: runtime,
				cloudPreferencesFx: Effect.die("Checkout must not read preferences."),
			}),
		},
		history: createMemoryHistory({
			initialEntries: [
				path,
			],
		}),
	});
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	cleanups.push(async () => {
		await act(() => root.unmount());
		registry.dispose();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		await runtime.dispose();
		element.remove();
	});
	await act(async () => {
		await router.load();
		root.render(<RouterProvider router={router} />);
	});
	const buttonFn = (action: string) => {
		const button = element.querySelector(`[data-action="${action}"]`);
		if (!(button instanceof HTMLButtonElement)) throw new Error(`Missing ${action}`);
		return button;
	};
	return {
		router,
		element,
		buttonFn,
		consentInputFn: () => {
			const input = element.querySelector('[data-action="accept immediate supply serakki"]');
			if (!(input instanceof HTMLInputElement)) throw new Error("Missing purchase consent");
			return input;
		},
		selectCountryFn: async () => {
			const input = element.querySelector('[data-ui="StudioSearchComboboxInput"]');
			if (!(input instanceof HTMLInputElement)) throw new Error("Missing billing country");
			await act(() => input.click());
			const option = document.querySelector('[data-action="select czechia"]');
			if (!(option instanceof HTMLButtonElement)) throw new Error("Missing country option");
			await act(() => option.click());
		},
	};
}

async function returnFromPendingHubFn(fixture: Awaited<ReturnType<typeof mountPageFn>>) {
	const departing = Promise.withResolvers<void>();
	const visit = fixture.router.state.location;
	const page = fixture.element.querySelector('[data-ui="MySerakkiCheckout"]');
	const offer = fixture.element.querySelector('[data-action="return to serakki offer"]');
	if (!(offer instanceof HTMLAnchorElement)) throw new Error("Missing Checkout Back");
	const legal = [
		"terms",
		"license",
	].map((page) => {
		const link = fixture.element.querySelector(
			`[data-ui="CheckoutPurchaseInfo"] a[href="/legal/${page}"]`,
		);
		if (!(link instanceof HTMLAnchorElement)) throw new Error(`Missing Checkout ${page}`);
		return link;
	});
	expect(typeof visit.state.__TSR_key).toBe("string");
	expect(page).not.toBeNull();
	const hub = fixture.router.routesById["/my/hub"];
	hub.options.loader = async () => {
		await departing.promise;
		return {
			hasMini: false,
			hasSerakki: false,
			hasStudio: false,
		};
	};
	try {
		await act(async () => {
			void fixture.router.navigate({
				to: "/my/hub",
			});
			for (const link of legal) link.click();
			offer.click();
		});
		await vi.waitFor(() => expect(fixture.router.state.status).toBe("pending"));
		expect(fixture.router.state.location.pathname).toBe("/my/hub");
		expect(offer.dataset.uiDisabled).toBe("true");
		for (const link of legal) expect(link.dataset.uiDisabled).toBe("true");
		await act(async () => fixture.router.history.back());
		await vi.waitFor(() => expect(fixture.router.state.status).toBe("idle"));
		expect(fixture.router.state.location).not.toBe(visit);
		expect(fixture.router.state.location.state.__TSR_key).toBe(visit.state.__TSR_key);
		expect(fixture.element.querySelector('[data-ui="MySerakkiCheckout"]')).toBe(page);
		expect(fixture.element.querySelector('[data-action="return to serakki offer"]')).toBe(
			offer,
		);
		expect(offer.dataset.uiDisabled).toBe("false");
		for (const link of legal) {
			expect(link.isConnected).toBe(true);
			expect(link.dataset.uiDisabled).toBe("false");
		}
	} finally {
		departing.resolve();
		hub.options.loader = undefined;
	}
}

it("reaches a paid account Checkout from the real offer and retires late provider initialization on departure", async () => {
	configuredOffer.amount = 2400;
	rpc.checkoutFn.mockResolvedValue(paid);
	const pending = Promise.withResolvers<Awaited<ReturnType<typeof sdk.embeddedFn>>>();
	sdk.embeddedFn.mockReturnValue(pending.promise);
	const f = await mountPageFn("/my/serakki/claim");
	const action = f.element.querySelector('[data-action="get serakki"]');
	if (!(action instanceof HTMLAnchorElement)) throw new Error("Paid offer has no Checkout link");
	expect(action.getAttribute("href")).toBe("/my/serakki/checkout");
	await act(async () => {
		action.click();
		await flushFn();
	});
	await vi.waitFor(() =>
		expect(f.element.querySelector('[data-ui="MySerakkiCheckout"]')).not.toBeNull(),
	);
	expect(rpc.checkoutFn).not.toHaveBeenCalled();

	await f.selectCountryFn();
	await act(() => f.consentInputFn().click());
	await act(async () => {
		f.buttonFn("get serakki").click();
		f.buttonFn("get serakki").click();
		await flushFn();
	});
	await vi.waitFor(() => expect(sdk.embeddedFn).toHaveBeenCalledOnce());
	expect(rpc.checkoutFn).toHaveBeenCalledOnce();

	await act(async () => {
		await f.router.navigate({
			to: "/my/hub",
		});
	});
	const embedded = {
		mount: vi.fn(),
		destroy: vi.fn(),
		unmount: vi.fn(),
	};
	await act(async () => {
		pending.resolve(embedded);
		await flushFn();
		sdk.embeddedFn.mock.calls[0]?.[0].onComplete?.();
	});
	expect(embedded.destroy).toHaveBeenCalledOnce();
	expect(embedded.mount).not.toHaveBeenCalled();
	expect(rpc.refreshFn).not.toHaveBeenCalled();
	expect(f.router.state.location.pathname).toBe("/my/hub");
});

it("keeps a completed return refresh-only through delayed access and navigates only after the Serakki grant", async () => {
	rpc.refreshFn
		.mockRejectedValueOnce(new Error("Reconciliation unavailable"))
		.mockResolvedValueOnce([])
		.mockImplementation(async () => {
			const grants = [
				{
					product: "prod_serakki",
					code: "serakki",
					feature: "serakki",
				},
			];
			rpc.entitlementsFn.mockResolvedValue(grants);
			return grants;
		});
	const f = await mountPageFn("/my/serakki/home?checkout=complete");
	await vi.waitFor(() => expect(f.buttonFn("refresh purchased access")).toBeDefined());
	expect(f.router.state.location.pathname).toBe("/my/serakki/checkout");
	expect(rpc.checkoutFn).not.toHaveBeenCalled();
	await returnFromPendingHubFn(f);
	await act(async () => {
		f.buttonFn("refresh purchased access").click();
		await flushFn();
	});
	await vi.waitFor(() => expect(rpc.refreshFn).toHaveBeenCalledTimes(2));
	expect(f.router.state.location.pathname).toBe("/my/serakki/checkout");
	await act(async () => {
		f.buttonFn("refresh purchased access").click();
		await flushFn();
	});
	await vi.waitFor(() =>
		expect(f.router.state.location.pathname).toBe("/my/serakki/claim/welcome"),
	);
	expect(rpc.refreshFn).toHaveBeenCalledTimes(3);
	expect(rpc.checkoutFn).not.toHaveBeenCalled();
	expect(sdk.loadStripeFn).not.toHaveBeenCalled();
});

it("switches free → paid → free → paid from the authored offer and retains reconciliation after paid completion", async () => {
	for (const amount of [
		0,
		2400,
		0,
		2400,
	]) {
		configuredOffer.amount = amount;
		const f = await mountPageFn("/my/serakki/claim");
		const action = f.element.querySelector('[data-action="get serakki"]');
		if (amount === 0) {
			expect(action).toBeInstanceOf(HTMLButtonElement);
			expect(f.buttonFn("get serakki").disabled).toBe(false);
			continue;
		}
		if (!(action instanceof HTMLAnchorElement))
			throw new Error("Paid offer has no Checkout link");
		expect(action.getAttribute("href")).toBe("/my/serakki/checkout");
		rpc.checkoutFn.mockClear().mockResolvedValue(paid);
		rpc.refreshFn.mockClear().mockResolvedValue([]);
		sdk.embeddedFn.mockClear().mockResolvedValue({
			mount: vi.fn(),
			destroy: vi.fn(),
			unmount: vi.fn(),
		});
		await act(async () => {
			action.click();
			await flushFn();
		});
		await vi.waitFor(() =>
			expect(f.element.querySelector('[data-ui="MySerakkiCheckout"]')).not.toBeNull(),
		);
		await returnFromPendingHubFn(f);
		await f.selectCountryFn();
		await act(() => f.consentInputFn().click());
		await act(async () => {
			f.buttonFn("get serakki").click();
			await flushFn();
		});
		await vi.waitFor(() => expect(sdk.embeddedFn).toHaveBeenCalledOnce());
		await act(async () => {
			sdk.embeddedFn.mock.calls[0]?.[0].onComplete?.();
			await flushFn();
		});
		await vi.waitFor(() =>
			expect(f.router.state.location.search).toEqual({
				checkout: "complete",
			}),
		);
		await vi.waitFor(() => expect(f.buttonFn("refresh purchased access")).toBeDefined());
		expect(rpc.checkoutFn).toHaveBeenCalledOnce();
		expect(rpc.refreshFn).toHaveBeenCalledOnce();
		await act(async () => {
			await f.router.invalidate();
		});
		expect(rpc.checkoutFn).toHaveBeenCalledOnce();
	}
});
