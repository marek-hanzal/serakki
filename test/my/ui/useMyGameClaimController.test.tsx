// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vitest";

import type { MyCatalog } from "~/my/service/MyCatalog";
import type { EntitlementError } from "~/entitlement/error/EntitlementError";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { useMyGameClaimController } from "~/my/ui/useMyGameClaimController";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const grants: readonly EntitlementSchema.Type[] = [
	{
		product: "mini",
		code: "serakki-mini",
		feature: "mini",
	},
];
const catalogFn = (
	readEntitlementsFx: Effect.Effect<
		readonly EntitlementSchema.Type[],
		EntitlementError
	> = Effect.succeed(grants),
): MyCatalog => ({
	readEntitlementsFx,
	readFx: Effect.die("Claim invitation must not acquire catalogs"),
	refreshFx: Effect.die("Checkout owns reconciliation"),
	invalidateFx: Effect.void,
	createCheckoutFx: () => Effect.die("Checkout owns purchase creation"),
});
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
});
const mountFn = async (props: useMyGameClaimController.Props) => {
	const router = createRouter({
		routeTree: createRootRoute(),
		history: createMemoryHistory(),
	});
	await router.load();
	const root = createRoot(document.createElement("div"));
	let controller: useMyGameClaimController.Output | undefined;
	const Probe = (input: useMyGameClaimController.Props) => {
		controller = useMyGameClaimController(input);
		return null;
	};
	const renderFn = (input = props) =>
		act(async () =>
			root.render(
				<RouterContextProvider router={router}>
					<Probe {...input} />
				</RouterContextProvider>,
			),
		);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		router.history.destroy();
	});
	await renderFn();
	return {
		renderFn,
		readFn: () => {
			if (controller === undefined) throw new Error("Missing claim controller");
			return controller;
		},
		unmountFn: () => act(async () => root.render(null)),
	};
};

it("admits the current continuation only on an explicit retry and rejects the previous attempt's completion", async () => {
	const admittedFn = vi.fn();
	const successorFn = vi.fn();
	const catalog = catalogFn();
	const f = await mountFn({
		catalog,
		license: "serakki-mini",
		onClaimedFn: admittedFn,
	});
	await act(async () => f.readFn().claimFn("hero"));
	const originalFx = f.readFn().completeClaimFx;
	await f.renderFn({
		catalog,
		license: "serakki-mini",
		onClaimedFn: successorFn,
	});
	expect(f.readFn().completeClaimFx).toBe(originalFx);
	await act(async () => f.readFn().retryClaimFn());
	await Effect.runPromiseExit(originalFx);
	expect(admittedFn).not.toHaveBeenCalled();
	expect(successorFn).not.toHaveBeenCalled();
	await Effect.runPromiseExit(f.readFn().completeClaimFx);
	expect(successorFn).toHaveBeenCalledOnce();
});

it("settles an old ownership read without completing a replaced invitation or rereading it after departure", async () => {
	const gate = Promise.withResolvers<readonly EntitlementSchema.Type[]>();
	const readFn = vi.fn(() => gate.promise);
	const claimedFn = vi.fn();
	const successorFn = vi.fn();
	const f = await mountFn({
		license: "serakki-mini",
		catalog: catalogFn(Effect.promise(readFn)),
		onClaimedFn: claimedFn,
	});
	await act(async () => f.readFn().claimFn("hero"));
	const completeFx = f.readFn().completeClaimFx;
	const completion = Effect.runPromiseExit(completeFx);
	expect(readFn).toHaveBeenCalledOnce();
	await f.renderFn({
		license: "serakki-mini",
		catalog: catalogFn(),
		onClaimedFn: successorFn,
	});
	await act(async () => {
		gate.resolve(grants);
		await completion;
	});
	expect(claimedFn).not.toHaveBeenCalled();
	expect(successorFn).not.toHaveBeenCalled();
	await f.unmountFn();
	await Effect.runPromiseExit(completeFx);
	expect(readFn).toHaveBeenCalledOnce();
});
