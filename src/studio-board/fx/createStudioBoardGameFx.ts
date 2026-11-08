import { bindGameWorkerHostFx } from "~/playable-game/fx/bindGameWorkerHostFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { Effect, Exit, Scope } from "effect";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { GameplaySpeedUpMultiplier } from "~/game-cheat/constant/GameplaySpeedUpMultiplier";
import type { StudioBoardGame } from "~/studio-board/type/StudioBoardGame";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";

export namespace createStudioBoardGameFx {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
		readonly startPaused?: boolean;
	}
}

/** A revision-pinned Worker and media session are acquired together; Studio never receives save authority. */
export const createStudioBoardGameFx = Effect.fn("createStudioBoardGameFx")(function* ({
	project,
	startPaused = false,
}: createStudioBoardGameFx.Props) {
	const scope = yield* Scope.make();
	return yield* Effect.gen(function* () {
		const resourceSession = yield* (yield* ProjectResourceUrls).openSessionFx;
		const sessionId = yield* yield* RuntimeIdentityFx;
		const diagnostics = yield* installGameDiagnosticsFx({
			projectId: project.projectId,
			projectRevision: project.revision,
			config: project.config,
			restored: false,
			runRendererEffectFn: Effect.runSync,
			sessionId,
		});
		const client = yield* createGameWorkerClientFx({
			sessionId,
			diagnosticsFn: diagnostics.acceptFn,
			open: {
				contentKey: `${project.projectId}:${project.revision}`,
				config: serializeGameConfigFn(project.config),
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
			Effect.andThen(Scope.close(scope, Exit.void)),
			Effect.andThen(Effect.sync(() => resourcesByUid.clear())),
			Effect.uninterruptible,
		);
		return {
			...client,
			config: project.config,
			resources: project.resources.map(({ uid, type }) => ({
				uid,
				type,
			})),
			diagnosticSessionId: client.sessionId,
			disposeFx,
			disposeWithoutSaveFx: disposeFx,
			flushSaveFx: Effect.void,
			projectId: project.projectId,
			projectRevision: project.revision,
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
