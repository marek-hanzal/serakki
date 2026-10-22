import { match } from "ts-pattern";
import { readPriceAmountFn } from "~/stripe/fn/readPriceAmountFn";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { CheckoutPayment } from "./CheckoutPayment";
import type { useCheckoutController } from "./useCheckoutController";
import { useCheckoutOfferController } from "./useCheckoutOfferController";

/** The single EUR offer supplies display terms; only the server selects native payment terms. */
export const Checkout = (
	props: useCheckoutOfferController.Props &
		Pick<useCheckoutController.Props, "onCompleteFx" | "onConfirmedFx">,
) => {
	const { catalog, product } = props;
	const { price, available, consented, selection, checkoutFn, setConsentFn, closeFn } =
		useCheckoutOfferController(props);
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
			className="grid gap-5 text-sm"
		>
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
			<PrimaryButton
				data-action={`get ${product.license}`}
				disabled={!available || !consented || selection !== undefined || price === null}
				onClick={checkoutFn}
			>
				{purchaseLabel}
			</PrimaryButton>
			{selection === undefined ? null : (
				<CheckoutPayment
					catalog={catalog}
					license={product.license}
					name={selection.name}
					free={selection.free}
					consent={selection.consent}
					onCloseFn={closeFn}
					onCompleteFx={props.onCompleteFx}
					onConfirmedFx={props.onConfirmedFx}
				/>
			)}
		</div>
	);
};
