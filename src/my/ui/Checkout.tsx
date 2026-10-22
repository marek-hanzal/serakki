import { match } from "ts-pattern";
import { readPriceAmountFn } from "~/stripe/fn/readPriceAmountFn";
import { LinkButton } from "~/ui/ui/LinkButton";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { CheckoutPayment } from "./CheckoutPayment";
import type { useCheckoutController } from "./useCheckoutController";
import { useCheckoutOfferController } from "./useCheckoutOfferController";

/** Explicit catalogue offers select currency; neither form accepts client-supplied prices or billing identities. */
export const Checkout = (
	props: useCheckoutOfferController.Props &
		Pick<useCheckoutController.Props, "onCompleteFx" | "onConfirmedFx">,
) => {
	const { catalog, product } = props;
	const { currency, price, available, selection, selectCurrencyFn, checkoutFn, closeFn } =
		useCheckoutOfferController(props);
	const amount = price === undefined ? undefined : readPriceAmountFn(price, product.discount);
	const formatted =
		amount === undefined
			? undefined
			: new Intl.NumberFormat("en", {
					style: "currency",
					currency,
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
			{available ? (
				<div className="flex gap-3">
					{product.prices.map((price) => (
						<LinkButton
							key={price.currency}
							data-action={`select ${price.currency} price`}
							disabled={selection !== undefined || currency === price.currency}
							onClick={() => selectCurrencyFn(price.currency)}
						>
							{price.currency.toUpperCase()}
						</LinkButton>
					))}
				</div>
			) : null}
			{!available || product.discount === null ? null : (
				<span className="text-xs text-subtle">
					<s>
						{price === undefined
							? null
							: new Intl.NumberFormat("en", {
									style: "currency",
									currency,
								}).format(price.amount / 100)}
					</s>
					{" · "}
					{product.discount.name} · {product.discount.percent}% off
				</span>
			)}
			<PrimaryButton
				data-action={`get ${product.license}`}
				disabled={!available || selection !== undefined || price === undefined}
				onClick={checkoutFn}
			>
				{purchaseLabel}
			</PrimaryButton>
			{selection === undefined ? null : (
				<CheckoutPayment
					catalog={catalog}
					license={product.license}
					currency={selection.currency}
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
