import { bindGameWorkerHostFx } from "~/playable-game/fx/bindGameWorkerHostFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { Effect, Exit, Scope } from "effect";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { GameplaySpeedUpMultiplier } from "~/game-cheat/constant/GameplaySpeedUpMultiplier";
import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { serializeCompiledGameConfigFn } from "~/game-config/fn/serializeCompiledGameConfigFn";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";

export namespace createStudioBoardGameFx {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
		readonly startPaused: boolean;
		readonly spaceUid?: number;
		readonly launchId?: string;
	}
}

/** A revision-pinned Worker and media session are acquired together; Studio never receives save authority. */
export const createStudioBoardGameFx = Effect.fn("createStudioBoardGameFx")(function* ({
	project,
	startPaused,
	spaceUid,
	launchId,
}: createStudioBoardGameFx.Props) {
	const config =
		spaceUid === undefined
			? project.config
			: {
					...project.config,
					start: {
						...project.config.start,
						currentSpaceUid: spaceUid,
						initialSpaceUids: [
							...new Set([
								...project.config.start.initialSpaceUids,
								spaceUid,
							]),
						],
					},
				};
	if (spaceUid !== undefined && !project.config.spaces?.some((space) => space.uid === spaceUid))
		return yield* Effect.fail(new Error(`Unknown Studio Board Space: ${spaceUid}`));
	const scope = yield* Scope.make();
	return yield* Effect.gen(function* () {
		const resourceSession = yield* (yield* ProjectResourceUrls).openSessionFx(
			project.projectId,
		);
		const sessionId = yield* yield* RuntimeIdentityFx;
		const diagnostics = yield* installGameDiagnosticsFx({
			projectId: project.projectId,
			projectRevision: project.revision,
			config,
			restored: false,
			runRendererEffectFn: Effect.runSync,
			sessionId,
		});
		const client = yield* createGameWorkerClientFx({
			sessionId,
			diagnosticsFn: diagnostics.acceptFn,
			open: {
				config: serializeCompiledGameConfigFn(config),
				initial: {
					kind: "new",
				},
				preferences: {
					simpleMode: false,
					cheats: true,
				},
				simulation: {
					mode: startPaused ? "manual" : "automatic",
					speedUpMultiplier: GameplaySpeedUpMultiplier,
				},
				persistence: {
					kind: "none",
				},
				diagnostics: {
					projectId: project.projectId,
					projectRevision: project.revision,
				},
			},
		});
		const resourcesByUid = new Map(
			project.resources.map((resource) => [
				resource.uid,
				resource,
			]),
		);
		const retireHostFx = yield* bindGameWorkerHostFx(client);

		const disposeFx = retireHostFx.pipe(
			Effect.andThen(Effect.tryPromise(() => client.closeFn("discard"))),
			Effect.andThen(() =>
				diagnostics.closeFx("discarded", client.getViewFn().throughSequence),
			),
			Effect.ensuring(
				Scope.close(scope, Exit.void).pipe(
					Effect.ensuring(Effect.sync(() => resourcesByUid.clear())),
				),
			),
			Effect.uninterruptible,
		);
		return {
			...client,
			config,
			resources: project.resources.map(({ uid, type }) => ({
				uid,
				type,
			})),
			diagnosticSessionId: client.sessionId,
			disposeFx,
			disposeWithoutSaveFx: disposeFx,
			projectId: project.projectId,
			projectRevision: project.revision,
			launchId,
			getResourceUrlFn: (resourceUid) => {
				const resource = resourcesByUid.get(resourceUid);
				if (resource === undefined)
					throw new Error(`Studio game resource ${resourceUid} is unavailable.`);
				return resourceSession.readUrlFn({
					projectId: project.projectId,
					resourceUid,
					version: resource.pack?.version ?? resource.version,
					body: resource.pack === undefined ? undefined : "pack",
				});
			},
		} satisfies StudioBoardGame;
	}).pipe(
		Scope.provide(scope),
		Effect.onExit((exit) => (Exit.isFailure(exit) ? Scope.close(scope, exit) : Effect.void)),
	);
});
