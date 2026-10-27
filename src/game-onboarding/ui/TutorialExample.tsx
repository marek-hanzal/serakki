import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { GameCriticalFailureBoundary } from "~/game-presentation/ui/GameCriticalFailureBoundary";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Cause, Effect, Exit } from "effect";
import { RotateCcw } from "lucide-react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createTutorialGameFx } from "~/game-onboarding/fx/createTutorialGameFx";
import { TutorialConfig } from "~/game-onboarding/constant/TutorialConfig";
import type { TutorialTemplateUid } from "~/game-onboarding/type/TutorialTemplateUid";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { useRuntimeSelector } from "~/game-presentation/ui/useRuntimeSelector";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { GamePackTranslationProvider } from "~/game-presentation/ui/GamePackTranslationProvider";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import type { GameAudioControl } from "~/game-audio/type/GameAudioControl";
import { PlayableGameShell } from "~/game-shell/ui/PlayableGameShell";
import { PixiBoardSurface } from "~/game-scene/ui/PixiBoardSurface";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import { CameraEvent } from "~/game-scene/constant/CameraEvent";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";
import { Canvas } from "~/ui/ui/Canvas";
import { PreviewStyle } from "~/ui/constant/PreviewStyle";
import { LinkButton } from "~/ui/ui/LinkButton";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
const silentAudio: GameAudioControl = {
	requestDetailMusicFn: () => undefined,
	playSfxEventFn: () => undefined,
};
function PracticeBoard({ templateUid }: { readonly templateUid: TutorialTemplateUid }) {
	const frameBoardFn = useCallback(
		(runtime: MainRuntime) => {
			let framed = false;
			const frameFn = () => {
				if (framed || !document.hasFocus() || document.hidden) return;
				const template = TutorialConfig.templates.find((t) => t.uid === templateUid);
				if (template === undefined) return;
				const layout = readMainLayoutFn({
					boardWidth: template.width,
					boardHeight: template.height,
				});
				const zoom =
					templateUid === "puppy-example" || templateUid === "puppy-play-example"
						? Math.max(
								runtime.canvas.clientWidth / layout.width,
								runtime.canvas.clientHeight / layout.height,
							)
						: 0.2;
				const detail = {
					kind: "pose",
					x: 0.5,
					y: 0.5,
					zoom,
				} satisfies CameraEvent.Detail;
				runtime.canvas.dispatchEvent(
					new CustomEvent(CameraEvent, {
						detail,
					}),
				);
				framed = true;
			};
			frameFn();
			window.addEventListener("focus", frameFn);
			document.addEventListener("visibilitychange", frameFn);
			runtime.canvas.addEventListener("pointerenter", frameFn);
			return () => {
				window.removeEventListener("focus", frameFn);
				document.removeEventListener("visibilitychange", frameFn);
				runtime.canvas.removeEventListener("pointerenter", frameFn);
			};
		},
		[
			templateUid,
		],
	);
	return (
		<Canvas>
			<PlayableGameShell routePresentation="embedded">
				<PixiBoardSurface
					edgePan={false}
					onRuntimeReadyFn={frameBoardFn}
				/>
			</PlayableGameShell>
		</Canvas>
	);
}

function usePracticeGame(templateUid: TutorialTemplateUid) {
	const [result, setResultFn] = useState<
		| {
				readonly kind: "loading";
		  }
		| {
				readonly kind: "ready";
				readonly resource: GameEngineResource;
		  }
		| {
				readonly kind: "failed";
				readonly error: unknown;
		  }
	>({
		kind: "loading",
	});
	useEffect(() => {
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const resource = yield* createTutorialGameFx(templateUid);
					if (controller.signal.aborted) return;
					setResultFn({
						kind: "ready",
						resource,
					});
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isFailure(exit) && !controller.signal.aborted)
				setResultFn({
					kind: "failed",
					error: exit.cause,
				});
			else if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
				console.error("Tutorial failed to close.", exit.cause);
		});
		return () => controller.abort();
	}, [
		templateUid,
	]);
	if (result.kind === "failed") throw result.error;
	return result.kind === "ready" ? result.resource : undefined;
}

function Practice({ templateUid }: { readonly templateUid: TutorialTemplateUid }) {
	const resource = usePracticeGame(templateUid);
	const game = resource?.game;
	const { translate } = useGameTranslation();
	if (game === undefined || resource === undefined)
		return (
			<div className="grid size-full place-items-center text-sm text-muted">
				{translate("Preparing a little world…")}
			</div>
		);
	return (
		<GameCriticalFailureBoundary resource={resource}>
			<GameAudioContext value={silentAudio}>
				<GamePackTranslationProvider config={game.config}>
					<GameEngineProvider game={game}>
						<PracticeBoard templateUid={templateUid} />
					</GameEngineProvider>
				</GamePackTranslationProvider>
			</GameAudioContext>
		</GameCriticalFailureBoundary>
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
			className={PreviewStyle.panel}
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
	templateUid,
}: {
	readonly title: string;
	readonly copy: string;
	readonly templateUid: TutorialTemplateUid;
}) {
	const [version, setVersionFn] = useState(0);
	return (
		<Preview
			title={title}
			copy={copy}
			resetFn={() => setVersionFn((v) => v + 1)}
			resetAction={`reset ${templateUid}`}
		>
			<div
				style={{
					height:
						templateUid === "puppy-example" || templateUid === "puppy-play-example"
							? 310
							: 208,
				}}
				data-example={templateUid}
			>
				<Practice
					key={version}
					templateUid={templateUid}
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
			className={`${PreviewStyle.panel} relative mt-2 h-[520px]`}
			data-ui="TutorialProductionExample"
		>
			<div
				className="h-full"
				data-example="production-example"
			>
				<Practice
					key={version}
					templateUid="production-example"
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

const readCurrentSpaceFn = (runtime: RuntimeSchema.Type) => runtime.currentSpace;

function PortalBoard({
	game,
	resetFn,
}: {
	readonly game: GameEngine;
	readonly resetFn: () => void;
}) {
	const currentSpace = useRuntimeSelector(game, readCurrentSpaceFn);
	const inCamp = currentSpace === 0;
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
					<PracticeBoard templateUid={"portal-camp-example"} />
				</div>
			</Preview>
		</div>
	);
}

function PortalPractice({ resetFn }: { readonly resetFn: () => void }) {
	const resource = usePracticeGame("portal-camp-example");
	const game = resource?.game;
	const { translate } = useGameTranslation();
	if (game === undefined || resource === undefined)
		return (
			<div className="mt-6 grid h-[414px] place-items-center text-muted">
				{translate("Finding a way…")}
			</div>
		);
	return (
		<GameCriticalFailureBoundary resource={resource}>
			<GameAudioContext value={silentAudio}>
				<GamePackTranslationProvider config={game.config}>
					<GameEngineProvider game={game}>
						<PortalBoard
							game={game}
							resetFn={resetFn}
						/>
					</GameEngineProvider>
				</GamePackTranslationProvider>
			</GameAudioContext>
		</GameCriticalFailureBoundary>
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
				readonly templateUid: "production-example";
		  }
		| {
				readonly templateUid: "portal-camp-example";
		  }
		| {
				readonly templateUid: Exclude<
					TutorialTemplateUid,
					"production-example" | "portal-camp-example"
				>;
				readonly title: string;
				readonly copy: string;
		  },
) => {
	if (props.templateUid === "production-example") return <ProductionExample />;
	if (props.templateUid === "portal-camp-example") return <PortalExample />;
	return (
		<Example
			templateUid={props.templateUid}
			title={props.title}
			copy={props.copy}
		/>
	);
};
