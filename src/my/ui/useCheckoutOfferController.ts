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
		readonly consented: boolean;
		readonly selection:
			| {
					readonly name: string;
					readonly free: boolean;
					readonly consent?: string;
			  }
			| undefined;
		readonly checkoutFn: () => void;
		readonly setConsentFn: (checked: boolean) => void;
		readonly closeFn: () => void;
	}
}

interface OfferState {
	readonly consent?: string;
	readonly accepted?: {
		readonly name: string;
		readonly free: boolean;
		readonly consent?: string;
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
	const amount = price === null ? undefined : readPriceAmountFn(price, product.discount);
	const free = amount === 0;
	const consented = free || (product.consent !== undefined && state.consent === product.consent);
	const available = price !== null && (free || product.consent !== undefined);
	return {
		price,
		available,
		consented,
		selection: accepted,
		checkoutFn: () => {
			if (!view.active || accepted !== undefined || owner.value.accepted !== undefined)
				return;
			if (price === null) return;
			if (!free && (product.consent === undefined || owner.value.consent !== product.consent))
				return;
			owner.set({
				consent: free ? undefined : product.consent,
				accepted: {
					name: product.name,
					free,
					consent: free ? undefined : product.consent,
				},
			});
		},
		setConsentFn: (checked) => {
			if (!view.active || accepted !== undefined || owner.value.accepted !== undefined)
				return;
			if (price === null || free || product.consent === undefined) return;
			owner.set({
				consent: checked ? product.consent : undefined,
			});
		},
		closeFn: () => {
			if (!view.active || accepted === undefined || owner.value.accepted !== accepted) return;
			owner.set({});
		},
	};
};
