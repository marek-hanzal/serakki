import { RegistryContext } from "@effect/atom-react";
import {
	createRouter,
	createRootRoute,
	createMemoryHistory,
	RouterContextProvider,
} from "@tanstack/react-router";
import type { StripeEmbeddedCheckout, StripeEmbeddedCheckoutOptions } from "@stripe/stripe-js";
import { Effect, Exit, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, type PropsWithChildren, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, vi } from "vitest";
import { match } from "ts-pattern";
import { Checkout } from "~/my/ui/Checkout";
import { MyMiniClaim } from "~/my/ui/MyMiniClaim";
import { MySerakkiClaim } from "~/my/ui/MySerakkiClaim";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import type { CheckoutRequestSchema } from "~/stripe/schema/CheckoutRequestSchema";
import type { CheckoutSchema } from "~/stripe/schema/CheckoutSchema";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import { publicKey } from "../../../stripe/http/MiniCheckout.test/fixture";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const sdkState = vi.hoisted(() => ({
	loadStripeFn: vi.fn(),
	loadActionsFn: vi.fn(),
	confirmFn: vi.fn(),
	embeddedFn:
		vi.fn<(options: StripeEmbeddedCheckoutOptions) => Promise<StripeEmbeddedCheckout>>(),
}));
const rpcState = vi.hoisted(() => ({
	entitlementsFn: vi.fn(),
	checkoutFn:
		vi.fn<
			(input: {
				readonly data: CheckoutRequestSchema.Type;
				readonly fetch: typeof fetch;
				readonly signal: AbortSignal;
			}) => Promise<CheckoutSchema.Type>
		>(),
	refreshFn: vi.fn(),
}));
const configuredOfferState = vi.hoisted(() => ({
	amount: 0,
}));
export const configuredOffer = configuredOfferState;
vi.mock("@stripe/stripe-js/pure", () => ({
	loadStripe: sdkState.loadStripeFn,
}));
vi.mock("~/stripe/serverfn/stripeCheckoutFn", () => ({
	stripeCheckoutFn: rpcState.checkoutFn,
}));
vi.mock("~/entitlement/serverfn/syncEntitlementsFn", () => ({
	syncEntitlementsFn: rpcState.refreshFn,
}));

vi.mock("~/entitlement/serverfn/readEntitlementsFn", () => ({
	readEntitlementsFn: rpcState.entitlementsFn,
}));
vi.mock("~/my/ui/MyGameLayout", () => ({
	MyGameLayout: ({
		children,
		intro,
		back,
	}: PropsWithChildren<{
		readonly intro?: ReactNode;
		readonly back?: ReactNode;
	}>) => (
		<>
			{back}
			{intro}
			{children}
		</>
	),
}));
vi.mock("~/stripe/fn/readConfiguredOfferFn", () => ({
	readConfiguredOfferFn: (license: string) => ({
		license,
		name: "Fixture game",

		regular: configuredOfferState.amount,
		amount: configuredOfferState.amount,
		discount: null,
	}),
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "/artwork.svg",
}));

export const sdk = sdkState;
export const rpc = rpcState;
export const checkout: CheckoutSchema.Type = {
	id: "cs_mini",
	publicKey,
	clientSecret: "cs_mini_secret_fixture",
	ui: "elements",
};
export const paid: CheckoutSchema.Type = {
	id: "cs_serakki",
	publicKey,
	clientSecret: "cs_serakki_secret_fixture",
	ui: "embedded_page",
};
export const flushFn = () => new Promise((resolveFn) => setTimeout(resolveFn, 0));
export const actionsFn = (amount = 0) => ({
	type: "success",
	actions: {
		getSession: () => ({
			id: "cs_mini",
			total: {
				total: {
					minorUnitsAmount: amount,
				},
			},
		}),
		confirm: sdk.confirmFn,
	},
});
const disposals: (() => Promise<void>)[] = [];
beforeEach(() => {
	configuredOffer.amount = 0;
	rpc.checkoutFn.mockReset().mockResolvedValue(checkout);
	rpc.refreshFn.mockReset().mockResolvedValue([]);
	rpc.entitlementsFn.mockReset().mockResolvedValue([]);
	sdk.confirmFn.mockReset().mockResolvedValue({
		type: "success",
		session: {
			status: {
				type: "complete",
			},
		},
	});
	sdk.loadActionsFn.mockReset().mockResolvedValue(actionsFn());
	sdk.embeddedFn.mockReset();
	sdk.loadStripeFn.mockReset().mockResolvedValue({
		initCheckoutElementsSdk: () => ({
			loadActions: sdk.loadActionsFn,
		}),
		createEmbeddedCheckoutPage: sdk.embeddedFn,
	});
});
afterEach(async () => {
	for (const disposeFn of disposals.splice(0)) await disposeFn();
});

