// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import { MyCatalog } from "../../../web/my/src/launcher/ui/MyCatalog";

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
	const fetchFn = vi.fn<typeof fetch>(async (input) => {
		const target = new URL(String(input));
		if (target.pathname === "/api/licenses") return Response.json([]);
		expect(target.origin + target.pathname).toBe("https://api.example.test/api/catalog");
		const catalog = catalogs.find((catalog) => catalog.url === target.searchParams.get("url"));
		if (catalog === undefined) throw new Error("Unexpected catalog source.");
		return Response.json(catalog);
	});
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	try {
		await act(async () => {
			root.render(
				<MyCatalog
					apiUrl="https://api.example.test/api"
					catalogUrls={catalogUrls}
					fetchFn={fetchFn}
				/>,
			);
			await flushFn();
		});
		expect(fetchFn).toHaveBeenCalledTimes(4);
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
		expect(fetchFn).toHaveBeenCalledTimes(4);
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
		readonly resolveFn: (response: Response) => void;
		readonly url: string;
	}[] = [];
	let calls = 0;
	const fetchFn = vi.fn<typeof fetch>(async (input, init) => {
		if (new URL(String(input)).pathname === "/api/licenses") return Response.json([]);
		calls += 1;
		const url = new URL(String(input)).searchParams.get("url");
		const signal = init?.signal;
		if (url === null || signal === undefined || signal === null)
			throw new Error("Missing discovery identity or signal.");
		if (calls === 1) return Response.json(createCatalogFn(url, "premium", "Available world"));
		if (calls === 2) throw new Error("Source offline.");
		if (calls >= 5 && calls <= 6)
			return Response.json(createCatalogFn(url, "premium", "Current world"));
		return new Promise<Response>((resolveFn) =>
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
					apiUrl="https://api.example.test/api"
					catalogUrls={catalogUrls}
					fetchFn={fetchFn}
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
				resolveFn(Response.json(createCatalogFn(url, "premium", "Stale world")));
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
