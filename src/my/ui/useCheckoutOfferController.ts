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
		readonly price: PriceSchema.Type | null;
		readonly available: boolean;
		readonly selection:
			| {
					readonly name: string;
					readonly free: boolean;
			  }
			| undefined;
		readonly checkoutFn: () => void;
		readonly closeFn: () => void;
	}
}

interface OfferState {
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
		() => AtomRef.make<OfferState>({}),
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
	const price = product.price;
	const available = price !== null;
	return {
		price,
		available,
		selection: accepted,
		checkoutFn: () => {
			if (
				!view.active ||
				accepted !== undefined ||
				price === null ||
				owner.value.accepted !== undefined
			)
				return;
			owner.set({
				accepted: {
					name: product.name,
					free: readPriceAmountFn(price, product.discount) === 0,
				},
			});
		},
		closeFn: () => {
			if (!view.active || accepted === undefined || owner.value.accepted !== accepted) return;
			owner.set({});
		},
	};
};
