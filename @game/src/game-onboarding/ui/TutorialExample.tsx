// long-file: 308 lines; one tutorial example family: production and preview variants share the practice provider stack and Board framing, loading/unavailable status, reset-by-remount and the Preview frame.
import { match } from "ts-pattern";
import { GameCriticalFailureBoundary } from "~/game-presentation/ui/GameCriticalFailureBoundary";
import { useCallback, useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { usePracticeGame } from "~/game-onboarding/ui/usePracticeGame";
import { frameTutorialBoardFx } from "~/game-onboarding/fx/frameTutorialBoardFx";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";
import type { TutorialPage } from "~/game-onboarding/type/TutorialPage";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { useGameSelector } from "~/game-presentation/ui/useGameSelector";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { GameEngineContext } from "~/game-presentation/context/GameEngineContext";
import { GamePackTranslationProvider } from "~/game-presentation/ui/GamePackTranslationProvider";
import { useGamePackTranslation } from "~/game-presentation/ui/useGamePackTranslation";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import type { GameAudioControl } from "~/game-audio/type/GameAudioControl";
import { PlayableGameShell } from "~/game-shell/ui/PlayableGameShell";
import { BoardSurface } from "~/game-scene/ui/BoardSurface";
import { Canvas } from "~/primitive/ui/Canvas";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";

const previewPanelClassName =
	"overflow-hidden rounded-xl border border-preview-frame bg-canvas shadow-preview";
const silentAudio: GameAudioControl = {
	playSfxEventFn: () => undefined,
};

type PracticeBoardProps = Omit<frameTutorialBoardFx.Props, "runtime">;

/** Each ready practice canvas gets its own framing, retired by the scene callback. */
function PracticeBoard({ space, framing }: PracticeBoardProps) {
	const onRuntimeReadyFn = useCallback(
		(runtime: MainRuntime) =>
			RendererRuntime.runSync(
				frameTutorialBoardFx({
					runtime,
					space,
					framing,
				}),
			),
		[
			space,
			framing,
		],
	);
	return (
		<Canvas>
			<PlayableGameShell routePresentation="embedded">
				<BoardSurface onRuntimeReadyFn={onRuntimeReadyFn} />
			</PlayableGameShell>
		</Canvas>
	);
}

/** One scoped practice Game's context: failure boundary, silent audio, pack translation and engine. */
function PracticeGameProviders({
	resource,
	children,
}: {
	readonly resource: GameEngineResource;
	readonly children: ReactNode;
}) {
	return (
		<GameCriticalFailureBoundary resource={resource}>
			<GameAudioContext value={silentAudio}>
				<GamePackTranslationProvider config={resource.game.config}>
					<GameEngineContext value={resource.game}>{children}</GameEngineContext>
				</GamePackTranslationProvider>
			</GameAudioContext>
		</GameCriticalFailureBoundary>
	);
}

/** Loading or an unavailable example occupies the Board's place; the example's own reset control stays beside it. */
function PracticeStatus({ practice }: { readonly practice: usePracticeGame.State }) {
	const { translate } = useGameTranslation();
	return (
		<div className="grid size-full place-items-center px-4 text-center text-sm text-muted">
			{translate(
				practice.kind === "unavailable"
					? "This example could not be loaded."
					: "Hold on. The world's still stretching…",
			)}
		</div>
	);
}

function ResetButton({
	resetAction,
	resetFn,
	className,
}: {
	readonly resetAction: string;
	readonly resetFn: () => void;
	readonly className?: string;
}) {
	const { translate } = useGameTranslation();
	return (
		<LinkButton
			data-action={resetAction}
			onClick={resetFn}
			title={translate("Try again")}
			className={className}
		>
			<RotateCcw className="size-4" />
		</LinkButton>
	);
}

function Preview({
	title,
	copy,
	resetFn,
	resetAction,
	children,
}: {
	readonly title: string;
	readonly copy: string | undefined;
	readonly resetFn: () => void;
	readonly resetAction: string;
	readonly children: ReactNode;
}) {
	return (
		<section
			className={previewPanelClassName}
			data-ui="TutorialExamplePreview"
		>
			<header className="flex min-h-12 items-center justify-between gap-4 px-4 py-3">
				<h3 className="text-sm font-semibold">{title}</h3>
				<ResetButton
					resetAction={resetAction}
					resetFn={resetFn}
				/>
			</header>
			{children}
			{copy === undefined ? null : (
				<p className="border-t border-preview-frame px-4 py-3 text-sm leading-5 text-muted">
					{copy}
				</p>
			)}
		</section>
	);
}

const readCurrentSpaceUidFn = (status: GameWorkerProtocolSchema.Session) => status.currentSpaceUid;

/** The current Space's pack-translated title and description head the live Board. */
function SpacePreview({
	game,
	space,
	framing,
	resetFn,
	resetAction,
}: {
	readonly game: GameEngine;
	readonly space: GameConfig.Space;
	readonly framing: PracticeBoardProps["framing"];
	readonly resetFn: () => void;
	readonly resetAction: string;
}) {
	const { translateSpaceFn } = useGamePackTranslation();
	const currentSpaceUid = useGameSelector(
		game.subscribeStatusFn,
		game.getStatusFn,
		readCurrentSpaceUidFn,
	);
	const current = game.config.spaces.find(({ uid }) => uid === currentSpaceUid) ?? space;
	return (
		<Preview
			title={translateSpaceFn(current.uid, "title", current.title)}
			copy={
				current.description === undefined
					? undefined
					: translateSpaceFn(current.uid, "description", current.description)
			}
			resetFn={resetFn}
			resetAction={resetAction}
		>
			<div
				className="h-80"
				data-example={space.uid}
			>
				<PracticeBoard
					space={space}
					framing={framing}
				/>
			</div>
		</Preview>
	);
}

function ProductionSession({
	example,
	resetFn,
}: {
	readonly example: TutorialPage.Example;
	readonly resetFn: () => void;
}) {
	const practice = usePracticeGame(example);
	const [spaceUid] = example.spaceUids;
	return (
		<section
			className={`${previewPanelClassName} relative mt-2 h-[520px]`}
			data-ui="TutorialProductionExample"
		>
			<div
				className="h-full"
				data-example={spaceUid}
			>
				{match(practice)
					.with(
						{
							kind: "ready",
						},
						({ resource, space }) => (
							<PracticeGameProviders resource={resource}>
								<PracticeBoard
									space={space}
									framing="overview"
								/>
							</PracticeGameProviders>
						),
					)
					.otherwise(() => (
						<PracticeStatus practice={practice} />
					))}
			</div>
			<ResetButton
				resetAction={`reset example ${spaceUid}`}
				resetFn={resetFn}
				className="absolute top-3 right-3 z-20 p-2"
			/>
		</section>
	);
}

function PreviewSession({
	example,
	framing,
	resetFn,
}: {
	readonly example: TutorialPage.Example;
	readonly framing: PracticeBoardProps["framing"];
	readonly resetFn: () => void;
}) {
	const practice = usePracticeGame(example);
	const resetAction = `reset example ${example.spaceUids[0]}`;
	return match(practice)
		.with(
			{
				kind: "ready",
			},
			({ resource, space }) => (
				<PracticeGameProviders resource={resource}>
					<SpacePreview
						game={resource.game}
						space={space}
						framing={framing}
						resetFn={resetFn}
						resetAction={resetAction}
					/>
				</PracticeGameProviders>
			),
		)
		.otherwise(() => (
			<Preview
				title=""
				copy={undefined}
				resetFn={resetFn}
				resetAction={resetAction}
			>
				<div className="h-80">
					<PracticeStatus practice={practice} />
				</div>
			</Preview>
		));
}

/** One practice example over real canonical sessions; Try again remounts it with a fresh session. */
export const TutorialExample = ({
	layout,
	example,
}: {
	readonly layout: TutorialPage["layout"];
	readonly example: TutorialPage.Example;
}) => {
	const [version, setVersionFn] = useState(0);
	const resetFn = () => setVersionFn((v) => v + 1);
	return layout === "production" ? (
		<ProductionSession
			key={version}
			example={example}
			resetFn={resetFn}
		/>
	) : (
		<PreviewSession
			key={version}
			example={example}
			framing={layout === "pair" ? "fill" : "overview"}
			resetFn={resetFn}
		/>
	);
};
