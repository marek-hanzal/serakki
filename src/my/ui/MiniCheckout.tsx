import { LinkButton } from "~/ui/ui/LinkButton";
import { useMiniCheckoutController } from "./useMiniCheckoutController";

export const MiniCheckout = (props: useMiniCheckoutController.Props) => {
	const controller = useMiniCheckoutController(props);
	return (
		<div
			data-ui="MiniCheckout"
			className="mt-2 text-sm"
		>
			<div className="flex items-center gap-3">
				{(
					[
						"eur",
						"usd",
					] as const
				).map((currency) => (
					<LinkButton
						key={currency}
						data-action={`select ${currency} price`}
						disabled={controller.pending || controller.currency === currency}
						onClick={() => controller.setCurrencyFn(currency)}
					>
						{currency.toUpperCase()} 0
					</LinkButton>
				))}
				<LinkButton
					data-action="get Serakki Mini"
					disabled={controller.pending}
					onClick={controller.checkoutFn}
				>
					{controller.pending ? "Opening Checkout…" : "Get Mini for free"}
				</LinkButton>
			</div>
			{controller.failed ? (
				<p className="mt-2 text-error">Checkout couldn’t be opened. Please try again.</p>
			) : null}
		</div>
	);
};
