import { StudioBoardPlayback } from "~studio/studio-board/ui/StudioBoardPlayback";
import { Scrollable } from "~studio/ui/ui/Scrollable";
import { Markdown } from "~studio/ui/ui/Markdown";
import { createClientOnlyFn } from "@tanstack/react-start";
import { match } from "ts-pattern";
import { useAtomValue } from "@effect/atom-react";
import { Outlet } from "@tanstack/react-router";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { GameLanguageContext } from "~/game-language/ui/GameLanguageContext";
import { GamePackTranslationProvider } from "~/game-presentation/ui/GamePackTranslationProvider";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import { StudioBoardGameAtom } from "~studio/studio-board/atom/StudioBoardGameAtom";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { PlayableGameResources } from "~/game-shell/ui/PlayableGameResources";
import { StudioBoardToolbar } from "~studio/studio-board/ui/StudioBoardToolbar";
import { PlayableGameShell } from "~/game-shell/ui/PlayableGameShell";
import { FailureScreen } from "~studio/ui/ui/FailureScreen";
import { StudioBoardViewport } from "~studio/studio-board/ui/StudioBoardViewport";

type StudioGameResource = GameEngineResource<StudioBoardGame>;
const StudioBoardStatus = ({
	detail,
	title,
}: {
	readonly detail: ReactNode;
	readonly title: ReactNode;
}) => (
	<Scrollable
		as="section"
		className="grid size-full place-items-center p-3"
		data-ui="StudioBoardStatus"
	>
		<div className="w-full max-w-xl rounded-2xl border border-line bg-surface-raised p-6 text-center shadow-xl">
			<h1 className="text-xl font-semibold">{title}</h1>
			<div className="mt-3 break-words text-sm leading-6 text-muted">{detail}</div>
		</div>
	</Scrollable>
);
const StudioBoardReady = ({
	resource,
	language,
	project,
}: {
	readonly resource: StudioGameResource;
	readonly project: ProjectPayloadSchema.Type;
	readonly language: GameLanguageSchema.Type;
}) => {
	const failure = useSyncExternalStore(
		resource.subscribeCriticalFailureFn,
		resource.getCriticalFailureFn,
		resource.getCriticalFailureFn,
	);
	if (failure !== null) {
		return (
			<FailureScreen
				dataUi="StudioBoardStatus"
				description="An unexpected error stopped the Board. Your project is still open, but this game session cannot continue."
				title="Studio game stopped"
			/>
		);
	}
	return (
		<StudioBoardPlayback
			game={resource.game}
			project={project}
		>
			<GameEngineProvider game={resource.game}>
				<GamePackTranslationProvider config={resource.game.config}>
					<GameLanguageContext value={language}>
						<PlayableGameResources>
							<PlayableGameShell routePresentation="embedded-transition">
								<Outlet />
							</PlayableGameShell>
						</PlayableGameResources>
					</GameLanguageContext>
				</GamePackTranslationProvider>
			</GameEngineProvider>
		</StudioBoardPlayback>
	);
};

/** A preview language belongs to this Board visit, independently of project writes and Game resets. */
const StudioBoardProjectView = ({ project }: { readonly project: ProjectPayloadSchema.Type }) => {
	const [previewLanguage, setPreviewLanguageFn] = useState<GameLanguageSchema.Type>("en");
	const state = useAtomValue(StudioBoardGameAtom);
	if (state.type === "fatal") throw state.cause;
	const ready =
		state.type === "ready" &&
		state.resource.game.projectId === project.projectId &&
		state.resource.game.projectRevision === project.revision;
	return (
		<StudioBoardViewport
			projectId={project.projectId}
			header={
				<StudioBoardToolbar
					game={ready ? state.resource.game : undefined}
					project={project}
					previewLanguage={previewLanguage}
					onPreviewLanguageChangeFn={setPreviewLanguageFn}
				/>
			}
		>
			<section
				className="size-full min-h-0"
				data-ui="StudioBoard"
			>
				{match(state)
					.with(
						{
							type: "ready",
							resource: {
								game: {
									projectId: project.projectId,
									projectRevision: project.revision,
								},
							},
						},
						(state) => (
							<StudioBoardReady
								key={state.resource.game.diagnosticSessionId}
								resource={state.resource}
								project={project}
								language={previewLanguage}
							/>
						),
					)
					.with(
						{
							type: "failed",
							projectId: project.projectId,
							projectRevision: project.revision,
						},
						() => (
							<FailureScreen
								dataUi="StudioBoardStatus"
								description="This project could not be prepared for the Board. Review your changes before trying again."
								title="Studio game could not synchronize"
							/>
						),
					)
					.otherwise(() => (
						<StudioBoardStatus
							detail={
								<Markdown>
									{"Starting a fresh game from your **latest saved project**."}
								</Markdown>
							}
							title="Preparing Studio game…"
						/>
					))}
			</section>
		</StudioBoardViewport>
	);
};

export const StudioProjectIdBoardView = {
	component: createClientOnlyFn(() => {
		const project = useStudioProject();
		return (
			<StudioBoardProjectView
				key={project.projectId}
				project={project}
			/>
		);
	}),
};
