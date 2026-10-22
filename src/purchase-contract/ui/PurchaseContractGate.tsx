import { useRouter } from "@tanstack/react-router";
import { useCallback, type PropsWithChildren } from "react";
import { FileCheck2 } from "lucide-react";
import { match } from "ts-pattern";
import { Overlay } from "~/ui/ui/Overlay";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { PurchaseContracts } from "./PurchaseContracts";
import { usePurchaseContractGateController } from "./usePurchaseContractGateController";

/** Both hosted play and installer entry wait for the same persisted document acknowledgment. */
export function PurchaseContractGate({
	children,
	purpose,
}: PropsWithChildren<usePurchaseContractGateController.Props>) {
	const { result, notice, continueFn } = usePurchaseContractGateController({
		purpose,
	});
	const router = useRouter();
	const closeFn = useCallback(() => {
		void router.navigate({
			to: "/my/hub",
		});
	}, [
		router,
	]);
	if (result._tag === "Success" && !result.waiting && result.value.length === 0) return children;
	if (result._tag === "Initial") return <LoadingScreen delayMs={1_000} />;
	const failed = result._tag === "Failure";
	const continueLabel = match({
		waiting: result.waiting,
		failed,
		purpose,
	})
		.with(
			{
				waiting: true,
			},
			() => "Saving…",
		)
		.with(
			{
				failed: true,
			},
			() => "Try again",
		)
		.with(
			{
				purpose: "play",
			},
			() => "Continue to game",
		)
		.otherwise(() => "Continue to downloads");
	return (
		<Overlay onCloseFn={closeFn}>
			<section
				data-ui="PurchaseContractGate"
				className="w-[40rem] max-h-[85vh] overflow-y-auto rounded-2xl border border-line bg-modal p-8 text-foreground shadow-2xl"
			>
				<FileCheck2
					className="mb-5 size-10 text-accent"
					strokeWidth={1.5}
				/>
				<h1 className="text-3xl font-bold tracking-tight">Your purchase documents.</h1>
				<p className="mt-4 text-sm leading-relaxed text-muted">
					Your original purchase confirmation and contract are stored in your profile. You
					can download and keep a copy now or later.
				</p>
				{notice === undefined ? null : (
					<PurchaseContracts
						contracts={[
							notice,
						]}
						welcome
					/>
				)}
				{failed ? (
					<p className="my-5 text-sm text-error">
						Your purchase documents couldn’t be confirmed. Try again before continuing.
					</p>
				) : null}
				<div className="mt-6 flex items-center justify-between gap-5">
					<LinkButton
						data-action="leave purchase confirmation"
						onClick={closeFn}
					>
						Back to Hub
					</LinkButton>
					<PrimaryButton
						data-action={
							failed ? "retry purchase confirmation" : "confirm purchase documents"
						}
						disabled={result.waiting}
						onClick={continueFn}
					>
						{continueLabel}
					</PrimaryButton>
				</div>
			</section>
		</Overlay>
	);
}
