// @vitest-environment jsdom
import type { StripeEmbeddedCheckout } from "@stripe/stripe-js";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { mini, serakki } from "../../stripe/http/MiniCheckout.test/fixture";
import type { CheckoutSchema } from "~/stripe/schema/CheckoutSchema";
import { actionsFn, checkout, flushFn, mountFn, paid, rpc, sdk } from "./Checkout.test/fixture";

it("owns one zero-price claim across repeated clicks and retries failed access refresh without repeating confirmation", async () => {
	let resolveFn: (value: CheckoutSchema.Type) => void = () => {
		throw new Error("Not started");
	};
	rpc.checkoutFn.mockImplementation(
		() =>
			new Promise((resolve) => {
				resolveFn = resolve;
			}),
	);
	rpc.refreshFn.mockRejectedValueOnce(new Error("Refresh failed"));
	const view = await mountFn(mini);
	expect(view.element.querySelector('[data-action^="accept immediate supply "]')).toBeNull();

	await act(async () => {
		view.buttonFn("get serakki-mini").click();
		view.buttonFn("get serakki-mini").click();
		await flushFn();
	});
	expect(rpc.checkoutFn).toHaveBeenCalledTimes(1);
	expect(rpc.checkoutFn.mock.calls[0]?.[0]).toMatchObject({
		data: {
			license: "serakki-mini",

			attempt: expect.any(String),
		},
		fetch: view.fetchFn,
	});
	expect(sdk.confirmFn).not.toHaveBeenCalled();
	await act(async () => {
		resolveFn(checkout);
		await flushFn();
		await flushFn();
	});
	expect(sdk.confirmFn).toHaveBeenCalledExactlyOnceWith({
		redirect: "if_required",
	});
	expect(view.element.textContent).toContain("access couldn’t be refreshed");
	await act(async () => {
		view.buttonFn("refresh purchased access").click();
		view.buttonFn("refresh purchased access").click();
		await flushFn();
	});
	expect(rpc.refreshFn).toHaveBeenCalledTimes(2);
	expect(rpc.checkoutFn).toHaveBeenCalledTimes(1);
	expect(sdk.confirmFn).toHaveBeenCalledTimes(1);
});

it("aborts a departed purchase and ignores a transport response that arrives after retirement", async () => {
	let resolveFn: (value: CheckoutSchema.Type) => void = () => {
		throw new Error("Not started");
	};
	rpc.checkoutFn.mockImplementation(
		() =>
			new Promise((resolve) => {
				resolveFn = resolve;
			}),
	);
	const view = await mountFn(mini);
	await act(async () => {
		view.buttonFn("get serakki-mini").click();
		await flushFn();
	});
	await view.unmountFn();
	expect(rpc.checkoutFn.mock.calls[0]?.[0].signal.aborted).toBe(true);
	await act(async () => {
		resolveFn(checkout);
		await flushFn();
	});
	expect(sdk.loadStripeFn).not.toHaveBeenCalled();
	expect(rpc.refreshFn).not.toHaveBeenCalled();
});

it("destroys late embedded initialization before mount and admits only the current attempt's completion once", async () => {
	rpc.checkoutFn.mockResolvedValue(paid);
	let resolveFn: (value: StripeEmbeddedCheckout) => void = () => {
		throw new Error("Not started");
	};
	sdk.embeddedFn.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				resolveFn = resolve;
			}),
	);
	const view = await mountFn(serakki);
	await view.selectCountryFn("CZ");
	await act(() => view.consentInputFn().click());
	await act(async () => {
		view.buttonFn("get serakki").click();
		await flushFn();
		await flushFn();
	});
	const retired = sdk.embeddedFn.mock.calls[0]?.[0];
	expect(retired?.clientSecret).toBe(paid.clientSecret);
	await view.replaceCatalogFn(serakki);
	const old = {
		mount: vi.fn(),
		destroy: vi.fn(),
		unmount: vi.fn(),
	};
	await act(async () => {
		resolveFn(old);
		await flushFn();
		retired?.onComplete?.();
	});
	expect(old.destroy).toHaveBeenCalledTimes(1);
	expect(old.mount).not.toHaveBeenCalled();
	expect(rpc.refreshFn).not.toHaveBeenCalled();
	const current = {
		mount: vi.fn(),
		destroy: vi.fn(),
		unmount: vi.fn(),
	};
	sdk.embeddedFn.mockResolvedValue(current);
	await view.selectCountryFn("CZ");
	await act(() => view.consentInputFn().click());
	await act(async () => {
		view.buttonFn("get serakki").click();
		await flushFn();
		await flushFn();
	});
	expect(current.mount).toHaveBeenCalledTimes(1);
	await act(async () => {
		retired?.onComplete?.();
		await flushFn();
	});
	expect(rpc.refreshFn).not.toHaveBeenCalled();
	await act(async () => {
		sdk.embeddedFn.mock.calls[1]?.[0].onComplete?.();
		sdk.embeddedFn.mock.calls[1]?.[0].onComplete?.();
		await flushFn();
	});
	expect(rpc.refreshFn).toHaveBeenCalledTimes(1);
	expect(current.destroy).toHaveBeenCalledTimes(1);
	expect(rpc.checkoutFn.mock.calls[0]?.[0].data.attempt).not.toBe(
		rpc.checkoutFn.mock.calls[1]?.[0].data.attempt,
	);
});

