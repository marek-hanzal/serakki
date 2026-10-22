// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { MyCatalog } from "~/my/service/MyCatalog";
import { useCheckoutController } from "~/my/ui/useCheckoutController";
import { checkout, sdk } from "./Checkout.test/fixture";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});

const mountFn = async () => {
	const refreshFn = vi.fn();
	const catalog: MyCatalog = {
		createCheckoutFx: () => Effect.succeed(checkout),
		refreshFx: Effect.sync(refreshFn),
		readFx: Effect.die("Checkout only invalidates the catalog projection"),
		readEntitlementsFx: Effect.succeed([]),
		invalidateFx: Effect.void,
	};
	const registries = [
		AtomRegistry.make(),
		AtomRegistry.make(),
	];
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	let controller: useCheckoutController.Output | undefined;
	const Probe = ({ completeFx }: { readonly completeFx: Effect.Effect<void> }) => {
		controller = useCheckoutController({
			catalog,
			license: "serakki-mini",

			onCompleteFx: completeFx,
		});
		return <div ref={controller.elementFn} />;
	};
	const renderFn = (registry = registries[0], completeFx = Effect.void) =>
		act(async () =>
			root.render(
				<RegistryContext value={registry}>
					<Probe completeFx={completeFx} />
				</RegistryContext>,
			),
		);
	cleanups.push(async () => {
		await act(() => root.unmount());
		for (const registry of registries) registry.dispose();
		element.remove();
	});
	await renderFn();
	const readFn = () => {
		if (controller === undefined) throw new Error("Missing controller");
		return controller;
	};
	await vi.waitFor(() => expect(readFn().result._tag).toBe("Success"));
	return {
		renderFn,
		readFn,
		registries,
		refreshFn,
	};
};

it("rejects retained recovery before reading the retired Atom after continuation replacement", async () => {
	const f = await mountFn();
	const retainedRefreshFn = f.readFn().refreshFn;
	const retainedRetryFn = f.readFn().retryFn;
	await f.renderFn(
		f.registries[0],
		Effect.sync(() => {}),
	);
	await vi.waitFor(() => expect(sdk.confirmFn).toHaveBeenCalledTimes(2));
	const readFn = vi.spyOn(f.registries[0], "get");
	await act(() => {
		retainedRefreshFn();
		retainedRetryFn();
	});
	expect(readFn).not.toHaveBeenCalled();
	expect(f.refreshFn).toHaveBeenCalledTimes(2);
});

it("rejects retained recovery after registry replacement and disposal", async () => {
	const f = await mountFn();
	const retainedRefreshFn = f.readFn().refreshFn;
	const retainedRetryFn = f.readFn().retryFn;
	await f.renderFn(f.registries[1]);
	await vi.waitFor(() => expect(sdk.confirmFn).toHaveBeenCalledTimes(2));
	f.registries[0].dispose();
	expect(() => retainedRefreshFn()).not.toThrow();
	expect(() => retainedRetryFn()).not.toThrow();
	expect(f.refreshFn).toHaveBeenCalledTimes(2);
});
