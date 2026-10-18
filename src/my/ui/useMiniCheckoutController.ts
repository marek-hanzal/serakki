import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useContext, useLayoutEffect, useMemo, useState } from "react";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import type { CheckoutRequestSchema } from "~/stripe/schema/CheckoutRequestSchema";
import type { MyCatalog } from "../service/MyCatalog";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

export namespace useMiniCheckoutController {
	export interface Props {
		readonly catalog: MyCatalog;
	}
	export interface Output {
		readonly currency: CheckoutRequestSchema.Type["currency"];
		readonly setCurrencyFn: (currency: CheckoutRequestSchema.Type["currency"]) => void;
		readonly pending: boolean;
		readonly failed: boolean;
		readonly checkoutFn: () => void;
	}
}

/** The Atom owns click admission and cancellation; its account-bound capability retires with the document. */
export const useMiniCheckoutController = ({
	catalog,
}: useMiniCheckoutController.Props): useMiniCheckoutController.Output => {
	const [currency, setCurrencyFn] = useState<CheckoutRequestSchema.Type["currency"]>("eur");
	const registry = useContext(RegistryContext);
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			catalog,
		],
	);
	useLayoutEffect(() => {
		admission.active = true;
		return () => {
			admission.active = false;
		};
	}, [
		admission,
	]);
	const atom = useMemo(
		() =>
			Atom.fn((currency: CheckoutRequestSchema.Type["currency"]) =>
				Effect.gen(function* () {
					const attempt = yield* yield* RuntimeIdentityFx;
					const checkout = yield* catalog.createCheckoutFx({
						license: "serakki-mini",
						currency,
						attempt,
					});
					yield* Effect.sync(() => {
						if (admission.active) window.location.assign(checkout.url);
					});
				}),
			).pipe(Atom.setIdleTTL(0)),
		[
			catalog,
			admission,
		],
	);
	const [result, submitFn] = useAtom(atom);
	const error = Effect.runSync(readSettledAsyncResultErrorFx(result));
	return {
		currency,
		setCurrencyFn,
		pending: result.waiting || result._tag === "Success",
		failed: error !== undefined,
		checkoutFn: () => {
			if (!admission.active) return;
			const current = registry.get(atom);
			if (current.waiting || current._tag === "Success") return;
			submitFn(currency);
		},
	};
};
