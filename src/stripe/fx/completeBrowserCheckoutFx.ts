import type { StripeEmbeddedCheckout } from "@stripe/stripe-js";
import { Deferred, Effect } from "effect";
import { StripeError } from "../error/StripeError";
import type { CheckoutSchema } from "../schema/CheckoutSchema";

/** Stripe owns payment confirmation; completion only permits a fresh server reconciliation. */
export const completeBrowserCheckoutFx = Effect.fn("completeBrowserCheckoutFx")(function* ({
	checkout,
	element,
}: {
	readonly checkout: CheckoutSchema.Type;
	readonly element: HTMLElement;
}) {
	const unavailable = new StripeError({
		reason: "unavailable",
	});
	return yield* Effect.scoped(
		Effect.gen(function* () {
			// Stripe's initialization Promise cannot be aborted. A late instance must be destroyed before mounting.
			const lifetime = yield* Effect.acquireRelease(
				Effect.sync(
					(): {
						active: boolean;
						embedded?: StripeEmbeddedCheckout;
					} => ({
						active: true,
					}),
				),
				(lifetime) =>
					Effect.sync(() => {
						lifetime.active = false;
						lifetime.embedded?.destroy();
					}),
			);
			const stripe = yield* Effect.tryPromise({
				try: async () => {
					const { loadStripe } = await import("@stripe/stripe-js/pure");
					const stripe = await loadStripe(checkout.publicKey);
					if (stripe === null) throw unavailable;
					return stripe;
				},
				catch: () => unavailable,
			}).pipe(
				Effect.timeoutOrElse({
					duration: 20_000,
					orElse: () => Effect.fail(unavailable),
				}),
			);
			if (checkout.ui === "elements") {
				const sdk = yield* Effect.try({
					try: () =>
						stripe.initCheckoutElementsSdk({
							clientSecret: checkout.clientSecret,
						}),
					catch: () => unavailable,
				});
				const loaded = yield* Effect.tryPromise({
					try: () => sdk.loadActions(),
					catch: () => unavailable,
				}).pipe(
					Effect.timeoutOrElse({
						duration: 20_000,
						orElse: () => Effect.fail(unavailable),
					}),
				);
				if (loaded.type !== "success") return yield* Effect.fail(unavailable);
				const session = yield* Effect.try({
					try: () => loaded.actions.getSession(),
					catch: () => unavailable,
				});
				if (session.id !== checkout.id || session.total.total.minorUnitsAmount !== 0)
					return yield* Effect.fail(
						new StripeError({
							reason: "source",
						}),
					);
				const result = yield* Effect.tryPromise({
					try: () =>
						loaded.actions.confirm({
							redirect: "if_required",
						}),
					catch: () => unavailable,
				}).pipe(
					Effect.timeoutOrElse({
						duration: 20_000,
						orElse: () => Effect.fail(unavailable),
					}),
				);
				if (result.type !== "success" || result.session.status.type !== "complete")
					return yield* Effect.fail(unavailable);
				return;
			}
			const completed = yield* Deferred.make<void>();
			// Setup is bounded; the player may then spend as long as needed in the payment form.
			yield* Effect.tryPromise({
				try: async () => {
					const embedded = await stripe.createEmbeddedCheckoutPage({
						clientSecret: checkout.clientSecret,
						onComplete: () => {
							if (lifetime.active)
								Effect.runSync(Deferred.succeed(completed, undefined));
						},
					});
					if (!lifetime.active) {
						embedded.destroy();
						return;
					}
					lifetime.embedded = embedded;
					embedded.mount(element);
				},
				catch: () => unavailable,
			}).pipe(
				Effect.timeoutOrElse({
					duration: 20_000,
					orElse: () => Effect.fail(unavailable),
				}),
			);
			yield* Deferred.await(completed);
		}),
	);
});
