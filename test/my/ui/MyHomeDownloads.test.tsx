// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { mountEntryFn } from "./MyMiniEntry.test/fixture";

const rpc = vi.hoisted(() => ({
	readFn: vi.fn<() => Promise<EntitlementSchema.Type[]>>(),
}));
vi.mock("~/entitlement/serverfn/readEntitlementsFn", () => ({
	readEntitlementsFn: rpc.readFn,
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

it.each([
	{
		edition: "serakki",
		runtime: "serakki",
		oppositeDesktop: "desktop-mini",
		desktopCode: "serakki-mini",
		owner: "MySerakkiHome",
	},
	{
		edition: "mini",
		runtime: "mini",
		oppositeDesktop: "desktop-serakki",
		desktopCode: "serakki",
		owner: "MyMiniHome",
	},
])(
	"keeps $edition downloads unavailable with only the opposite edition's desktop access",
	async ({ edition, runtime, oppositeDesktop, desktopCode, owner }) => {
		rpc.readFn.mockReset().mockResolvedValue([
			{
				product: "serakki-product",
				code: "serakki",
				feature: runtime,
			},
			{
				product: `${desktopCode}-product`,
				code: desktopCode,
				feature: oppositeDesktop,
			},
		]);
		const fixture = await mountEntryFn(`/my/${edition}/home`);
		try {
			await vi.waitFor(() =>
				expect(fixture.container.querySelector(`[data-ui="${owner}"]`)).not.toBeNull(),
			);
			expect(fixture.container.querySelector('[data-action^="download "]')).toBeNull();
			expect(rpc.readFn).toHaveBeenCalledOnce();
			expect(fixture.auth.fetchFn).not.toHaveBeenCalled();
			if (edition === "mini") expect(fixture.publicFetchFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);

it.each([
	{
		edition: "serakki",
		code: "serakki",
		runtime: "serakki",
		owner: "MySerakkiDownloads",
	},
	{
		edition: "mini",
		code: "serakki-mini",
		runtime: "mini",
		owner: "MyMiniDownloads",
	},
])(
	"issues $edition primary and alternative files through the admitted account from its Home",
	async ({ edition, code, runtime, owner }) => {
		rpc.readFn.mockReset().mockResolvedValue([
			{
				product: "edition-product",
				code,
				feature: runtime,
			},
			{
				product: "edition-product",
				code,
				feature: `desktop-${edition}`,
			},
		]);
		const fixture = await mountEntryFn(`/my/${edition}/home`);
		try {
			await vi.waitFor(() =>
				expect(fixture.container.querySelector(`[data-ui="${owner}"]`)).not.toBeNull(),
			);
			expect(fixture.auth.fetchFn).not.toHaveBeenCalled();
			// The existing issuer owns live re-admission and transfer; this boundary proves its exact inputs.
			vi.mocked(fixture.auth.fetchFn).mockResolvedValue(
				new Response(null, {
					status: 403,
				}),
			);
			for (const file of [
				`${code}-windows-x64.exe`,
				`${code}-linux-arm64.AppImage`,
			]) {
				const button = fixture.container.querySelector(`[data-action="download ${file}"]`);
				if (!(button instanceof HTMLButtonElement)) throw new Error("Download is missing.");
				await act(async () => button.click());
				const [url, request] = vi.mocked(fixture.auth.fetchFn).mock.lastCall ?? [];
				expect(url).toBe("/api/my/download");
				expect(request?.method).toBe("POST");
				expect(JSON.parse(String(request?.body))).toEqual({
					file,
					source: `/my/${edition}/home`,
				});
			}
			expect(fixture.auth.fetchFn).toHaveBeenCalledTimes(2);
			expect(rpc.readFn).toHaveBeenCalledOnce();
			if (edition === "mini") expect(fixture.publicFetchFn).not.toHaveBeenCalled();
			expect(fixture.enterGameFn).not.toHaveBeenCalled();
		} finally {
			await fixture.closeFn();
		}
	},
);
