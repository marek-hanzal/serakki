import { CatchBoundary } from "@tanstack/react-router";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { PackageGameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { GameCriticalFailureBoundary } from "~/game-presentation/ui/GameCriticalFailureBoundary";
import { GameIntroductionGate } from "~/installed-game/ui/GameIntroductionGate";
import { PlayableGameResources } from "~/game-shell/ui/PlayableGameResources";
import { GameShell } from "~/game-shell/ui/GameShell";
import { PlayableBoard } from "~/game-shell/ui/PlayableBoard";
import { Cheats } from "~/game-cheat/ui/Cheats";
import { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import type { Game } from "~/installed-game/type/Game";
import { Button, DangerButton, PrimaryButton } from "~/ui/ui/Button";
import { HostedGamePreferences } from "./HostedGamePreferences";
import { useHostedGameController } from "./useHostedGameController";

const HostedCheats = ({
	game,
	onBackFn,
}: {
	readonly game: Game;
	readonly onBackFn: () => void;
}) => {
	const model = useCheatsModel(game);
	return (
		<Cheats
			model={model}
			onBackFn={() => model.requestExitFn(Effect.sync(onBackFn))}
		/>
	);
};

export const GameFailure = ({
	error,
	myUrl,
}: {
	readonly error: unknown;
	readonly myUrl: string;
}) => (
	<main
		className="grid size-full place-items-center bg-canvas text-foreground"
		data-ui="HostedGameFailure"
	>
		<section className="grid w-[34rem] gap-4 rounded-2xl border border-line bg-modal p-6">
			<h1 className="text-xl font-semibold">This game could not continue</h1>
			<p className="text-sm text-muted">
				{error instanceof Error ? error.message : String(error)}
			</p>
			<Button onClick={() => window.location.reload()}>Reload game</Button>
			<Button onClick={() => window.location.assign(myUrl)}>Return to My</Button>
		</section>
	</main>
);

/** The browser target composes installed Game presentation without importing desktop routes. */
export const HostedGameApp = (props: useHostedGameController.Props) => {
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
					myUrl={props.myUrl}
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
							myUrl={props.myUrl}
						/>
					)}
				>
					<GameCriticalFailureBoundary resource={resource}>
						<PackageGameEngineProvider game={resource.game}>
							<GameIntroductionGate game={resource.game}>
								{match(controller.panel)
									.with("board", () => (
										<PlayableGameResources>
											<GameShell navigation={controller.navigation}>
												<PlayableBoard />
											</GameShell>
										</PlayableGameResources>
									))
									.with("settings", () => (
										<HostedGamePreferences
											onBackFn={controller.returnToBoardFn}
										/>
									))
									.with("cheats", () => (
										<HostedCheats
											game={resource.game}
											onBackFn={controller.returnToBoardFn}
										/>
									))
									.exhaustive()}
							</GameIntroductionGate>
						</PackageGameEngineProvider>
					</GameCriticalFailureBoundary>
				</CatchBoundary>
			),
		)
		.exhaustive();
};
