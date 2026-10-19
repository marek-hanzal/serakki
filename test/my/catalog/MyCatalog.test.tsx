// @vitest-environment jsdom
import { act, Suspense, useState } from "react";
import { RegistryContext } from "@effect/atom-react";
import { RouterContextProvider } from "@tanstack/react-router";
import { getRouter } from "~/router";
import { Effect, Exit, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import { MyCatalog as MyCatalogView } from "../../../src/my/ui/MyCatalog";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import type { useMyCatalogController } from "~/my/ui/useMyCatalogController";

const rpc = vi.hoisted(() => ({
	productsFn: vi.fn<() => Promise<ProductSchema.Type[]>>(),
	entitlementsFn: vi.fn<() => Promise<EntitlementSchema.Type[]>>(),
	catalogFn:
		vi.fn<
			(input: {
				readonly data: {
					readonly url: string;
				};
				readonly signal: AbortSignal;
			}) => Promise<PackCatalogSchema.Type>
		>(),
}));
vi.mock("~/entitlement/serverfn/EntitlementServerFns", () => ({
	syncEntitlementsFn: async () => [],
	readEntitlementsFn: rpc.entitlementsFn,
}));

const publicFetchFn: typeof fetch = async (input, init) => {
	if (String(input).endsWith("/catalog/stripe.json"))
		return Response.json(await rpc.productsFn());
	if (init?.signal == null) throw new Error("Catalog reads require cancellation.");
	return Response.json(
		await rpc.catalogFn({
			data: {
				url: new URL("../../", String(input)).href,
			},
			signal: init.signal,
		}),
	);
};

const fixtures: {
	readonly scope: Scope.Closeable;
	readonly registry: AtomRegistry.AtomRegistry;
	readonly router: ReturnType<typeof getRouter>;
}[] = [];
function MyCatalog(props: {
	readonly catalogUrls: readonly string[];
	readonly fetchFn: typeof fetch;
	readonly initialChannel?: useMyCatalogController.Channel;
}) {
	const [fixture] = useState(() => {
		const scope = Scope.makeUnsafe();
		const registry = AtomRegistry.make();
		const catalog = Effect.runSync(
			createMyCatalogFx(props).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		const fixture = {
			scope,
			registry,
			catalog,
			router: getRouter(),
		};
		fixtures.push(fixture);
		return fixture;
	});
	return (
		<RouterContextProvider router={fixture.router}>
			<RegistryContext value={fixture.registry}>
				<Suspense fallback={<div data-ui="CatalogPending" />}>
					<MyCatalogView
						catalog={fixture.catalog}
						initialChannel={props.initialChannel ?? "premium"}
					/>
				</Suspense>
			</RegistryContext>
		</RouterContextProvider>
	);
}
afterEach(async () => {
	for (const { scope, registry, router } of fixtures.splice(0)) {
		registry.dispose();
		router.history.destroy();
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

const products: ProductSchema.Type[] = [
	{
		id: "prod_premium",
		license: "premium-license",
		stage: "development",
		kind: "application",
		pack: "shared-game",
		type: "premium",
		name: "Premium offer",
		prices: [],
		discount: null,
	},
	{
		id: "prod_public",
		license: "public-license",
		stage: "released",
		kind: "application",
		pack: "shared-game",
		type: "public",
		name: "Public offer",
		prices: [],
		discount: null,
	},
];

beforeEach(() => {
	vi.stubGlobal("fetch", publicFetchFn);
	rpc.productsFn.mockResolvedValue(products);
	rpc.entitlementsFn.mockResolvedValue([]);
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const createCatalogFn = (
	url: string,
	channel: PackCatalogSchema.Type["channel"],
	title: string,
): PackCatalogSchema.Type => ({
	url,
	channel,
	games: [
		{
			projectId: "shared-game",
			title,
			runtime: "game",
			version: "1.0",
			hash: "a".repeat(64),
			packUrl: `${url}shared-game/pack.json`,
		},
	],
});

const flushFn = () => new Promise((resolveFn) => setTimeout(resolveFn, 0));
const clickFn = (element: HTMLElement, selector: string) => {
	const button = element.querySelector(selector);
	if (!(button instanceof HTMLButtonElement)) throw new Error("Missing catalog control.");
	button.click();
};

it("projects all owned Products once across channels without confusing equal pack IDs or refetching on tab changes", async () => {
	rpc.productsFn.mockResolvedValue([
		...products,
		{
			...products[0],
			id: "prod_unowned",
			name: "Unowned offer",
		},
	]);
	rpc.entitlementsFn.mockResolvedValue([
		{
			product: "prod_premium",
			code: "premium-license",
			feature: "serakki",
		},
		{
			product: "prod_premium",
			code: "premium-license",
			feature: "studio",
		},
		{
			product: "prod_public",
			code: "public-license",
			feature: "mini",
		},
		{
			product: "prod_archived",
			code: "retired-pack",
			feature: "older-expansion",
		},
	]);
	const catalogs = [
		createCatalogFn("https://one.example.test/", "premium", "Premium world"),
		createCatalogFn("https://two.example.test/", "public", "Free world"),
		createCatalogFn("https://three.example.test/", "community", "Community world"),
	];
	rpc.catalogFn.mockImplementation(async ({ data }) => {
		const catalog = catalogs.find((candidate) => candidate.url === data.url);
		if (catalog === undefined) throw new Error("Unexpected catalog source.");
		return catalog;
	});
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	try {
		await act(async () => {
			root.render(
				<MyCatalog
					catalogUrls={catalogs.map((catalog) => catalog.url)}
					fetchFn={fetch}
					initialChannel="my"
				/>,
			);
			await flushFn();
		});
		const cards = element.querySelectorAll('[data-ui="ArtworkCard"]');
		expect(
			[
				...cards,
			].map((card) => card.getAttribute("data-ui-product-id")),
		).toEqual([
			"prod_premium",
			"prod_public",
			"prod_archived",
		]);
		expect(
			[
				...cards,
			].map((card) => card.getAttribute("data-ui-catalog-url")),
		).toEqual([
			catalogs[0].url,
			catalogs[1].url,
			null,
		]);
		expect(cards[2]?.textContent).toContain("retired-pack");
		expect(
			cards[0]?.querySelector('a[data-action="play serapack shared-game"]'),
		).not.toBeNull();
		expect(cards[2]?.querySelector('[data-ui="MyProductOwnership"]')?.textContent).toBe(
			"Owned",
		);
		await act(async () => clickFn(element, '[data-ui-channel="premium"]'));
		expect(element.textContent).toContain("Unowned offer");
		await act(async () => clickFn(element, '[data-ui-channel="my"]'));
		expect(element.querySelectorAll('[data-ui="ArtworkCard"]')).toHaveLength(3);
		expect(element.textContent).not.toContain("Unowned offer");
		expect(rpc.productsFn).toHaveBeenCalledTimes(1);
		expect(rpc.entitlementsFn).toHaveBeenCalledTimes(1);
		expect(rpc.catalogFn).toHaveBeenCalledTimes(3);
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});

it("uses Stripe offers and ownership while preserving exact pack provenance and independent community discovery", async () => {
	rpc.entitlementsFn.mockResolvedValue([
		{
			code: "premium-license",
			product: "prod_premium",
			feature: "studio",
		},
	]);
	const catalogs = [
		createCatalogFn("https://premium.example.test/", "public", "Free world"),
		createCatalogFn("https://community.example.test/", "premium", "Premium world"),
		createCatalogFn("https://free.example.test/", "community", "Community world"),
	];
	const catalogUrls = catalogs.map((catalog) => catalog.url);
	rpc.catalogFn.mockImplementation(async ({ data }) => {
		const catalog = catalogs.find((catalog) => catalog.url === data.url);
		if (catalog === undefined) throw new Error("Unexpected catalog source.");
		return catalog;
	});
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	try {
		await act(async () => {
			root.render(
				<MyCatalog
					catalogUrls={catalogUrls}
					fetchFn={fetch}
				/>,
			);
			await flushFn();
		});
		expect(rpc.catalogFn).toHaveBeenCalledTimes(3);
		const readCardFn = () => {
			const card = element.querySelector('[data-ui="ArtworkCard"]');
			if (card === null) throw new Error("Missing discovered game.");
			return card;
		};
		expect(readCardFn().textContent).toContain("Premium offer");
		expect(readCardFn().textContent).toContain("Owned");
		expect(element.textContent).not.toContain("Premium world");
		expect(readCardFn().getAttribute("data-ui-catalog-url")).toBe(catalogUrls[1]);
		expect(readCardFn().getAttribute("data-ui-project-id")).toBe("shared-game");
		await act(async () => clickFn(element, '[data-ui-channel="public"]'));
		expect(readCardFn().textContent).toContain("Public offer");
		expect(readCardFn().textContent).toContain("Not owned");
		expect(readCardFn().getAttribute("data-ui-catalog-url")).toBe(catalogUrls[0]);
		await act(async () => clickFn(element, '[data-ui-channel="community"]'));
		expect(readCardFn().textContent).toContain("Community world");
		expect(readCardFn().getAttribute("data-ui-catalog-url")).toBe(catalogUrls[2]);
		expect(rpc.catalogFn).toHaveBeenCalledTimes(3);
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});

it("keeps partial results usable and aborts superseded retries and document retirement", async () => {
	const catalogUrls = [
		"https://one.example.test/",
		"https://two.example.test/",
	];
	const pending: {
		readonly signal: AbortSignal;
		readonly resolveFn: (response: PackCatalogSchema.Type) => void;
		readonly url: string;
	}[] = [];
	let calls = 0;
	rpc.catalogFn.mockImplementation(async ({ data: { url }, signal }) => {
		calls += 1;
		if (calls === 1) return createCatalogFn(url, "premium", "Available world");
		if (calls === 2) throw new Error("Source offline.");
		if (calls >= 5 && calls <= 6) return createCatalogFn(url, "premium", "Current world");
		return new Promise<PackCatalogSchema.Type>((resolveFn) =>
			pending.push({
				signal,
				resolveFn,
				url,
			}),
		);
	});
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	try {
		await act(async () => {
			root.render(
				<MyCatalog
					catalogUrls={catalogUrls}
					fetchFn={fetch}
				/>,
			);
			await flushFn();
		});
		expect(
			element.querySelector('[data-ui="ArtworkCard"]')?.getAttribute("data-ui-catalog-url"),
		).toBe(catalogUrls[0]);
		expect(element.querySelector('[data-ui="MyCatalogError"]')).not.toBeNull();
		await act(async () => {
			clickFn(element, '[data-ui="MyCatalogRetry"]');
			await flushFn();
		});
		expect(pending).toHaveLength(2);
		await act(async () => {
			clickFn(element, '[data-ui="EditorSectionNavigationAction"] button');
			await flushFn();
		});
		expect(pending.every(({ signal }) => signal.aborted)).toBe(true);
		expect(element.querySelector('[data-ui="MyCatalogError"]')).toBeNull();
		await act(async () => {
			for (const { url, resolveFn } of pending)
				resolveFn(createCatalogFn(url, "premium", "Stale world"));
			await flushFn();
		});
		expect(
			element.querySelector('[data-ui="ArtworkCard"]')?.getAttribute("data-ui-catalog-url"),
		).toBe(catalogUrls[0]);
		expect(element.querySelector('[data-ui="MyGameCatalog"]')?.textContent).not.toContain(
			"Stale world",
		);
		await act(async () => {
			clickFn(element, '[data-ui="EditorSectionNavigationAction"] button');
			await flushFn();
		});
		expect(pending.slice(2).every(({ signal }) => !signal.aborted)).toBe(true);
		await act(async () => {
			root.unmount();
			for (const { scope } of fixtures)
				await Effect.runPromise(Scope.close(scope, Exit.void));
		});
		expect(pending.slice(2)).toHaveLength(2);
		expect(pending.slice(2).every(({ signal }) => signal.aborted)).toBe(true);
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});

it("never infers offers or missing ownership from a failed Stripe read and admits a successful retry", async () => {
	rpc.productsFn.mockRejectedValueOnce(new Error("Provider unavailable."));
	rpc.entitlementsFn.mockRejectedValueOnce(new Error("Ownership unavailable."));
	const catalogUrls = [
		"https://packs.example.test/",
	];
	rpc.catalogFn.mockResolvedValue(createCatalogFn(catalogUrls[0], "premium", "Unlisted pack"));
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	try {
		await act(async () => {
			root.render(
				<MyCatalog
					catalogUrls={catalogUrls}
					fetchFn={fetch}
					initialChannel="my"
				/>,
			);
			await flushFn();
		});
		expect(element.querySelector('[data-ui="MyProductError"]')).not.toBeNull();
		expect(element.querySelector('[data-ui="MyLicenseError"]')).not.toBeNull();
		expect(element.querySelector('[data-ui="ArtworkCard"]')).toBeNull();
		await act(async () => {
			clickFn(element, '[data-ui="EditorSectionNavigationAction"] button');
			await flushFn();
		});
		expect(element.querySelector('[data-ui="MyProductError"]')).toBeNull();
		expect(element.querySelector('[data-ui="MyLicenseError"]')).toBeNull();
		expect(element.querySelector('[data-ui="ArtworkCard"]')).toBeNull();
		await act(async () => clickFn(element, '[data-ui-channel="premium"]'));
		expect(element.querySelector('[data-ui="ArtworkCard"]')?.textContent).toContain(
			"Not owned",
		);
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});
