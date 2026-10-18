// @vitest-environment jsdom
import { RegistryContext } from "@effect/atom-react";
import { Effect, Exit, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MiniCheckout } from "~/my/ui/MiniCheckout";
import { createMyCatalogFx } from "~/my/fx/createMyCatalogFx";
import type { CheckoutRequestSchema } from "~/stripe/schema/CheckoutRequestSchema";
import type { CheckoutSchema } from "~/stripe/schema/CheckoutSchema";

const rpc = vi.hoisted(() => ({
	checkoutFn:
		vi.fn<
			(input: {
				readonly data: CheckoutRequestSchema.Type;
				readonly fetch: typeof fetch;
				readonly signal: AbortSignal;
			}) => Promise<CheckoutSchema.Type>
		>(),
}));
vi.mock("~/stripe/serverfn/StripeServerFns", () => ({
	stripeCheckoutFn: rpc.checkoutFn,
}));
const flushFn = () => new Promise((resolveFn) => setTimeout(resolveFn, 0));

it("owns one admitted currency Checkout across a same-tick double click and navigates only after its response", async () => {
	const scope = Scope.makeUnsafe();
	const registry = AtomRegistry.make();
	const fetchFn = vi.fn<typeof fetch>();
	const catalog = Effect.runSync(
		createMyCatalogFx({
			catalogUrls: [],
			fetchFn,
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	const element = document.createElement("div");
	document.body.append(element);
	const root = createRoot(element);
	const navigateFn = vi.fn();
	const browser = window;
	vi.stubGlobal(
		"window",
		new Proxy(browser, {
			get: (target, key) =>
				key === "location"
					? {
							assign: navigateFn,
						}
					: Reflect.get(target, key, target),
		}),
	);
	let resolveFn: (checkout: CheckoutSchema.Type) => void = () => {
		throw new Error("Request not started.");
	};
	rpc.checkoutFn.mockReset().mockImplementation(
		() =>
			new Promise((resolve) => {
				resolveFn = resolve;
			}),
	);
	try {
		await act(async () =>
			root.render(
				<RegistryContext value={registry}>
					<MiniCheckout catalog={catalog} />
				</RegistryContext>,
			),
		);
		const buttonFn = (action: string) => {
			const button = element.querySelector(`[data-action="${action}"]`);
			if (!(button instanceof HTMLButtonElement))
				throw new Error("Missing Checkout control.");
			return button;
		};
		await act(() => buttonFn("select usd price").click());
		await act(async () => {
			buttonFn("get Serakki Mini").click();
			buttonFn("get Serakki Mini").click();
			await flushFn();
		});
		expect(rpc.checkoutFn).toHaveBeenCalledTimes(1);
		expect(rpc.checkoutFn.mock.calls[0]?.[0]).toMatchObject({
			data: {
				license: "serakki-mini",
				currency: "usd",
				attempt: expect.any(String),
			},
			fetch: fetchFn,
		});
		expect(navigateFn).not.toHaveBeenCalled();
		await act(async () => {
			resolveFn({
				id: "cs_mini",
				url: "https://checkout.stripe.com/c/pay/cs_mini",
			});
			await flushFn();
		});
		expect(navigateFn).toHaveBeenCalledExactlyOnceWith(
			"https://checkout.stripe.com/c/pay/cs_mini",
		);
	} finally {
		await act(() => root.unmount());
		registry.dispose();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		element.remove();
		vi.unstubAllGlobals();
	}
});

it("aborts a retired Checkout and suppresses a transport response that ignores cancellation", async () => {
	const scope = Scope.makeUnsafe();
	const registry = AtomRegistry.make();
	const catalog = Effect.runSync(
		createMyCatalogFx({
			catalogUrls: [],
			fetchFn: fetch,
		}).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	const element = document.createElement("div");
	const root = createRoot(element);
	const navigateFn = vi.fn();
	const browser = window;
	vi.stubGlobal(
		"window",
		new Proxy(browser, {
			get: (target, key) =>
				key === "location"
					? {
							assign: navigateFn,
						}
					: Reflect.get(target, key, target),
		}),
	);
	let resolveFn: (checkout: CheckoutSchema.Type) => void = () => {
		throw new Error("Request not started.");
	};
	rpc.checkoutFn.mockReset().mockImplementation(
		() =>
			new Promise((resolve) => {
				resolveFn = resolve;
			}),
	);
	try {
		await act(async () =>
			root.render(
				<RegistryContext value={registry}>
					<MiniCheckout catalog={catalog} />
				</RegistryContext>,
			),
		);
		await act(async () => {
			const button = element.querySelector('[data-action="get Serakki Mini"]');
			if (!(button instanceof HTMLButtonElement))
				throw new Error("Missing Checkout control.");
			button.click();
			await flushFn();
		});
		await act(async () => {
			root.unmount();
			await flushFn();
		});
		expect(rpc.checkoutFn.mock.calls[0]?.[0].signal.aborted).toBe(true);
		await act(async () => {
			resolveFn({
				id: "cs_mini",
				url: "https://checkout.stripe.com/c/pay/cs_mini",
			});
			await flushFn();
		});
		expect(navigateFn).not.toHaveBeenCalled();
	} finally {
		registry.dispose();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		vi.unstubAllGlobals();
	}
});
