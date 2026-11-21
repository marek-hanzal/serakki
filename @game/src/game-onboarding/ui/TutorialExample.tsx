// long-file: 297 lines; one tutorial example family: all three variants share the practice provider stack and reset-by-remount policy; the default and portal variants also share the Preview frame.
import { TutorialUid } from "~/game-onboarding/constant/TutorialUid";
import { match } from "ts-pattern";
import { GameCriticalFailureBoundary } from "~/game-presentation/ui/GameCriticalFailureBoundary";
import { useState, type ReactNode } from "react";
import { RotateCcw } from "lucide-react";
import { usePracticeGame } from "~/game-onboarding/ui/usePracticeGame";
import { usePracticeBoardController } from "~/game-onboarding/ui/usePracticeBoardController";
import type { TutorialSpaceUid } from "~/game-onboarding/type/TutorialSpaceUid";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { useGameSelector } from "~/game-presentation/ui/useGameSelector";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { GamePackTranslationProvider } from "~/game-presentation/ui/GamePackTranslationProvider";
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
interface PracticeBoardProps extends usePracticeBoardController.Props {}

function PracticeBoard({ spaceUid }: PracticeBoardProps) {
	const { onRuntimeReadyFn } = usePracticeBoardController({
		spaceUid,
	});
	return (
		<Canvas>
			<PlayableGameShell routePresentation="embedded">
				<BoardSurface
					edgePan={false}
					onRuntimeReadyFn={onRuntimeReadyFn}
				/>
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
					<GameEngineProvider game={resource.game}>{children}</GameEngineProvider>
				</GamePackTranslationProvider>
			</GameAudioContext>
		</GameCriticalFailureBoundary>
	);
}

function Practice({ spaceUid }: { readonly spaceUid: TutorialSpaceUid }) {
	const resource = usePracticeGame(spaceUid);
	const game = resource?.game;
	const { translate } = useGameTranslation();
	if (game === undefined || resource === undefined)
		return (
			<div className="grid size-full place-items-center text-sm text-muted">
				{translate("Hold on. The world's still stretching…")}
			</div>
		);
	return (
		<PracticeGameProviders resource={resource}>
			<PracticeBoard spaceUid={spaceUid} />
		</PracticeGameProviders>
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
	readonly copy: string;
	readonly resetFn: () => void;
	readonly resetAction: string;
	readonly children: ReactNode;
}) {
	const { translate } = useGameTranslation();
	return (
		<section
			className={previewPanelClassName}
			data-ui="TutorialExamplePreview"
		>
			<header className="flex min-h-12 items-center justify-between gap-4 px-4 py-3">
				<h3 className="text-sm font-semibold">{translate(title)}</h3>
				{
					<LinkButton
						data-action={resetAction}
						onClick={resetFn}
						title={translate("Try again")}
					>
						<RotateCcw className="size-4" />
					</LinkButton>
				}
			</header>
			{children}
			<p className="border-t border-preview-frame px-4 py-3 text-sm leading-5 text-muted">
				{translate(copy)}
			</p>
		</section>
	);
}

function Example({
	title,
	copy,
	spaceUid,
}: {
	readonly title: string;
	readonly copy: string;
	readonly spaceUid: TutorialSpaceUid;
}) {
	const [version, setVersionFn] = useState(0);
	return (
		<Preview
			title={title}
			copy={copy}
			resetFn={() => setVersionFn((v) => v + 1)}
			resetAction={`reset ${spaceUid}`}
		>
			<div
				style={{
					height:
						spaceUid === TutorialUid.space.puppy ||
						spaceUid === TutorialUid.space.puppyPlay
							? 310
							: 208,
				}}
				data-example={spaceUid}
			>
				<Practice
					key={version}
					spaceUid={spaceUid}
				/>
			</div>
		</Preview>
	);
}

function ProductionExample() {
	const { translate } = useGameTranslation();
	const [version, setVersionFn] = useState(0);
	return (
		<section
			className={`${previewPanelClassName} relative mt-2 h-[520px]`}
			data-ui="TutorialProductionExample"
		>
			<div
				className="h-full"
				data-example="production-example"
			>
				<Practice
					key={version}
					spaceUid={TutorialUid.space.production}
				/>
			</div>
			<LinkButton
				data-action="reset production-example"
				onClick={() => setVersionFn((v) => v + 1)}
				title={translate("Try again")}
				className="absolute top-3 right-3 z-20 p-2"
			>
				<RotateCcw className="size-4" />
			</LinkButton>
		</section>
	);
}

const readCurrentSpaceUidFn = (status: GameWorkerProtocolSchema.Session) => status.currentSpaceUid;

function PortalBoard({
	game,
	resetFn,
}: {
	readonly game: GameEngine;
	readonly resetFn: () => void;
}) {
	const currentSpaceUid = useGameSelector(
		game.subscribeStatusFn,
		game.getStatusFn,
		readCurrentSpaceUidFn,
	);
	const inCamp = currentSpaceUid === TutorialUid.space.portalCamp;
	return (
		<div
			className="mx-auto mt-6 w-[560px]"
			data-ui="TutorialPortalExample"
		>
			<Preview
				title={inCamp ? "By the campfire" : "Forest clearing"}
				copy={
					inCamp
						? "Click the portal and head to the clearing."
						: "The return portal takes you back to the campfire."
				}
				resetFn={resetFn}
				resetAction="reset portal example"
			>
				<div
					className="h-80"
					data-example={"portal-camp-example"}
				>
					<PracticeBoard spaceUid={TutorialUid.space.portalCamp} />
				</div>
			</Preview>
		</div>
	);
}

function PortalPractice({ resetFn }: { readonly resetFn: () => void }) {
	const resource = usePracticeGame(TutorialUid.space.portalCamp);
	const game = resource?.game;
	const { translate } = useGameTranslation();
	if (game === undefined || resource === undefined)
		return (
			<div className="mt-6 grid h-[414px] place-items-center text-muted">
				{translate("Finding a way…")}
			</div>
		);
	return (
		<PracticeGameProviders resource={resource}>
			<PortalBoard
				game={game}
				resetFn={resetFn}
			/>
		</PracticeGameProviders>
	);
}

function PortalExample() {
	const [version, setVersionFn] = useState(0);
	return (
		<PortalPractice
			key={version}
			resetFn={() => setVersionFn((v) => v + 1)}
		/>
	);
}

/** Practice UI binds real canonical sessions and native item details, without an installed-game capability. */

export const TutorialExample = (
	props:
		| {
				readonly spaceUid: typeof TutorialUid.space.production;
		  }
		| {
				readonly spaceUid: typeof TutorialUid.space.portalCamp;
		  }
		| {
				readonly spaceUid: Exclude<
					TutorialSpaceUid,
					typeof TutorialUid.space.production | typeof TutorialUid.space.portalCamp
				>;
				readonly title: string;
				readonly copy: string;
		  },
) =>
	match(props)
		.with(
			{
				spaceUid: TutorialUid.space.production,
			},
			() => <ProductionExample />,
		)
		.with(
			{
				spaceUid: TutorialUid.space.portalCamp,
			},
			() => <PortalExample />,
		)
		.otherwise(({ spaceUid, title, copy }) => (
			<Example
				spaceUid={spaceUid}
				title={title}
				copy={copy}
			/>
		));
