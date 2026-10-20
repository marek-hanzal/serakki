// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import type { MyCatalog } from "~/my/service/MyCatalog";
import { useCheckoutOfferController } from "~/my/ui/useCheckoutOfferController";
import { Effect } from "effect";
import { mini } from "../../stripe/http/MiniCheckout.test/fixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const catalog: MyCatalog = {
	readFx: Effect.die("Offer controls do not read catalogs"),
	readEntitlementsFx: Effect.die("Offer controls do not read ownership"),
	createCheckoutFx: () => Effect.die("Mounted Checkout owns creation"),
	refreshFx: Effect.die("Mounted Checkout owns reconciliation"),
	invalidateFx: Effect.void,
};
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});
const mountFn = async () => {
	const root = createRoot(document.createElement("div"));
	let controller: useCheckoutOfferController.Output | undefined;
	const Probe = (props: useCheckoutOfferController.Props) => {
		controller = useCheckoutOfferController(props);
		return null;
	};
	const renderFn = (product = mini) =>
		act(() =>
			root.render(
				<Probe
					catalog={catalog}
					product={product}
				/>,
			),
		);
	cleanups.push(() => act(async () => root.unmount()));
	await renderFn();
	return {
		renderFn,
		readFn: () => {
			if (controller === undefined) throw new Error("Missing offer controls");
			return controller;
		},
	};
};

it("requires a fresh rendered offer after Close and rejects the old dialog's Close on its successor", async () => {
	const f = await mountFn();
	const controls = f.readFn();
	await act(() => {
		controls.selectCurrencyFn("usd");
		controls.checkoutFn();
		controls.checkoutFn();
	});
	expect(f.readFn().selection?.currency).toBe("usd");
	const firstCloseFn = f.readFn().closeFn;
	const acceptedBuyFn = f.readFn().checkoutFn;
	await act(() => {
		firstCloseFn();
		controls.checkoutFn();
		acceptedBuyFn();
	});
	expect(f.readFn().selection).toBeUndefined();
	await act(() => f.readFn().checkoutFn());
	const successor = f.readFn().selection;
	expect(successor).toBeDefined();
	await act(() => firstCloseFn());
	expect(f.readFn().selection).toBe(successor);
	await act(() => f.readFn().closeFn());
	expect(f.readFn().selection).toBeUndefined();
});

it("retires saved Buy and currency controls when the same Product publishes a development offer", async () => {
	const f = await mountFn();
	const controls = f.readFn();
	await f.renderFn({
		...mini,
		stage: "development",
	});
	await act(() => {
		controls.selectCurrencyFn("usd");
		controls.checkoutFn();
	});
	expect(f.readFn().currency).toBe("eur");
	expect(f.readFn().selection).toBeUndefined();
});
