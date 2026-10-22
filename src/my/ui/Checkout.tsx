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
	const { price, available, selection, checkoutFn, closeFn } = useCheckoutOfferController(props);
	const amount = price === null ? undefined : readPriceAmountFn(price, product.discount);
	const formatted =
		amount === undefined
			? undefined
			: new Intl.NumberFormat("en", {
					style: "currency",
					currency: "EUR",
				}).format(amount / 100);
	const purchaseLabel = match(amount)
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
			<PrimaryButton
				data-action={`get ${product.license}`}
				disabled={!available || selection !== undefined || price === null}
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
					onCloseFn={closeFn}
					onCompleteFx={props.onCompleteFx}
					onConfirmedFx={props.onConfirmedFx}
				/>
			)}
		</div>
	);
};
