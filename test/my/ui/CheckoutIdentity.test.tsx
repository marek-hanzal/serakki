// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import { mini, serakki } from "../../stripe/http/MiniCheckout.test/fixture";
import type { CheckoutSchema } from "~/stripe/schema/CheckoutSchema";
import { checkout, flushFn, mountFn, paid, rpc, sdk } from "./Checkout.test/fixture";

it("requires fresh EUR consent for a replacement Product even when its license is unchanged", async () => {
	const pending = Promise.withResolvers<CheckoutSchema.Type>();
	rpc.checkoutFn.mockReturnValueOnce(pending.promise);
	const view = await mountFn(mini);
	await act(() => view.buttonFn("select usd price").click());
	await act(async () => view.buttonFn("get serakki-mini").click());
	const replacement = {
		...mini,
		id: "prod_replacement",
	};
	await view.updateProductFn(replacement);
	expect(view.element.querySelector('[data-ui="CheckoutPayment"]')).toBeNull();
	expect(view.buttonFn("select eur price").disabled).toBe(true);
	expect(rpc.checkoutFn).toHaveBeenCalledOnce();
	expect(rpc.checkoutFn.mock.calls[0]?.[0].signal.aborted).toBe(true);
	await act(async () => {
		pending.resolve(checkout);
		await flushFn();
	});
	expect(sdk.confirmFn).not.toHaveBeenCalled();
	await act(async () => view.buttonFn("get serakki-mini").click());
	await vi.waitFor(() => expect(sdk.confirmFn).toHaveBeenCalledOnce());
	expect(rpc.checkoutFn).toHaveBeenCalledTimes(2);
	expect(rpc.checkoutFn.mock.calls[1]?.[0].data.currency).toBe("eur");
});

it("retires account-bound consent on catalog replacement without auto-starting the successor", async () => {
	rpc.checkoutFn.mockReturnValue(new Promise(() => {}));
	const view = await mountFn(mini);
	await act(() => view.buttonFn("select usd price").click());
	await act(async () => view.buttonFn("get serakki-mini").click());
	const successorFetchFn = await view.replaceCatalogFn(mini);
	expect(rpc.checkoutFn).toHaveBeenCalledOnce();
	expect(view.element.querySelector('[data-ui="CheckoutPayment"]')).toBeNull();
	expect(view.buttonFn("select eur price").disabled).toBe(true);
	expect(rpc.checkoutFn.mock.calls[0]?.[0].signal.aborted).toBe(true);
	await act(async () => view.buttonFn("get serakki-mini").click());
	expect(rpc.checkoutFn).toHaveBeenCalledTimes(2);
	expect(rpc.checkoutFn.mock.calls[1]?.[0]).toMatchObject({
		fetch: successorFetchFn,
		data: {
			license: "serakki-mini",
			currency: "eur",
		},
	});
});

it("keeps accepted purchase selection and payment settlement when the same Product becomes unpriced", async () => {
	rpc.checkoutFn.mockResolvedValue(paid);
	const embedded = {
		mount: vi.fn(),
		destroy: vi.fn(),
		unmount: vi.fn(),
	};
	sdk.embeddedFn.mockResolvedValue(embedded);
	const view = await mountFn(serakki);
	await act(async () => view.buttonFn("get serakki").click());
	await vi.waitFor(() => expect(embedded.mount).toHaveBeenCalledOnce());
	await view.updateProductFn({
		...serakki,
		name: "Updated offer",
		prices: [],
	});
	expect(view.element.querySelector('[data-ui="CheckoutPayment"]')?.textContent).toContain(
		"Serakki",
	);
	expect(embedded.destroy).not.toHaveBeenCalled();
	await act(async () => sdk.embeddedFn.mock.calls[0]?.[0].onComplete?.());
	await vi.waitFor(() => expect(rpc.refreshFn).toHaveBeenCalledOnce());
	expect(rpc.checkoutFn).toHaveBeenCalledOnce();
});
