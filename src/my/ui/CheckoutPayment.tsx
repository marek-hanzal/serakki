import { match } from "ts-pattern";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { Effect } from "effect";
import { LinkButton } from "~/ui/ui/LinkButton";
import { useCheckoutController } from "./useCheckoutController";

/** The same payment Atom mounts in the account page and owns refresh-only recovery. */
export const CheckoutPayment = ({
	name,
	free,
	onCloseFn,
	...props
}: useCheckoutController.Props & {
	readonly name: string;
	readonly free: boolean;
	readonly onCloseFn?: () => void;
}) => {
	const controller = useCheckoutController(props);
	const error = Effect.runSync(readSettledAsyncResultErrorFx(controller.result));
	return (
		<div
			data-ui="CheckoutPayment"
			className="w-full text-foreground"
		>
			<div className="mb-4 flex items-center justify-between gap-4">
				<h2 className="text-lg font-semibold">{name}</h2>
				{onCloseFn === undefined ? null : (
					<LinkButton
						data-action="close checkout"
						onClick={onCloseFn}
					>
						Change selection
					</LinkButton>
				)}
			</div>
			<div
				data-ui="StripeCheckoutMount"
				ref={controller.elementFn}
			/>
			{controller.result.waiting && free ? <p>Getting your game…</p> : null}
			{controller.result.waiting && props.initialCommand === "refresh" ? (
				<p className="text-muted">Checking your access…</p>
			) : null}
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
			{match(error)
				.with(undefined, () => null)
				.with(
					{
						_tag: "EntitlementError",
					},
					() => (
						<div className="mt-4">
							<p>
								Your access couldn’t be refreshed. Try again without repeating
								payment.
							</p>
							<LinkButton
								data-action="refresh purchased access"
								onClick={controller.refreshFn}
							>
								Refresh access
							</LinkButton>
						</div>
					),
				)
				.with(
					{
						_tag: "StripeError",
					},
					(error) => (
						<p className="mt-4 text-error">
							{error.reason === "product-unavailable"
								? "This game is currently unavailable. Please try again later."
								: "Checkout couldn’t be completed. Return to the offer and try again."}
						</p>
					),
				)
				.exhaustive()}
		</div>
	);
};
