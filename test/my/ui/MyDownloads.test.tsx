// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { Effect, Result } from "effect";
import { act, Suspense, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MyDownloads } from "~/my/ui/MyDownloads";
import { MyCatalogAtom } from "~/my/atom/MyCatalogAtom";
import type { MyCatalog } from "~/my/service/MyCatalog";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";

const checkoutFn = vi.hoisted(() => vi.fn(() => <span>Purchase</span>));
vi.mock("~/my/ui/Checkout", () => ({
	Checkout: checkoutFn,
}));
vi.mock("~/desktop-download/ui/DesktopDownloadButton", () => ({
	DesktopDownloadButton: ({
		disabled,
		children,
	}: PropsWithChildren<{
		readonly disabled?: boolean;
	}>) => <button disabled={disabled}>{children}</button>,
}));

it("never offers a second purchase as a repair for an owned Product missing desktop access", async () => {
	let entitlements: EntitlementSchema.Type[] = [
		{
			product: "prod_serakki",
			code: "serakki",
			feature: "serakki",
		},
	];
	const catalog: MyCatalog = {
		readEntitlementsFx: Effect.sync(() => entitlements),
		readFx: Effect.sync(() => ({
			sources: [],
			products: Result.succeed([
				{
					id: "prod_serakki",
					license: "serakki",
					stage: "released",
					name: "Serakki",
					kind: "application",
					type: "premium",
					pack: "serakki",
					discount: null,
					prices: [
						{
							id: "price_usd",
							currency: "usd",
							amount: 2400,
						},
						{
							id: "price_eur",
							currency: "eur",
							amount: 2400,
						},
					],
				},
			]),
			entitlements: Result.succeed(entitlements),
		})),
		refreshFx: Effect.void,
		invalidateFx: Effect.void,
		createCheckoutFx: () => Effect.die("Unexpected Checkout"),
	};
	const registry = AtomRegistry.make();
	const container = document.createElement("div");
	const root = createRoot(container);
	Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
	try {
		await act(async () => {
			root.render(
				<RegistryContext value={registry}>
					<Suspense>
						<MyDownloads catalog={catalog} />
					</Suspense>
				</RegistryContext>,
			);
		});
		expect(
			[
				...container.querySelectorAll("button"),
			].every((button) => button.disabled),
		).toBe(true);
		expect(checkoutFn).not.toHaveBeenCalled();
		entitlements = [];
		await act(async () => {
			registry.refresh(MyCatalogAtom(catalog));
		});
		expect(checkoutFn).toHaveBeenCalledOnce();
	} finally {
		await act(async () => root.unmount());
		registry.dispose();
	}
});
