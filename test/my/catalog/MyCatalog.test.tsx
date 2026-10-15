// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import { MyCatalog } from "../../../src/my/ui/MyCatalog";

const rpc = vi.hoisted(() => ({
	catalogFn:
		vi.fn<
			(input: {
				readonly data: {
					readonly url: string;
				};
				readonly signal: AbortSignal;
			}) => Promise<PackCatalogSchema.Type>
		>(),
	licensesFn: vi.fn<() => Promise<readonly never[]>>(),
}));
vi.mock("~/pack-catalog/serverfn/PackCatalogServerFns", () => ({
	packCatalogFn: rpc.catalogFn,
}));
vi.mock("~/license/serverfn/LicenseServerFns", () => ({
	userLicensesFn: rpc.licensesFn,
}));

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

it("groups actual source metadata independently of host names and preserves pack provenance", async () => {
	const catalogs = [
		createCatalogFn("https://premium.example.test/", "public", "Free world"),
		createCatalogFn("https://community.example.test/", "premium", "Premium world"),
		createCatalogFn("https://free.example.test/", "community", "Community world"),
	];
	const catalogUrls = catalogs.map((catalog) => catalog.url);
	rpc.licensesFn.mockResolvedValue([]);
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
		expect(rpc.licensesFn).toHaveBeenCalledTimes(1);
		const readCardFn = () => {
			const card = element.querySelector('[data-ui="ArtworkCard"]');
			if (card === null) throw new Error("Missing discovered game.");
			return card;
		};
		expect(readCardFn().textContent).toContain("Premium world");
		expect(readCardFn().getAttribute("data-ui-catalog-url")).toBe(catalogUrls[1]);
		expect(readCardFn().getAttribute("data-ui-project-id")).toBe("shared-game");
		await act(async () => clickFn(element, '[data-ui-channel="public"]'));
		expect(readCardFn().textContent).toContain("Free world");
		expect(readCardFn().getAttribute("data-ui-catalog-url")).toBe(catalogUrls[0]);
		await act(async () => clickFn(element, '[data-ui-channel="community"]'));
		expect(readCardFn().textContent).toContain("Community world");
		expect(readCardFn().getAttribute("data-ui-catalog-url")).toBe(catalogUrls[2]);
		expect(rpc.catalogFn).toHaveBeenCalledTimes(3);
		expect(rpc.licensesFn).toHaveBeenCalledTimes(1);
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});

it("keeps partial results usable and aborts superseded retries and retired discovery", async () => {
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
	rpc.licensesFn.mockResolvedValue([]);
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
		expect(element.querySelector('[data-ui="ArtworkCard"]')?.textContent).toContain(
			"Available world",
		);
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
		expect(element.querySelector('[data-ui="MyGameCatalog"]')?.textContent).toContain(
			"Current world",
		);
		expect(element.querySelector('[data-ui="MyGameCatalog"]')?.textContent).not.toContain(
			"Stale world",
		);
		await act(async () => {
			clickFn(element, '[data-ui="EditorSectionNavigationAction"] button');
			await flushFn();
		});
		expect(pending.slice(2).every(({ signal }) => !signal.aborted)).toBe(true);
		await act(() => root.unmount());
		expect(pending.slice(2)).toHaveLength(2);
		expect(pending.slice(2).every(({ signal }) => signal.aborted)).toBe(true);
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});
