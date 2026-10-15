// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import type { UserLicenseSchema } from "~/license/schema/UserLicenseSchema";
import { MyCatalog } from "../../../src/my/ui/MyCatalog";

const rpc = vi.hoisted(() => ({
	catalogFn: vi.fn<() => Promise<PackCatalogSchema.Type>>(),
	licensesFn:
		vi.fn<
			(input: { readonly signal: AbortSignal }) => Promise<readonly UserLicenseSchema.Type[]>
		>(),
}));
vi.mock("~/pack-catalog/serverfn/PackCatalogServerFns", () => ({
	packCatalogFn: rpc.catalogFn,
}));
vi.mock("~/license/serverfn/LicenseServerFns", () => ({
	userLicensesFn: rpc.licensesFn,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("joins exact licenses, discards stale reads, and keeps unavailable license data distinct from missing grants", async () => {
	const catalogUrls = [
		"https://premium.example.test/",
	];
	const pending: {
		signal: AbortSignal;
		resolveFn: (value: readonly UserLicenseSchema.Type[]) => void;
	}[] = [];
	let unavailable = false;
	rpc.licensesFn.mockImplementation(async ({ signal }) => {
		if (unavailable) throw new Error("License read unavailable.");
		return new Promise<readonly UserLicenseSchema.Type[]>((resolveFn) =>
			pending.push({
				signal,
				resolveFn,
			}),
		);
	});
	rpc.catalogFn.mockResolvedValue({
		url: catalogUrls[0],
		channel: "premium",
		games: [
			"serakki",
			"serakki-mini",
		].map((projectId) => ({
			projectId,
			title: projectId,
			runtime: "game",
			version: "1.0",
			hash: "a".repeat(64),
			packUrl: `${catalogUrls[0]}${projectId}/pack.json`,
		})),
	});
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	const readLicenseFn = (id: string) =>
		element.querySelector(`[data-ui-project-id="${id}"] [data-ui="MyCatalogLicense"]`);
	const flushFn = () => new Promise((resolveFn) => setTimeout(resolveFn, 0));
	const refreshFn = () => {
		const button = element.querySelector('[data-ui="EditorSectionNavigationAction"] button');
		if (!(button instanceof HTMLButtonElement)) throw new Error("Missing refresh.");
		button.click();
	};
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
		expect(pending).toHaveLength(1);
		expect(readLicenseFn("serakki")?.getAttribute("data-ui-status")).toBe("loading");
		await act(async () => {
			refreshFn();
			await flushFn();
		});
		expect(pending[0].signal.aborted).toBe(true);
		const from = "2099-01-01T00:00:00.000Z";
		await act(async () => {
			pending[1].resolveFn([
				{
					license: "serakki",
					from: new Date(from),
					to: null,
				},
			]);
			await flushFn();
		});
		expect(readLicenseFn("serakki")?.getAttribute("data-ui-status")).toBe("scheduled");
		expect(readLicenseFn("serakki")?.querySelector("time")?.dateTime).toBe(from);
		expect(readLicenseFn("serakki-mini")?.getAttribute("data-ui-status")).toBe("missing");
		await act(async () => {
			pending[0].resolveFn([
				{
					license: "serakki-mini",
					from: null,
					to: null,
				},
			]);
			await flushFn();
		});
		expect(readLicenseFn("serakki")?.getAttribute("data-ui-status")).toBe("scheduled");
		expect(readLicenseFn("serakki-mini")?.getAttribute("data-ui-status")).toBe("missing");
		unavailable = true;
		await act(async () => {
			refreshFn();
			await flushFn();
		});
		expect(readLicenseFn("serakki")?.getAttribute("data-ui-status")).toBe("error");
		expect(element.querySelectorAll('[data-ui="ArtworkCard"]')).toHaveLength(2);
		await act(async () => {
			unavailable = false;
			refreshFn();
			await flushFn();
		});
		await act(() => root.unmount());
		expect(pending[2].signal.aborted).toBe(true);
	} finally {
		await act(() => root.unmount());
		element.remove();
	}
});
