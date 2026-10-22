import { match } from "ts-pattern";
import type { ReactNode } from "react";
import { ShoppingBag } from "lucide-react";
import { Status } from "~/ui/ui/Status";
import { readPriceAmountFn } from "~/stripe/fn/readPriceAmountFn";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { CheckoutPayment } from "./CheckoutPayment";
import type { useCheckoutController } from "./useCheckoutController";
import { useCheckoutOfferController } from "./useCheckoutOfferController";
import { BillingCountrySelector } from "./BillingCountrySelector";

/** The single EUR offer supplies display terms; only the server selects native payment terms. */
export const Checkout = (
	props: useCheckoutOfferController.Props &
		Pick<useCheckoutController.Props, "onCompleteFx" | "onConfirmedFx"> & {
			readonly introduction?: ReactNode;
			readonly details?: ReactNode;
		},
) => {
	const { catalog, product } = props;
	const {
		price,
		available,
		consented,
		country,
		countryAllowed,
		selection,
		checkoutFn,
		setConsentFn,
		setCountryFn,
	} = useCheckoutOfferController(props);
	const countries =
		selection?.country === undefined
			? (product.countries ?? [])
			: [
					selection.country,
				];
	const amount = price === null ? undefined : readPriceAmountFn(price, product.discount);
	const paid = selection === undefined ? amount !== undefined && amount > 0 : !selection.free;
	const consent = selection === undefined ? product.consent : selection.consent;
	const formatted =
		amount === undefined
			? undefined
			: new Intl.NumberFormat("en", {
					style: "currency",
					currency: "EUR",
				}).format(amount / 100);
	const purchaseLabel = match(available ? amount : undefined)
		.with(undefined, () => "Currently unavailable")
		.with(0, () => "Get for free")
		.otherwise(() => `Buy for ${formatted} + tax`);
	return (
		<div
			data-ui="Checkout"
			className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] items-start gap-10 text-sm"
		>
			<div className="mx-auto grid w-full min-w-0 max-w-192 gap-5">
				{props.introduction}
				{!available || product.discount === null ? null : (
					<span className="text-xs text-subtle">
						<s>
							{price === null
								? null
								: new Intl.NumberFormat("en", {
										style: "currency",
										currency: "EUR",
									}).format(price.amount / 100)}
						</s>
						{" · "}
						{product.discount.name} · {product.discount.percent}% off
					</span>
				)}
				{paid && countries.length > 0 ? (
					<BillingCountrySelector
						countries={countries}
						value={country}
						disabled={selection !== undefined}
						onChangeFn={setCountryFn}
					/>
				) : null}
				{paid && consent !== undefined ? (
					<label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-4 text-sm leading-relaxed">
						<input
							type="checkbox"
							className="mt-1 size-5 shrink-0 cursor-pointer accent-accent disabled:cursor-default"
							data-action={`accept immediate supply ${product.license}`}
							checked={selection === undefined ? consented : true}
							disabled={selection !== undefined}
							onChange={(event) => setConsentFn(event.currentTarget.checked)}
						/>
						<span>{consent}</span>
					</label>
				) : null}

				{props.details}
			</div>
			<div className="min-w-0">
				{selection === undefined ? (
					<div className="animate-[my-checkout-enter_240ms_ease-out_both]">
						<Status
							icon={ShoppingBag}
							size="large"
							variant="flat"
							title="Make it yours."
							description={
								paid
									? "Continue to secure checkout with Stripe."
									: "Your next world is waiting."
							}
							action={
								<PrimaryButton
									className="w-fit"
									data-action={`get ${product.license}`}
									disabled={
										!available ||
										!consented ||
										!countryAllowed ||
										selection !== undefined ||
										price === null
									}
									onClick={checkoutFn}
								>
									{purchaseLabel}
								</PrimaryButton>
							}
						/>
					</div>
				) : (
					<CheckoutPayment
						catalog={catalog}
						license={product.license}
						free={selection.free}
						consent={selection.consent}
						country={selection.country}
						onCompleteFx={props.onCompleteFx}
						onConfirmedFx={props.onConfirmedFx}
					/>
				)}
			</div>
		</div>
	);
};
