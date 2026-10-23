import { Check, Circle, CircleAlert, LoaderCircle } from "lucide-react";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { LinkButton } from "~/ui/ui/LinkButton";
import { useCheckoutController } from "./useCheckoutController";

const steps = [
	{
		stage: "preparing",
		label: "Preparing your game",
	},
	{
		stage: "confirming",
		label: "Confirming your claim",
	},
	{
		stage: "refreshing",
		label: "Yay! It’s yours now.",
	},
] as const;

const stepIcons = {
	complete: Check,
	active: LoaderCircle,
	error: CircleAlert,
	pending: Circle,
};

/** Inline claim progress borrows the shared Checkout owner; only explicit retry remounts a failed claim. */
export function MyGameClaimProgress({
	catalog,
	license,
	onCompleteFx,
	retryDisabled,
	onRetryFn,
}: Pick<useCheckoutController.Props, "catalog" | "license" | "onCompleteFx"> & {
	readonly retryDisabled: boolean;
	readonly onRetryFn: () => void;
}) {
	const controller = useCheckoutController({
		catalog,
		onCompleteFx,
		license,
	});
	const error = Effect.runSync(readSettledAsyncResultErrorFx(controller.result));
	const current = steps.findIndex(({ stage }) => stage === controller.stage);
	const complete = controller.result._tag === "Success" && !controller.result.waiting;
	return (
		<div
			className="max-w-100 text-left text-sm"
			data-ui="MyGameClaimProgress"
		>
			<div ref={controller.elementFn} />
			<div className="grid gap-2">
				{steps.map(({ stage, label }, index) => {
					const status = match({
						complete: complete || index < current,
						pending: index > current,
						failed: error !== undefined,
					})
						.returnType<keyof typeof stepIcons>()
						.with(
							{
								complete: true,
							},
							() => "complete",
						)
						.with(
							{
								pending: true,
							},
							() => "pending",
						)
						.with(
							{
								failed: true,
							},
							() => "error",
						)
						.otherwise(() => "active");
					const Icon = stepIcons[status];
					return (
						<div
							key={stage}
							{...readDataUiFn({
								dataUi: "MyMiniClaimStep",
								state: {
									status,
								},
							})}
							className="group flex h-6 items-center gap-3 text-muted data-[ui-status=complete]:text-accent data-[ui-status=pending]:text-subtle data-[ui-status=error]:text-error-foreground"
						>
							<Icon className="size-4 shrink-0 group-data-[ui-status=active]:animate-spin" />
							{label}
						</div>
					);
				})}
			</div>
			{error === undefined ? null : (
				<div className="mt-3 text-muted">
					{match(error)
						.with(
							{
								_tag: "EntitlementError",
							},
							() => (
								<>
									<p>Your claim is confirmed. Access isn’t ready yet.</p>
									<LinkButton
										className="mt-1"
										data-action="refresh purchased access"
										onClick={controller.refreshFn}
									>
										Refresh access
									</LinkButton>
								</>
							),
						)
						.with(
							{
								_tag: "StripeError",
								reason: "product-unavailable",
							},
							() => (
								<p>This game is currently unavailable. Please try again later.</p>
							),
						)
						.with(
							{
								_tag: "StripeError",
							},
							() => (
								<>
									<p>Your claim was interrupted. Give it another go.</p>
									<LinkButton
										className="mt-1"
										data-action={`retry ${license} claim`}
										disabled={retryDisabled}
										onClick={onRetryFn}
									>
										Try claim again
									</LinkButton>
								</>
							),
						)
						.exhaustive()}
				</div>
			)}
		</div>
	);
}
