import { useState } from "react";
import { match } from "ts-pattern";
import { readPriceAmountFn } from "~/stripe/fn/readPriceAmountFn";
import type { PriceSchema } from "~/stripe/schema/PriceSchema";
import type { ProductSchema } from "~/stripe/schema/ProductSchema";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { Effect } from "effect";
import { LinkButton } from "~/ui/ui/LinkButton";
import { PrimaryButton } from "~/ui/ui/Button";
import { Overlay } from "~/ui/ui/Overlay";
import type { MyCatalog } from "../service/MyCatalog";
import { useCheckoutController } from "./useCheckoutController";

const CheckoutDialog = ({
	name,
	free,
	onCloseFn,
	...props
}: useCheckoutController.Props & {
	readonly name: string;
	readonly free: boolean;
	readonly onCloseFn: () => void;
}) => {
	const controller = useCheckoutController(props);
	const error = Effect.runSync(readSettledAsyncResultErrorFx(controller.result));
	return (
		<Overlay onCloseFn={onCloseFn}>
			<div
				data-ui="CheckoutDialog"
				className="max-h-[calc(100vh-4rem)] w-[56rem] overflow-y-auto rounded-2xl border border-line-strong bg-modal p-6 text-foreground shadow-2xl"
			>
				<div className="mb-4 flex items-center justify-between gap-4">
					<h2 className="text-lg font-semibold">{name}</h2>
					<LinkButton
						data-action="close checkout"
						onClick={onCloseFn}
					>
						Close
					</LinkButton>
				</div>
				<div
					data-ui="StripeCheckoutMount"
					ref={controller.elementFn}
				/>
				{controller.result.waiting && free ? <p>Getting your game…</p> : null}
				{controller.result._tag === "Success" && !controller.result.waiting ? (
					<div>
						<p>Your order was submitted. Access updates after payment is confirmed.</p>
						<LinkButton
							data-action="refresh purchased access"
							onClick={controller.refreshFn}
						>
							Refresh access
						</LinkButton>
					</div>
				) : null}
				{match(error?._tag)
					.with(undefined, () => null)
					.with("EntitlementError", () => (
						<div className="mt-4">
							<p>Your order was submitted, but access couldn’t be refreshed.</p>
							<LinkButton
								data-action="refresh purchased access"
								onClick={controller.refreshFn}
							>
								Refresh access
							</LinkButton>
						</div>
					))
					.with("StripeError", () => (
						<p className="mt-4 text-error">
							Checkout couldn’t be completed. Close and try again.
						</p>
					))
					.exhaustive()}
			</div>
		</Overlay>
	);
};

/** Explicit catalogue offers select currency; neither form accepts client-supplied prices or billing identities. */
export const Checkout = ({
	catalog,
	product,
}: {
	readonly catalog: MyCatalog;
	readonly product: ProductSchema.Type;
}) => {
	const [currency, setCurrencyFn] = useState<PriceSchema.Type["currency"]>("eur");
	const [selection, setSelectionFn] = useState<PriceSchema.Type>();
	const price = product.prices.find((price) => price.currency === currency);
	if (price === undefined) return null;
	const amount = readPriceAmountFn(price, product.discount);
	const formatted = new Intl.NumberFormat("en", {
		style: "currency",
		currency,
	}).format(amount / 100);
	return (
		<div
			data-ui="Checkout"
			className="grid justify-items-end gap-2 text-sm"
		>
			<div className="flex gap-3">
				{product.prices.map((price) => (
					<LinkButton
						key={price.currency}
						data-action={`select ${price.currency} price`}
						disabled={selection !== undefined || currency === price.currency}
						onClick={() => setCurrencyFn(price.currency)}
					>
						{price.currency.toUpperCase()}
					</LinkButton>
				))}
			</div>
			{product.discount === null ? null : (
				<span className="text-xs text-subtle">
					{product.discount.name} · {product.discount.percent}% off
				</span>
			)}
			<PrimaryButton
				data-action={`get ${product.license}`}
				disabled={selection !== undefined}
				onClick={() => setSelectionFn(price)}
			>
				{amount === 0 ? "Get for free" : `Buy for ${formatted} + tax`}
			</PrimaryButton>
			{selection === undefined ? null : (
				<CheckoutDialog
					catalog={catalog}
					license={product.license}
					currency={selection.currency}
					name={product.name}
					free={readPriceAmountFn(selection, product.discount) === 0}
					onCloseFn={() => setSelectionFn(undefined)}
				/>
			)}
		</div>
	);
};
