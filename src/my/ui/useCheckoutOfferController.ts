import { useAtomRef } from "@effect/atom-react";
import * as AtomRef from "effect/reactivity/AtomRef";
import { useEffect, useLayoutEffect, useMemo } from "react";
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
		readonly country: string;
		readonly countryAllowed: boolean;
		readonly selection:
			| {
					readonly free: boolean;
					readonly consent?: string;
					readonly country?: string;
			  }
			| undefined;
		readonly checkoutFn: () => void;
		readonly setConsentFn: (checked: boolean) => void;
		readonly setCountryFn: (country: string) => void;
	}
}

interface OfferState {
	readonly consent?: string;
	readonly country?: string;
	readonly accepted?: {
		readonly free: boolean;
		readonly consent?: string;
		readonly country?: string;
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
	useEffect(() => {
		if (product.price === null || readPriceAmountFn(product.price, product.discount) === 0)
			return;
		if (owner.value.country !== undefined || owner.value.accepted !== undefined) return;
		let country: string | undefined;
		try {
			country = new Intl.Locale(navigator.language).region;
		} catch {
			return;
		}
		if (country !== undefined && product.countries?.includes(country))
			owner.set({
				...owner.value,
				country,
			});
	}, [
		owner,
		product.countries,
		product.price,
		product.discount,
	]);
	const accepted = state.accepted;
	// Retired controls cannot accept a purchase for a replacement account or Product.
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
	const country = accepted?.country ?? state.country ?? "";
	const countryAllowed = free || (product.countries?.includes(country) ?? false);
	const available =
		price !== null &&
		(free || (product.consent !== undefined && product.countries !== undefined));
	return {
		price,
		available,
		consented,
		country,
		countryAllowed,
		selection: accepted,
		checkoutFn: () => {
			if (!view.active || accepted !== undefined || owner.value.accepted !== undefined)
				return;
			if (price === null) return;
			if (!free && (product.consent === undefined || owner.value.consent !== product.consent))
				return;
			if (
				!free &&
				(owner.value.country === undefined ||
					!product.countries?.includes(owner.value.country))
			)
				return;
			owner.set({
				consent: free ? undefined : product.consent,
				country: free ? undefined : owner.value.country,
				accepted: {
					free,
					consent: free ? undefined : product.consent,
					country: free ? undefined : owner.value.country,
				},
			});
		},
		setConsentFn: (checked) => {
			if (!view.active || accepted !== undefined || owner.value.accepted !== undefined)
				return;
			if (price === null || free || product.consent === undefined) return;
			owner.set({
				...owner.value,
				consent: checked ? product.consent : undefined,
			});
		},
		setCountryFn: (country) => {
			if (!view.active || accepted !== undefined || owner.value.accepted !== undefined)
				return;
			if (price === null || free) return;
			if (country !== "" && !product.countries?.includes(country)) return;
			owner.set({
				...owner.value,
				country,
			});
		},
	};
};
