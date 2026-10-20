// @vitest-environment jsdom

import { Effect } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import type { MyCatalog } from "~/my/service/MyCatalog";
import type { EntitlementError } from "~/entitlement/error/EntitlementError";
import type { EntitlementSchema } from "~/entitlement/schema/EntitlementSchema";
import { useMyMiniClaimController } from "~/my/ui/useMyMiniClaimController";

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
const mountFn = async (props: useMyMiniClaimController.Props) => {
	const root = createRoot(document.createElement("div"));
	let controller: useMyMiniClaimController.Output | undefined;
	const Probe = (input: useMyMiniClaimController.Props) => {
		controller = useMyMiniClaimController(input);
		return null;
	};
	const renderFn = (input = props) => act(async () => root.render(<Probe {...input} />));
	cleanups.push(() => act(async () => root.unmount()));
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

it("admits only the first hero/footer acceptance in one tick", async () => {
	const f = await mountFn({
		catalog: catalogFn(),
		onClaimedFn: vi.fn(),
	});
	const retained = f.readFn();
	await act(async () => {
		retained.claimFn("hero");
		retained.claimFn("footer");
	});
	expect(f.readFn().claim).toMatchObject({
		origin: "hero",
		attempt: 0,
	});
});

it("binds retry to the exact attempt so repeated or old retries cannot remount a successor", async () => {
	const f = await mountFn({
		catalog: catalogFn(),
		onClaimedFn: vi.fn(),
	});
	await act(async () => f.readFn().claimFn("footer"));
	const retryFn = f.readFn().retryClaimFn;
	await act(async () => {
		retryFn();
		retryFn();
	});
	expect(f.readFn().claim).toMatchObject({
		origin: "footer",
		attempt: 1,
	});
	await act(async () => retryFn());
	expect(f.readFn().claim?.attempt).toBe(1);
});

it("requires fresh acceptance after catalog replacement and rejects retired acceptance", async () => {
	const props = {
		catalog: catalogFn(),
		onClaimedFn: vi.fn(),
	};
	const f = await mountFn(props);
	const obsolete = f.readFn();
	await act(async () => obsolete.claimFn("hero"));
	await f.renderFn({
		...props,
		catalog: catalogFn(),
	});
	expect(f.readFn().claim).toBeUndefined();
	await act(async () => obsolete.claimFn("footer"));
	expect(f.readFn().claim).toBeUndefined();
	await act(async () => f.readFn().claimFn("footer"));
	expect(f.readFn().claim).toMatchObject({
		origin: "footer",
		attempt: 0,
	});
});

it("admits the current continuation only on an explicit retry and rejects the previous attempt's completion", async () => {
	const admittedFn = vi.fn();
	const successorFn = vi.fn();
	const catalog = catalogFn();
	const f = await mountFn({
		catalog,
		onClaimedFn: admittedFn,
	});
	await act(async () => f.readFn().claimFn("hero"));
	const originalFx = f.readFn().completeClaimFx;
	await f.renderFn({
		catalog,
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
		catalog: catalogFn(Effect.promise(readFn)),
		onClaimedFn: claimedFn,
	});
	await act(async () => f.readFn().claimFn("hero"));
	const completeFx = f.readFn().completeClaimFx;
	const completion = Effect.runPromiseExit(completeFx);
	expect(readFn).toHaveBeenCalledOnce();
	await f.renderFn({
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
