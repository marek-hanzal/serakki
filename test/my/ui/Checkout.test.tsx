// @vitest-environment jsdom
import type { StripeEmbeddedCheckout } from "@stripe/stripe-js";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { mini, serakki } from "../../stripe/http/MiniCheckout.test/fixture";
import type { CheckoutSchema } from "~/stripe/schema/CheckoutSchema";
import { actionsFn, checkout, flushFn, mountFn, paid, rpc, sdk } from "./Checkout.test/fixture";

it("blocks new development purchases without retiring an already accepted checkout", async () => {
	const development = {
		...serakki,
		stage: "development",
	} as const;
	const view = await mountFn(development);
	expect(view.buttonFn("get serakki").disabled).toBe(true);
	await act(() => view.buttonFn("get serakki").click());
	expect(rpc.checkoutFn).not.toHaveBeenCalled();
	expect(sdk.loadStripeFn).not.toHaveBeenCalled();
	rpc.checkoutFn.mockResolvedValue(paid);
	const embedded = {
		mount: vi.fn(),
		destroy: vi.fn(),
		unmount: vi.fn(),
	};
	sdk.embeddedFn.mockResolvedValue(embedded);
	await view.updateProductFn({
		...serakki,
		stage: "early-access",
	});
	await act(async () => {
		view.buttonFn("get serakki").click();
		await flushFn();
		await flushFn();
	});
	expect(embedded.mount).toHaveBeenCalledTimes(1);
	await view.updateProductFn(development);
	expect(embedded.destroy).not.toHaveBeenCalled();
	expect(view.buttonFn("get serakki").disabled).toBe(true);
	await act(async () => {
		sdk.embeddedFn.mock.calls[0]?.[0].onComplete?.();
		await flushFn();
	});
	expect(rpc.refreshFn).toHaveBeenCalledTimes(1);
	expect(rpc.checkoutFn).toHaveBeenCalledTimes(1);
	await act(() => view.buttonFn("close checkout").click());
	await act(() => view.buttonFn("get serakki").click());
	expect(rpc.checkoutFn).toHaveBeenCalledTimes(1);
});

it("owns one zero-price USD claim across repeated clicks and retries failed access refresh without repeating confirmation", async () => {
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
	await act(() => view.buttonFn("select usd price").click());
	await act(async () => {
		view.buttonFn("get serakki-mini").click();
		view.buttonFn("get serakki-mini").click();
		await flushFn();
	});
	expect(rpc.checkoutFn).toHaveBeenCalledTimes(1);
	expect(rpc.checkoutFn.mock.calls[0]?.[0]).toMatchObject({
		data: {
			license: "serakki-mini",
			currency: "usd",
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

it("aborts a closed purchase and ignores a transport response that arrives after retirement", async () => {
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
	await act(async () => {
		view.buttonFn("close checkout").click();
		await flushFn();
	});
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
	await act(async () => {
		view.buttonFn("get serakki").click();
		await flushFn();
		await flushFn();
	});
	const retired = sdk.embeddedFn.mock.calls[0]?.[0];
	expect(retired?.clientSecret).toBe(paid.clientSecret);
	await act(async () => {
		view.buttonFn("close checkout").click();
		await flushFn();
	});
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
	expect(view.element.textContent).toContain("Checkout couldn’t be completed");
});

it("destroys an embedded instance when native mounting fails without refreshing access", async () => {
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
	await act(async () => {
		view.buttonFn("get serakki").click();
		await flushFn();
		await flushFn();
	});
	expect(embedded.destroy).toHaveBeenCalledTimes(1);
	expect(rpc.refreshFn).not.toHaveBeenCalled();
	expect(view.element.textContent).toContain("Checkout couldn’t be completed");
});

it("does not confirm after a closed claim's noncancellable Elements initialization resolves", async () => {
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
	await act(async () => {
		view.buttonFn("close checkout").click();
		await flushFn();
	});
	await act(async () => {
		resolveFn(actionsFn());
		await flushFn();
	});
	expect(sdk.confirmFn).not.toHaveBeenCalled();
	expect(rpc.refreshFn).not.toHaveBeenCalled();
});
