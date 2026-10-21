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

it.each([
	{
		action: "claim mini",
		invitation: "mini-claim",
		license: "serakki-mini",
	},
	{
		action: "accept mini adventure",
		invitation: "mini-claim",
		license: "serakki-mini",
	},
	{
		// @PLAYTEST These full-Serakki cases use the temporary free-claim invitation; keep the permanent Mini cases.
		action: "get serakki",
		invitation: "serakki-claim",
		license: "serakki",
	},
	{
		action: "get full serakki game",
		invitation: "serakki-claim",
		license: "serakki",
	},
] as const)(
	"starts the exact account-bound claim only after $action and retires it on departure",
	async ({ action, invitation, license }) => {
		let resolveFn = (_checkout: CheckoutSchema.Type) => {};
		rpc.checkoutFn.mockImplementation(
			() =>
				new Promise((resolve) => {
					resolveFn = resolve;
				}),
		);
		const view = await mountFn(invitation);
		expect(rpc.checkoutFn).not.toHaveBeenCalled();
		await act(async () => {
			view.buttonFn(action).click();
			view.buttonFn(action).click();
		});
		await vi.waitFor(() => expect(rpc.checkoutFn).toHaveBeenCalledOnce());
		expect(rpc.checkoutFn.mock.calls[0]?.[0]).toMatchObject({
			data: {
				license,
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

it("keeps a confirmed Serakki claim refresh-only when reconciliation grants only Mini", async () => {
	rpc.refreshFn
		.mockResolvedValueOnce([
			{
				product: "mini-product",
				code: "serakki-mini",
				feature: "mini",
			},
		])
		.mockResolvedValue([
			{
				product: "serakki-product",
				code: "serakki",
				feature: "serakki",
			},
		]);
	const view = await mountFn("serakki-claim");
	await act(async () => view.buttonFn("get full serakki game").click());
	await vi.waitFor(() =>
		expect(view.buttonFn("refresh purchased access").isConnected).toBe(true),
	);
	expect(view.claimedFn).not.toHaveBeenCalled();
	await act(async () => view.buttonFn("refresh purchased access").click());
	await vi.waitFor(() => expect(view.claimedFn).toHaveBeenCalledOnce());
	expect(rpc.checkoutFn).toHaveBeenCalledOnce();
	expect(sdk.confirmFn).toHaveBeenCalledOnce();
});