export const mountFn = async (product: ProductSchema.Type | "mini-claim" | "serakki-claim") => {
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory({
			initialEntries: [
				"/",
			],
		}),
	});
	await router.load();
	const scope = Scope.makeUnsafe();
	const registry = AtomRegistry.make();
	const fetchFn = vi.fn<typeof fetch>();
	const catalog = Effect.runSync(
		createMyCatalogFx({
			catalogUrls: [],
			fetchFn,
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	let currentCatalog = catalog;
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	const claimedFn = vi.fn();
	let mounted = true;
	const unmountFn = async () => {
		if (!mounted) return;
		mounted = false;
		await act(() => root.unmount());
	};
	const renderFn = (
		product: ProductSchema.Type | "mini-claim" | "serakki-claim",
		onClaimedFn: () => void = claimedFn,
	) =>
		root.render(
			<RouterContextProvider router={router}>
				<TranslationTestProvider>
					<RegistryContext value={registry}>
						{match(product)
							.with("mini-claim", () => (
								<MyMiniClaim
									catalog={currentCatalog}
									onClaimedFn={onClaimedFn}
								/>
							))
							.with("serakki-claim", () => (
								<MySerakkiClaim
									catalog={currentCatalog}
									onClaimedFn={onClaimedFn}
								/>
							))
							.otherwise((product) => (
								<Checkout
									catalog={currentCatalog}
									product={product}
								/>
							))}
					</RegistryContext>
				</TranslationTestProvider>
			</RouterContextProvider>,
		);
	await act(() => renderFn(product));
	disposals.push(async () => {
		await unmountFn();
		registry.dispose();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		element.remove();
	});
	return {
		element,
		fetchFn,
		claimedFn,
		unmountFn,
		updateProductFn: (product: ProductSchema.Type) => act(() => renderFn(product)),
		replaceCatalogFn: async (product: ProductSchema.Type) => {
			const fetchFn = vi.fn<typeof fetch>();
			currentCatalog = Effect.runSync(
				createMyCatalogFx({
					catalogUrls: [],
					fetchFn,
				}).pipe(Effect.provideService(Scope.Scope, scope)),
			);
			await act(() => renderFn(product));
			return fetchFn;
		},
		updateClaimedFn: (onClaimedFn: () => void) =>
			act(() => renderFn("mini-claim", onClaimedFn)),
		consentInputFn: () => {
			const input = element.querySelector('[data-action^="accept immediate supply "]');
			if (!(input instanceof HTMLInputElement)) throw new Error("Missing purchase consent");
			return input;
		},
		selectCountryFn: async (country: string) => {
			const input = element.querySelector('[data-ui="StudioSearchComboboxInput"]');
			if (!(input instanceof HTMLInputElement)) throw new Error("Missing billing country");
			await act(() => input.click());
			const name = new Intl.DisplayNames("en", {
				type: "region",
			}).of(country);
			const option = [
				...document.querySelectorAll<HTMLButtonElement>(
					'[data-ui="StudioSearchComboboxOption"]',
				),
			].find((button) => button.dataset.action === `select ${name?.toLowerCase()}`);
			if (option === undefined) throw new Error("Missing billing country option");
			await act(() => option.click());
		},
		buttonFn: (action: string) => {
			const button = element.querySelector(`[data-action="${action}"]`);
			if (!(button instanceof HTMLButtonElement))
				throw new Error(`Missing control: ${action}`);
			return button;
		},
	};
};
