// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import type { CheckoutSchema } from "~/stripe/schema/CheckoutSchema";
import { mountFn, rpc, sdk } from "./Checkout.test/fixture";

it("keeps a confirmed claim refresh-only when the callback rerenders, settling its admitted continuation", async () => {
	rpc.refreshFn.mockRejectedValueOnce(new Error("Reconciliation unavailable")).mockResolvedValue([
		{
			product: "mini-product",
			code: "serakki-mini",
			feature: "mini",
		},
	]);
	const view = await mountFn("mini-claim");
	await act(async () => view.buttonFn("claim mini").click());
	await vi.waitFor(() =>
		expect(view.buttonFn("refresh purchased access").isConnected).toBe(true),
	);
	const successorFn = vi.fn();
	await view.updateClaimedFn(successorFn);
	expect(rpc.checkoutFn).toHaveBeenCalledOnce();
	expect(sdk.confirmFn).toHaveBeenCalledOnce();
	expect(successorFn).not.toHaveBeenCalled();
	await act(async () => view.buttonFn("refresh purchased access").click());
	await vi.waitFor(() => expect(view.claimedFn).toHaveBeenCalledOnce());
	expect(rpc.checkoutFn).toHaveBeenCalledOnce();
	expect(sdk.confirmFn).toHaveBeenCalledOnce();
	expect(successorFn).not.toHaveBeenCalled();
});

it("does not offer a new claim retry when the server rejects a stale released offer", async () => {
	rpc.checkoutFn.mockRejectedValue(
		new Response("Coming soon", {
			status: 409,
		}),
	);
	const view = await mountFn("mini-claim");
	await act(async () => view.buttonFn("claim mini").click());
	await vi.waitFor(() => expect(view.element.textContent).toContain("Coming soon"));
	expect(view.element.querySelector('[data-action="retry mini claim"]')).toBeNull();
	expect(sdk.loadStripeFn).not.toHaveBeenCalled();
	expect(rpc.refreshFn).not.toHaveBeenCalled();
	expect(view.claimedFn).not.toHaveBeenCalled();
});

it.each([
	"claim mini",
	"accept mini adventure",
])(
	"starts the exact account-bound Mini claim only after %s and retires it on departure",
	async (action) => {
		let resolveFn = (_checkout: CheckoutSchema.Type) => {};
		rpc.checkoutFn.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveFn = resolve;
				}),
		);
		const view = await mountFn("mini-claim");
		expect(rpc.checkoutFn).not.toHaveBeenCalled();
		await act(async () => {
			view.buttonFn(action).click();
			view.buttonFn(action).click();
		});
		await vi.waitFor(() => expect(rpc.checkoutFn).toHaveBeenCalledOnce());
		expect(rpc.checkoutFn.mock.calls[0]?.[0]).toMatchObject({
			data: {
				license: "serakki-mini",
				currency: "eur",
				attempt: expect.any(String),
			},
			fetch: view.fetchFn,
		});
		await view.unmountFn();
		expect(rpc.checkoutFn.mock.calls[0]?.[0].signal.aborted).toBe(true);
		await act(async () =>
			resolveFn({
				id: "cs_late",
				publicKey: "pk_test_unused",
				clientSecret: "late",
				ui: "elements",
			}),
		);
		expect(sdk.loadStripeFn).not.toHaveBeenCalled();
		expect(rpc.refreshFn).not.toHaveBeenCalled();
		expect(view.claimedFn).not.toHaveBeenCalled();
	},
);

it("enters Mini welcome only after confirmation and reconciliation, and retries refresh without another claim", async () => {
	rpc.refreshFn.mockRejectedValueOnce(new Error("Reconciliation unavailable")).mockResolvedValue([
		{
			product: "mini-product",
			code: "serakki-mini",
			feature: "mini",
		},
	]);
	const view = await mountFn("mini-claim");
	await act(async () => view.buttonFn("accept mini adventure").click());
	await vi.waitFor(() =>
		expect(view.buttonFn("refresh purchased access").isConnected).toBe(true),
	);
	expect(sdk.confirmFn).toHaveBeenCalledOnce();
	expect(view.claimedFn).not.toHaveBeenCalled();
	await act(async () => view.buttonFn("refresh purchased access").click());
	await vi.waitFor(() => expect(view.claimedFn).toHaveBeenCalledOnce());
	expect(rpc.checkoutFn).toHaveBeenCalledOnce();
	expect(sdk.confirmFn).toHaveBeenCalledOnce();
	expect(rpc.refreshFn).toHaveBeenCalledTimes(2);
});

it("keeps a confirmed claim retryable when reconciliation has not granted Mini yet", async () => {
	rpc.refreshFn.mockResolvedValueOnce([]).mockResolvedValue([
		{
			product: "mini-product",
			code: "serakki-mini",
			feature: "mini",
		},
	]);
	const view = await mountFn("mini-claim");
	await act(async () => view.buttonFn("accept mini adventure").click());
	await vi.waitFor(() =>
		expect(view.buttonFn("refresh purchased access").isConnected).toBe(true),
	);
	expect(view.claimedFn).not.toHaveBeenCalled();
	await act(async () => view.buttonFn("refresh purchased access").click());
	await vi.waitFor(() => expect(view.claimedFn).toHaveBeenCalledOnce());
	expect(rpc.checkoutFn).toHaveBeenCalledOnce();
	expect(sdk.confirmFn).toHaveBeenCalledOnce();
});
