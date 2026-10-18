// @vitest-environment jsdom
import { act, Suspense, useState } from "react";
import { RegistryContext } from "@effect/atom-react";
import { Effect, Exit, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import { MyCatalog as MyCatalogView } from "../../../src/my/ui/MyCatalog";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import type { LicenseSchema } from "~/stripe/schema/LicenseSchema";

const rpc = vi.hoisted(() => ({
	productsFn: vi.fn<() => Promise<ProductSchema.Type[]>>(),
	licensesFn: vi.fn<() => Promise<LicenseSchema.Type[]>>(),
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
vi.mock("~/stripe/serverfn/StripeServerFns", () => ({
	stripeLicensesFn: rpc.licensesFn,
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
}[] = [];
function MyCatalog(props: {
	readonly catalogUrls: readonly string[];
	readonly fetchFn: typeof fetch;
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
		};
		fixtures.push(fixture);
		return fixture;
	});
	return (
		<RegistryContext value={fixture.registry}>
			<Suspense fallback={<div data-ui="CatalogPending" />}>
				<MyCatalogView catalog={fixture.catalog} />
			</Suspense>
		</RegistryContext>
	);
}
afterEach(async () => {
	for (const { scope, registry } of fixtures.splice(0)) {
		registry.dispose();
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

const products: ProductSchema.Type[] = [
	{
		id: "prod_premium",
		license: "premium-license",
		kind: "serapack",
		pack: "shared-game",
		type: "premium",
		name: "Premium offer",
		prices: [],
	},
	{
		id: "prod_public",
		license: "public-license",
		kind: "serapack",
		pack: "shared-game",
		type: "public",
		name: "Public offer",
		prices: [],
	},
	{
		id: "prod_studio",
		license: "studio",
		kind: "service",
		type: "premium",
		name: "Studio offer",
		prices: [],
	},
];

beforeEach(() => {
	vi.stubGlobal("fetch", publicFetchFn);
	rpc.productsFn.mockResolvedValue(products);
	rpc.licensesFn.mockResolvedValue([]);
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

it("uses Stripe offers and ownership while preserving exact pack provenance and independent community discovery", async () => {
	rpc.licensesFn.mockResolvedValue([
		{
			license: "premium-license",
			product: "prod_premium",
			purchase: "cs_owned",
			pack: "shared-game",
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
		expect(element.textContent).toContain("Studio offer");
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
	rpc.licensesFn.mockRejectedValueOnce(new Error("Ownership unavailable."));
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
		expect(element.querySelector('[data-ui="ArtworkCard"]')?.textContent).toContain(
			"Not owned",
		);
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});
