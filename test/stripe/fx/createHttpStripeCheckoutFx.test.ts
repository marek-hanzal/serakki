import { Effect, Result } from "effect";
import { expect, it, vi } from "vitest";
import { createHttpStripeCheckoutFx } from "~/stripe/fx/createHttpStripeCheckoutFx";

const rpc = vi.hoisted(() => ({
	checkoutFn: vi.fn(),
}));
vi.mock("~/stripe/serverfn/stripeCheckoutFn", () => ({
	stripeCheckoutFn: rpc.checkoutFn,
}));

it("preserves product-unavailable when the rejected response body has already failed and retires the transfer", async () => {
	const response = new Response(
		new ReadableStream({
			start(controller) {
				controller.error(new Error("Connection lost after headers"));
			},
		}),
		{
			status: 409,
		},
	);
	rpc.checkoutFn.mockRejectedValueOnce(response);
	const result = await Effect.runPromise(
		Effect.result(
			createHttpStripeCheckoutFx(vi.fn(), {
				license: "serakki",
				currency: "eur",
				attempt: "00000000-0000-4000-8000-000000000001",
			}),
		),
	);
	expect(Result.isFailure(result) && result.failure.reason).toBe("product-unavailable");
	expect(rpc.checkoutFn.mock.calls[0]?.[0].signal.aborted).toBe(true);
	expect(rpc.checkoutFn).toHaveBeenCalledOnce();
});
