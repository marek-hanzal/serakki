import { useAtomRef } from "@effect/atom-react";
import * as AtomRef from "effect/reactivity/AtomRef";
import { useLayoutEffect, useMemo } from "react";
import { readPriceAmountFn } from "~/stripe/fn/readPriceAmountFn";
import type { PriceSchema } from "~/stripe/schema/PriceSchema";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import type { MyCatalog } from "../service/MyCatalog";

export namespace useCheckoutOfferController {
	export interface Props {
		readonly catalog: MyCatalog;
		readonly product: ProductSchema.Type;
	}
	export interface Output {
		readonly currency: PriceSchema.Type["currency"];
		readonly price: PriceSchema.Type | undefined;
		readonly available: boolean;
		readonly selection:
			| {
					readonly currency: PriceSchema.Type["currency"];
					readonly name: string;
					readonly free: boolean;
			  }
			| undefined;
		readonly selectCurrencyFn: (currency: PriceSchema.Type["currency"]) => void;
		readonly checkoutFn: () => void;
		readonly closeFn: () => void;
	}
}

interface OfferState {
	readonly currency: PriceSchema.Type["currency"];
	readonly accepted?: {
		readonly name: string;
		readonly free: boolean;
	};
}

/** Purchase selection belongs to the exact account and Product; metadata refresh does not retire it. */
export const useCheckoutOfferController = ({
	catalog,
	product,
}: useCheckoutOfferController.Props): useCheckoutOfferController.Output => {
	const owner = useMemo(
		() =>
			AtomRef.make<OfferState>({
				currency: "eur",
			}),
		[
			catalog,
			product.id,
			product.license,
		],
	);
	const state = useAtomRef(owner);
	const accepted = state.accepted;
	// A new Buy requires a committed choosing view, so Change selection retires its payment before another purchase mounts.
	const view = useMemo(
		() => ({
			active: false,
		}),
		[
			owner,
			product,
			accepted,
		],
	);
	useLayoutEffect(() => {
		view.active = true;
		return () => {
			view.active = false;
		};
	}, [
		view,
	]);
	const price = product.prices.find((price) => price.currency === state.currency);
	const available = price !== undefined;
	return {
		currency: state.currency,
		price,
		available,
		selection:
			accepted === undefined
				? undefined
				: {
						...accepted,
						currency: state.currency,
					},
		selectCurrencyFn: (currency) => {
			if (
				!view.active ||
				accepted !== undefined ||
				!available ||
				owner.value.accepted !== undefined
			)
				return;
			if (!product.prices.some((price) => price.currency === currency)) return;
			owner.set({
				currency,
			});
		},
		checkoutFn: () => {
			if (
				!view.active ||
				accepted !== undefined ||
				!available ||
				owner.value.accepted !== undefined
			)
				return;
			const current = owner.value;
			const price = product.prices.find((price) => price.currency === current.currency);
			if (price === undefined) return;
			owner.set({
				currency: current.currency,
				accepted: {
					name: product.name,
					free: readPriceAmountFn(price, product.discount) === 0,
				},
			});
		},
		closeFn: () => {
			if (!view.active || accepted === undefined || owner.value.accepted !== accepted) return;
			owner.set({
				currency: state.currency,
			});
		},
	};
};
