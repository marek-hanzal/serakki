import { match } from "ts-pattern";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { Effect } from "effect";
import { CircleAlert, CircleCheck, KeyRound, LoaderCircle, RotateCw } from "lucide-react";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Status } from "~/ui/ui/Status";
import { useCheckoutController } from "./useCheckoutController";

/** The same payment Atom mounts in the account page and owns refresh-only recovery. */
export const CheckoutPayment = ({
	free,
	...props
}: useCheckoutController.Props & {
	readonly free: boolean;
}) => {
	const controller = useCheckoutController(props);
	const error = Effect.runSync(readSettledAsyncResultErrorFx(controller.result));
	const pendingTitle = match({
		stage: controller.stage,
		free,
	})
		.with(
			{
				stage: "refreshing",
			},
			() => "Checking your access…",
		)
		.with(
			{
				free: true,
			},
			() => "Getting your game…",
		)
		.otherwise(() => "Opening checkout…");
	return (
		<div
			data-ui="CheckoutPayment"
			className="group/payment grid min-h-80 w-full min-w-0 text-foreground [&>[data-ui=Status]]:col-start-1 [&>[data-ui=Status]]:row-start-1 [&>[data-ui=Status]]:animate-[my-checkout-enter_240ms_ease-out_both]"
		>
			<div
				data-ui="StripeCheckoutMount"
				className="col-start-1 row-start-1 min-w-0 [&:not(:empty)]:animate-[my-checkout-enter_240ms_ease-out_both]"
				ref={controller.elementFn}
			/>
			{/* Stripe owns the mount contents; keep the loader until its native form exists. */}
			{controller.result.waiting ? (
				<div className="col-start-1 row-start-1 animate-[my-checkout-enter_240ms_ease-out_both] group-has-[[data-ui=StripeCheckoutMount]:not(:empty)]/payment:hidden">
					<Status
						icon={LoaderCircle}
						iconSpin
						size="large"
						variant="flat"
						title={pendingTitle}
						description={
							controller.stage === "refreshing"
								? "Checking the latest access on your account."
								: "The next step will appear here."
						}
					/>
				</div>
			) : null}
			{controller.result._tag === "Success" && !controller.result.waiting ? (
				<Status
					icon={CircleCheck}
					size="large"
					variant="flat"
					title="Your order was submitted."
					description="Access updates after payment is confirmed."
					action={
						<PrimaryButton
							className="gap-2"
							data-action="refresh purchased access"
							onClick={controller.refreshFn}
						>
							<RotateCw className="size-4" /> Refresh access
						</PrimaryButton>
					}
				/>
			) : null}
			{match(error)
				.with(undefined, () => null)
				.with(
					{
						_tag: "EntitlementError",
					},
					() => (
						<Status
							icon={KeyRound}
							size="large"
							variant="flat"
							title="Your access couldn’t be refreshed."
							description="Try again without repeating payment."
							action={
								<PrimaryButton
									className="gap-2"
									data-action="refresh purchased access"
									onClick={controller.refreshFn}
								>
									<RotateCw className="size-4" /> Refresh access
								</PrimaryButton>
							}
						/>
					),
				)
				.with(
					{
						_tag: "StripeError",
					},
					(error) => {
						const copy = match(error.reason)
							.with("country-unavailable", () => ({
								title: "Purchases aren’t available for this billing country.",
								description:
									"The available countries may have changed. Reload this page and check your billing country before continuing.",
								action: "Reload checkout",
							}))
							.with("product-unavailable", () => ({
								title: "This game is currently unavailable.",
								description: "Please try again later.",
								action: "Try again",
							}))
							.otherwise(() => ({
								title: "Checkout couldn’t be opened.",
								description: "The payment form didn’t load. Give it another try.",
								action: "Try again",
							}));
						return (
							<Status
								icon={CircleAlert}
								size="large"
								variant="flat"
								title={copy.title}
								description={copy.description}
								action={
									<PrimaryButton
										className="gap-2"
										data-action={
											error.reason === "country-unavailable"
												? "reload checkout"
												: "retry checkout"
										}
										onClick={controller.retryFn}
									>
										<RotateCw className="size-4" /> {copy.action}
									</PrimaryButton>
								}
							/>
						);
					},
				)
				.exhaustive()}
		</div>
	);
};
