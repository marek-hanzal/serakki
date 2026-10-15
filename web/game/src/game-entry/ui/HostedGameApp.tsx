import { GameFailure } from "./GameFailure";
import { useContext } from "react";
import { GameDocumentAdmissionContext } from "./GameDocumentAdmissionContext";
import type { GameDocumentNavigation } from "../type/GameDocumentNavigation";
import { CatchBoundary, Outlet, useParams, useSearch } from "@tanstack/react-router";
import { match } from "ts-pattern";
import { PackageGameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { GameCriticalFailureBoundary } from "~/game-presentation/ui/GameCriticalFailureBoundary";
import { GameIntroductionGate } from "~/installed-game/ui/GameIntroductionGate";
import { DangerButton, PrimaryButton } from "~/ui/ui/Button";
import { Canvas } from "~/ui/ui/Canvas";
import { HostedGameNavigationContext } from "./HostedGameContext";
import { useHostedGameController } from "./useHostedGameController";

/** The browser target composes installed Game presentation without importing desktop routes. */
export const HostedGameApp = () => {
	const { packageId } = useParams({
		from: "/$packageId",
	});
	const admission = useContext(GameDocumentAdmissionContext);
	const entry = useSearch({
		from: "__root__",
	});
	if (admission.kind !== "ready")
		throw new Error("Game route requires admitted document ownership.");
	const { returnToMyFn, reloadFn } = admission;
	return (
		<Canvas>
			<HostedGameSession
				key={packageId}
				packageId={packageId}
				newGame={entry.newGame}
				returnToMyFn={returnToMyFn}
				reloadFn={reloadFn}
			/>
		</Canvas>
	);
};

const HostedGameSession = (props: useHostedGameController.Props & GameDocumentNavigation) => {
	const controller = useHostedGameController(props);
	return match(controller.state)
		.with(
			{
				kind: "loading",
			},
			() => (
				<div
					className="grid size-full place-items-center bg-canvas text-foreground"
					data-ui="HostedGameLoading"
				>
					Loading game…
				</div>
			),
		)
		.with(
			{
				kind: "failed",
			},
			({ error }) => (
				<GameFailure
					error={error}
					returnToMyFn={props.returnToMyFn}
					reloadFn={props.reloadFn}
				/>
			),
		)
		.with(
			{
				kind: "confirm-new",
			},
			({ title }) => (
				<main
					className="grid size-full place-items-center bg-canvas text-foreground"
					data-ui="HostedGameNewConfirmation"
				>
					<section className="grid w-[34rem] gap-4 rounded-2xl border border-line bg-modal p-6">
						<h1 className="text-xl font-semibold">Start {title} over?</h1>
						<p className="text-sm text-muted">
							All saves for this game will be permanently lost.
						</p>
						<DangerButton onClick={() => controller.startFn(true)}>
							Start new game
						</DangerButton>
						<PrimaryButton onClick={() => controller.startFn(false)}>
							Continue saved game
						</PrimaryButton>
					</section>
				</main>
			),
		)
		.with(
			{
				kind: "playing",
			},
			({ resource }) => (
				<CatchBoundary
					getResetKey={() =>
						resource.game.diagnosticSessionId ?? resource.game.directory.packageId
					}
					errorComponent={({ error }) => (
						<GameFailure
							error={error}
							returnToMyFn={props.returnToMyFn}
							reloadFn={props.reloadFn}
						/>
					)}
				>
					<GameCriticalFailureBoundary resource={resource}>
						<PackageGameEngineProvider game={resource.game}>
							<GameIntroductionGate game={resource.game}>
								<HostedGameNavigationContext value={controller.navigation}>
									<Outlet />
								</HostedGameNavigationContext>
							</GameIntroductionGate>
						</PackageGameEngineProvider>
					</GameCriticalFailureBoundary>
				</CatchBoundary>
			),
		)
		.exhaustive();
};
