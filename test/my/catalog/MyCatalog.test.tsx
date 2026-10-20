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
import { useMyCatalogController } from "~/my/ui/useMyCatalogController";
import type { MyCatalog as Catalog } from "~/my/service/MyCatalog";
import { MyCatalogAtom } from "~/my/atom/MyCatalogAtom";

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
vi.mock("~/entitlement/serverfn/syncEntitlementsFn", () => ({
	syncEntitlementsFn: async () => [],
}));

vi.mock("~/entitlement/serverfn/readEntitlementsFn", () => ({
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
	readonly catalog: Catalog;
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
			router: getRouter(),
		};
		fixtures.push(fixture);
		return fixture;
	});
	return (
		<RouterContextProvider router={fixture.router}>
			<RegistryContext value={fixture.registry}>
				<Suspense fallback={<div data-ui="CatalogPending" />}>
					<CatalogProjection catalog={fixture.catalog} />
				</Suspense>
			</RegistryContext>
		</RouterContextProvider>
	);
}
function CatalogProjection({ catalog }: { readonly catalog: Catalog }) {
	const controller = useMyCatalogController({
		catalog,
	});
	return <MyCatalogView controller={controller} />;
}
afterEach(async () => {
	for (const { scope, registry, router } of fixtures.splice(0)) {
		registry.dispose();
		router.history.destroy();
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});

beforeEach(() => {
	vi.stubGlobal("fetch", publicFetchFn);
	rpc.productsFn.mockReset().mockResolvedValue([]);
	rpc.entitlementsFn.mockReset().mockResolvedValue([]);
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

it("discovers official CDN packs independently of Stripe Products and locks Mini unless both exact Features are granted", async () => {
	const catalogs = [
		createCatalogFn("https://public.example.test/", "premium", "Premium world"),
		createCatalogFn("https://premium.example.test/", "public", "Mini world"),
		createCatalogFn("https://third.example.test/", "community", "Community world"),
	];
	const premium = catalogs[0].games[0];
	premium.projectId = "serakki";
	premium.coverUrl = "https://public.example.test/catalog/serakki.avif";
	const mini = catalogs[1].games[0];
	mini.projectId = "serakki-mini";
	mini.runtime = "mini";
	mini.coverUrl = "https://premium.example.test/catalog/mini.avif";
	rpc.catalogFn.mockImplementation(async ({ data }) => {
		const catalog = catalogs.find((candidate) => candidate.url === data.url);
		if (!catalog) throw new Error("Unexpected source");
		return catalog;
	});
	rpc.productsFn.mockRejectedValue(new Error("Offers are not game discovery."));
	const features = [
		"serakki",
		"serapack-serakki",
		"mini",
	];
	rpc.entitlementsFn.mockImplementation(async () =>
		features.map((feature) => ({
			product: "only-full-product",
			code: "serakki",
			feature,
		})),
	);
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	try {
		await act(async () => {
			root.render(
				<MyCatalog
					catalogUrls={catalogs.map(({ url }) => url)}
					fetchFn={fetch}
				/>,
			);
			await flushFn();
		});
		const readMiniFn = () => element.querySelector('[data-ui-project-id="serakki-mini"]');
		expect(element.querySelectorAll("[data-ui-project-id]")).toHaveLength(2);
		expect(element.querySelector('[data-ui-project-id="serakki"]')).toBeInstanceOf(
			HTMLAnchorElement,
		);
		expect(readMiniFn()).toBeInstanceOf(HTMLElement);
		expect(readMiniFn()).not.toBeInstanceOf(HTMLAnchorElement);
		expect(readMiniFn()?.querySelector("img")?.getAttribute("src")).toBe(mini.coverUrl);
		expect(readMiniFn()?.textContent).toBe(mini.title);
		const fixture = fixtures[0];
		features.push("serapack-mini");
		await act(async () => {
			await Effect.runPromise(fixture.catalog.invalidateFx);
			fixture.registry.refresh(MyCatalogAtom(fixture.catalog));
			await flushFn();
		});
		expect(readMiniFn()).toBeInstanceOf(HTMLAnchorElement);
		features.splice(features.indexOf("mini"), 1);
		await act(async () => {
			await Effect.runPromise(fixture.catalog.invalidateFx);
			fixture.registry.refresh(MyCatalogAtom(fixture.catalog));
			await flushFn();
		});
		expect(readMiniFn()).not.toBeInstanceOf(HTMLAnchorElement);
		expect(element.querySelectorAll("[data-ui-project-id]")).toHaveLength(2);
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});

it("retains successful source cards when another CDN is unavailable and retires pending retries with the document", async () => {
	const catalogUrls = [
		"https://one.example.test/",
		"https://two.example.test/",
	];
	const pending: AbortSignal[] = [];
	rpc.catalogFn.mockImplementation(async ({ data: { url }, signal }) => {
		if (pending.length === 0 && url === catalogUrls[0])
			return createCatalogFn(url, "premium", "Available world");
		if (pending.length === 0 && url === catalogUrls[1]) throw new Error("Source offline");
		pending.push(signal);
		return new Promise(() => undefined);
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
			element.querySelector("[data-ui-project-id]")?.getAttribute("data-ui-catalog-url"),
		).toBe(catalogUrls[0]);
		expect(element.querySelector('[data-ui="MyCatalogError"]')).not.toBeNull();
		rpc.catalogFn.mockImplementation(async ({ signal }) => {
			pending.push(signal);
			return new Promise(() => undefined);
		});
		await act(async () => {
			clickFn(element, '[data-action="retry loading game catalog"]');
			await flushFn();
		});
		expect(pending).toHaveLength(2);
		await act(async () => {
			root.unmount();
			for (const { scope } of fixtures)
				await Effect.runPromise(Scope.close(scope, Exit.void));
		});
		expect(pending.every((signal) => signal.aborted)).toBe(true);
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});

it("shows published packs without play links when account ownership cannot be read", async () => {
	rpc.entitlementsFn.mockRejectedValue(new Error("Ownership unavailable"));
	rpc.catalogFn.mockResolvedValue(
		createCatalogFn("https://packs.example.test/", "premium", "Published world"),
	);
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	try {
		await act(async () => {
			root.render(
				<MyCatalog
					catalogUrls={[
						"https://packs.example.test/",
					]}
					fetchFn={fetch}
				/>,
			);
			await flushFn();
		});
		expect(element.querySelector('[data-ui="MyLicenseError"]')).not.toBeNull();
		expect(element.querySelector("[data-ui-project-id]")).not.toBeNull();
		expect(element.querySelector('[data-action^="play serapack"]')).toBeNull();
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});
