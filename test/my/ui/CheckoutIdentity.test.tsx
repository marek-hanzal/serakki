// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import { mini, serakki } from "../../stripe/http/MiniCheckout.test/fixture";
import type { CheckoutSchema } from "~/stripe/schema/CheckoutSchema";
import { checkout, flushFn, mountFn, paid, rpc, sdk } from "./Checkout.test/fixture";

it("requires a fresh purchase selection for a replacement Product even when its license is unchanged", async () => {
	const pending = Promise.withResolvers<CheckoutSchema.Type>();
	rpc.checkoutFn.mockReturnValueOnce(pending.promise);
	const view = await mountFn(mini);

	await act(async () => view.buttonFn("get serakki-mini").click());
	const replacement = {
		...mini,
		id: "prod_replacement",
	};
	await view.updateProductFn(replacement);
	expect(view.element.querySelector('[data-ui="CheckoutPayment"]')).toBeNull();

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
});

it("retires account-bound purchase selection on catalog replacement without auto-starting the successor", async () => {
	rpc.checkoutFn.mockReturnValue(new Promise(() => {}));
	const view = await mountFn(mini);

	await act(async () => view.buttonFn("get serakki-mini").click());
	const successorFetchFn = await view.replaceCatalogFn(mini);
	expect(rpc.checkoutFn).toHaveBeenCalledOnce();
	expect(view.element.querySelector('[data-ui="CheckoutPayment"]')).toBeNull();

	expect(rpc.checkoutFn.mock.calls[0]?.[0].signal.aborted).toBe(true);
	await act(async () => view.buttonFn("get serakki-mini").click());
	expect(rpc.checkoutFn).toHaveBeenCalledTimes(2);
	expect(rpc.checkoutFn.mock.calls[1]?.[0]).toMatchObject({
		fetch: successorFetchFn,
		data: {
			license: "serakki-mini",
		},
	});
});

it("requires the current consent for a new paid purchase and preserves accepted consent through same-Product refresh", async () => {
	rpc.checkoutFn.mockResolvedValue(paid);
	const embedded = {
		mount: vi.fn(),
		destroy: vi.fn(),
		unmount: vi.fn(),
	};
	sdk.embeddedFn.mockResolvedValue(embedded);
	const view = await mountFn({
		...serakki,
		consent: undefined,
	});
	expect(view.buttonFn("get serakki").disabled).toBe(true);
	await act(() => view.buttonFn("get serakki").click());
	expect(rpc.checkoutFn).not.toHaveBeenCalled();
	await view.updateProductFn(serakki);
	expect(view.consentInputFn().checked).toBe(false);
	expect(view.buttonFn("get serakki").disabled).toBe(true);
	await act(() => view.consentInputFn().click());
	expect(view.buttonFn("get serakki").disabled).toBe(true);
	await view.selectCountryFn("CZ");
	expect(view.buttonFn("get serakki").disabled).toBe(false);
	const consent = "The replacement immediate-supply consent.";
	await view.updateProductFn({
		...serakki,
		consent,
	});
	expect(view.consentInputFn().checked).toBe(false);
	expect(view.buttonFn("get serakki").disabled).toBe(true);
	await act(() => view.consentInputFn().click());
	await act(async () => view.buttonFn("get serakki").click());
	await vi.waitFor(() => expect(embedded.mount).toHaveBeenCalledOnce());
	expect(rpc.checkoutFn.mock.calls[0]?.[0].data.consent).toBe(consent);
	expect(rpc.checkoutFn.mock.calls[0]?.[0].data.country).toBe("CZ");
	await view.updateProductFn({
		...serakki,
		name: "Updated offer",
		consent: "A later consent cannot replace the accepted purchase.",
		price: null,
	});
	expect(view.consentInputFn().checked).toBe(true);
	expect(view.consentInputFn().disabled).toBe(true);
	expect(view.consentInputFn().closest("label")?.textContent).toBe(consent);

	expect(embedded.destroy).not.toHaveBeenCalled();
	await act(async () => sdk.embeddedFn.mock.calls[0]?.[0].onComplete?.());
	await vi.waitFor(() => expect(rpc.refreshFn).toHaveBeenCalledOnce());
	expect(rpc.checkoutFn).toHaveBeenCalledOnce();
});
