import { ArrowLeft, ArrowRight, Play } from "lucide-react";
import { readWebsiteImageSourceFn } from "~/site-playground/fn/readWebsiteImageSourceFn";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import type { PurchaseContractSummarySchema } from "~/purchase-contract/schema/PurchaseContractSummarySchema";
import { PurchaseContracts } from "~/purchase-contract/ui/PurchaseContracts";
import { usePurchaseWelcomeController } from "~/purchase-contract/ui/usePurchaseWelcomeController";
import { LinkButton } from "~/ui/ui/LinkButton";
import { MyGameLayout } from "./MyGameLayout";
import { useMyVisitNavigation } from "./useMyVisitNavigation";

/** Product routes admit current access; this welcome remains available on repeat visits. */
export function MyGameWelcome({
	edition,
	contracts,
	notices,
}: {
	readonly edition: "mini" | "serakki";
	readonly contracts: readonly PurchaseContractSummarySchema.Type[];
} & usePurchaseWelcomeController.Props) {
	const navigation = useMyVisitNavigation();
	const mini = edition === "mini";
	const controller = usePurchaseWelcomeController({
		notices,
	});
	const documents = [
		...controller.notices,
		...contracts.filter((contract) => !controller.notices.some(({ id }) => id === contract.id)),
	];
	return (
		<MyGameLayout
			edition={edition}
			back={
				mini ? undefined : (
					<LinkButtonLink
						className="inline-flex items-center gap-2 justify-self-start text-sm"
						data-action="return to hub"
						to="/my/hub"
						preload={false}
						disabled={!controller.ready || navigation.blocked}
						onClick={(event) => {
							if (!navigation.readAdmittedFn()) event.preventDefault();
						}}
					>
						<ArrowLeft className="size-4" /> Hub
					</LinkButtonLink>
				)
			}
		>
			<section
				className="grid w-full grid-cols-[1fr_22rem] items-center gap-16"
				data-ui="MyGameWelcome"
			>
				<div>
					<h1 className="text-6xl leading-tight font-bold tracking-tight">
						It’s yours.
						<br />
						<span className="italic text-accent">
							{mini ? "Go explore." : "Make some trouble."}
						</span>
					</h1>
					<p className="mt-6 max-w-100 text-lg leading-relaxed text-muted">
						{mini
							? "Serakki Mini is ready whenever you are. Your first discovery is waiting on the other side."
							: "Your worlds, your rules. Explore Serakki, discover Mini or make something of your own in Studio."}
					</p>
					<div
						ref={controller.noticeElementFn}
						data-ui="PurchaseWelcomeNotice"
					>
						<PurchaseContracts
							contracts={documents}
							welcome
						/>
					</div>
					{controller.failed ? (
						<p className="mt-3 text-sm text-muted">
							Your document notice couldn’t be saved.{" "}
							<LinkButton
								data-action="retry purchase notice"
								onClick={controller.retryFn}
							>
								Try again
							</LinkButton>
						</p>
					) : null}
					<div className="mt-8 flex items-center justify-between gap-6">
						<PrimaryButtonLink
							className="h-16 w-72 shrink-0 justify-between rounded-raised-action px-6 text-xl font-extrabold shadow-raised-action transition-[background,transform,box-shadow] duration-180 active:translate-y-1 active:shadow-raised-action-pressed"
							data-action={mini ? "open mini home" : "return to hub"}
							to={mini ? "/my/mini/home" : "/my/hub"}
							preload={false}
							disabled={!controller.ready || navigation.blocked}
							onClick={(event) => {
								if (!navigation.readAdmittedFn()) event.preventDefault();
							}}
						>
							{mini ? "Explore Mini" : "Go to Hub"}{" "}
							<ArrowRight className="size-6 shrink-0" />
						</PrimaryButtonLink>
						{mini ? (
							<LinkButtonLink
								className="inline-flex shrink-0 items-center gap-2 text-sm"
								data-action={`play ${edition}`}
								to="/my/game/$packageId/board"
								params={{
									packageId: mini ? "serakki-mini" : "serakki",
								}}
								search={{}}
								preload={false}
								disabled={navigation.blocked}
								onClick={(event) => {
									if (!navigation.readAdmittedFn()) event.preventDefault();
								}}
							>
								<Play className="size-4" />
								Jump straight in
							</LinkButtonLink>
						) : null}
					</div>
				</div>
				<img
					src={readWebsiteImageSourceFn(
						mini ? "world-homeland-portal" : "world-industrial-portal",
					)}
					alt=""
					className="size-88 object-contain drop-shadow-artwork"
					draggable={false}
				/>
			</section>
		</MyGameLayout>
	);
}
