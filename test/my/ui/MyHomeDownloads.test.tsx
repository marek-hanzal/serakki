// @vitest-environment jsdom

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
