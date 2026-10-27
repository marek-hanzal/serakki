import { ModalStyle } from "~/ui/constant/ModalStyle";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { GameLanguageProvider } from "~/game-language/ui/GameLanguageProvider";
import { GameFailure } from "~/cloud-game/ui/GameFailure";
import { useCloudGameNavigation } from "~/cloud-game/ui/useCloudGameNavigation";
import { type GameDocumentNavigation } from "~/cloud-game/type/GameDocumentNavigation";
import { CatchBoundary, Outlet, useParams, useSearch } from "@tanstack/react-router";
import { match } from "ts-pattern";
import { PackageGameEngineProvider } from "~/game-presentation/ui/PackageGameEngineProvider";
import { GameCriticalFailureBoundary } from "~/game-presentation/ui/GameCriticalFailureBoundary";
import { GameEntry } from "~/game-onboarding/ui/GameEntry";
import { DangerButton } from "~/ui/ui/DangerButton";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Canvas } from "~/ui/ui/Canvas";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { HostedGameNavigationContext } from "~/cloud-game/ui/HostedGameNavigationContext";
import { useHostedGameController } from "~/cloud-game/ui/useHostedGameController";
/** The browser target composes installed Game presentation without importing desktop routes. */
export const HostedGameApp = () => {
	const { packageId } = useParams({
		from: "/my/game/$packageId",
	});
	const navigation = useCloudGameNavigation(packageId);
	const entry = useSearch({
		from: "/my/game/$packageId",
	});
	const { returnToMyFn, reloadFn } = navigation;
	return (
		<GameLanguageProvider>
			<Canvas>
				<HostedGameSession
					key={packageId}
					packageId={packageId}
					newGame={entry.newGame}
					returnToMyFn={returnToMyFn}
					reloadFn={reloadFn}
				/>
			</Canvas>
		</GameLanguageProvider>
	);
};

const HostedGameSession = (props: useHostedGameController.Props & GameDocumentNavigation) => {
	const { translate, language } = useGameTranslation();

	const controller = useHostedGameController(props);
	return match(controller.state)
		.with(
			{
				kind: "loading",
			},
			() => <LoadingScreen delayMs={1_000} />,
		)
		.with(
			{
				kind: "failed",
			},
			({ error }) => (
				<GameFailure
					error={error}
					returnToMyFn={controller.returnFromFailureFn}
					reloadFn={props.reloadFn}
				/>
			),
		)
		.with(
			{
				kind: "confirm-new",
			},
			({ title, titleTranslations }) => (
				<main
					className="grid size-full place-items-center bg-canvas text-foreground"
					data-ui="HostedGameNewConfirmation"
				>
					<section
						className={`${ModalStyle.panel} grid w-[34rem] gap-4 p-[var(--ak-modal-padding)]`}
					>
						<h1 className="text-xl font-semibold">
							{(language === "en" ? undefined : titleTranslations?.[language]) ??
								title}
							: {translate("Start over?")}
						</h1>
						<p className="text-sm text-muted">
							{translate("All saves for this game will be permanently lost.")}
						</p>
						<DangerButton
							data-action="start new game"
							onClick={() => controller.startFn(true)}
						>
							{translate("Start new game")}
						</DangerButton>
						<PrimaryButton
							data-action="continue saved game"
							onClick={() => controller.startFn(false)}
						>
							{translate("Continue saved game")}
						</PrimaryButton>
					</section>
				</main>
			),
		)
		.with(
			{
				kind: "welcome",
			},
			({ newGame }) => (
				<CatchBoundary
					getResetKey={() => props.packageId}
					errorComponent={({ error }) => (
						<GameFailure
							error={error}
							returnToMyFn={props.returnToMyFn}
							reloadFn={props.reloadFn}
						/>
					)}
				>
					<GameEntry
						packageId={props.packageId}
						newGame={newGame}
						entering={<LoadingScreen delayMs={1_000} />}
						onEnterFn={controller.enterFn}
						onReturnFn={controller.returnToMyFn}
					/>
				</CatchBoundary>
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
							<HostedGameNavigationContext value={controller.navigation}>
								<Outlet />
							</HostedGameNavigationContext>
						</PackageGameEngineProvider>
					</GameCriticalFailureBoundary>
				</CatchBoundary>
			),
		)
		.exhaustive();
};