it("never auto-confirms a nonzero Elements session", async () => {
	sdk.loadActionsFn.mockResolvedValue(actionsFn(1));
	const view = await mountFn(mini);
	await act(async () => {
		view.buttonFn("get serakki-mini").click();
		await flushFn();
		await flushFn();
	});
	expect(sdk.confirmFn).not.toHaveBeenCalled();
	expect(rpc.refreshFn).not.toHaveBeenCalled();
	expect(view.element.querySelector('[data-action="retry checkout"]')).not.toBeNull();
});

it("retries failed mounting with fresh identity and frozen consent, then only refreshes confirmed access", async () => {
	rpc.checkoutFn.mockResolvedValue(paid);
	const embedded = {
		mount: vi.fn(() => {
			throw new Error("Native mount failed");
		}),
		destroy: vi.fn(),
		unmount: vi.fn(),
	};
	sdk.embeddedFn.mockResolvedValue(embedded);
	const view = await mountFn(serakki);
	await view.selectCountryFn("CZ");
	await act(() => view.consentInputFn().click());
	await act(async () => {
		view.buttonFn("get serakki").click();
		await flushFn();
		await flushFn();
	});
	expect(embedded.destroy).toHaveBeenCalledTimes(1);
	expect(rpc.refreshFn).not.toHaveBeenCalled();
	const retry = view.buttonFn("retry checkout");
	await view.updateProductFn({
		...serakki,
		consent: "Different published consent",
	});
	const current = {
		mount: vi.fn(),
		destroy: vi.fn(),
		unmount: vi.fn(),
	};
	sdk.embeddedFn.mockResolvedValue(current);
	rpc.refreshFn.mockRejectedValueOnce(new Error("Refresh failed"));
	await act(async () => {
		retry.click();
		retry.click();
		await flushFn();
		await flushFn();
	});
	expect(current.mount).toHaveBeenCalledTimes(1);
	expect(rpc.checkoutFn).toHaveBeenCalledTimes(2);
	expect(rpc.checkoutFn.mock.calls[1]?.[0].data).toMatchObject({
		consent: serakki.consent,
		attempt: expect.any(String),
	});
	expect(rpc.checkoutFn.mock.calls[1]?.[0].data.attempt).not.toBe(
		rpc.checkoutFn.mock.calls[0]?.[0].data.attempt,
	);
	await act(async () => {
		sdk.embeddedFn.mock.calls[1]?.[0].onComplete?.();
		await flushFn();
	});
	expect(current.destroy).toHaveBeenCalledTimes(1);
	expect(view.element.querySelector('[data-action="retry checkout"]')).toBeNull();
	await act(async () => {
		retry.click();
		view.buttonFn("refresh purchased access").click();
		await flushFn();
	});
	expect(rpc.refreshFn).toHaveBeenCalledTimes(2);
	expect(rpc.checkoutFn).toHaveBeenCalledTimes(2);
});

it("does not confirm after a departed claim's noncancellable Elements initialization resolves", async () => {
	let resolveFn: (value: ReturnType<typeof actionsFn>) => void = () => {
		throw new Error("Not started");
	};
	sdk.loadActionsFn.mockImplementation(
		() =>
			new Promise((resolve) => {
				resolveFn = resolve;
			}),
	);
	const view = await mountFn(mini);
	await act(async () => {
		view.buttonFn("get serakki-mini").click();
		await flushFn();
		await flushFn();
	});
	await view.unmountFn();
	await act(async () => {
		resolveFn(actionsFn());
		await flushFn();
	});
	expect(sdk.confirmFn).not.toHaveBeenCalled();
	expect(rpc.refreshFn).not.toHaveBeenCalled();
});
