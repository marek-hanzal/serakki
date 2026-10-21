import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { GameplaySpeedUpMultiplier } from "~/game-cheat/constant/GameplaySpeedUpMultiplier";
import { Effect, Exit, Scope } from "effect";

import type { StudioBoardGame } from "~/studio-board/type/StudioBoardGame";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { discardGameBootstrapFx } from "~/playable-game/fx/discardGameBootstrapFx";
import { startFx } from "~/game-start/fx/startFx";
import { setCheatEnabledFx } from "~/game-cheat/fx/setCheatEnabledFx";
import { installGameDiagnosticsFx } from "~/game-incident/fx/installGameDiagnosticsFx";

export namespace createStudioBoardGameFx {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
		readonly startPaused?: boolean;
	}
}

/** Creates one fresh canonical game session without any durable save capability. */
export const createStudioBoardGameFx = Effect.fn("createStudioBoardGameFx")(function ({
	project,
	startPaused = false,
}: createStudioBoardGameFx.Props) {
	return Effect.uninterruptibleMask((restoreFx) =>
		Effect.gen(function* () {
			const resourceUrls = yield* ProjectResourceUrls;
			const resourceScope = yield* Scope.make();
			return yield* Effect.gen(function* () {
				const resourceSession = yield* resourceUrls.openSessionFx.pipe(
					Effect.provideService(Scope.Scope, resourceScope),
				);
				const session = yield* createGameSessionFx({
					startPaused,
					speedUpMultiplier: GameplaySpeedUpMultiplier,
					config: project.config,
				});
				const resourcesByUid = new Map(
					project.resources.map((resource) => [
						resource.uid,
						resource,
					]),
				);
				const releaseResourcesFx = Scope.close(resourceScope, Exit.void).pipe(
					Effect.andThen(Effect.sync(() => resourcesByUid.clear())),
				);
				const discardFailedBootstrapFx = discardGameBootstrapFx(
					session,
					releaseResourcesFx,
				);

				return yield* restoreFx(
					Effect.gen(function* () {
						yield* session.runFx(startFx());
						yield* session.runFx(
							setCheatEnabledFx({
								enabled: true,
							}),
						);

						const diagnostics = yield* installGameDiagnosticsFx({
							projectId: project.projectId,
							projectRevision: project.revision,
							config: project.config,
							restored: false,
							runRendererEffectFn: Effect.runSync,
							session,
						});
						const disposeFx = (yield* Effect.cached(
							session.disposeWithoutSaveFx.pipe(
								Effect.tap(() => Effect.sync(() => diagnostics.close("discarded"))),
								Effect.andThen(releaseResourcesFx),
							),
						)).pipe(Effect.uninterruptible);
						const game: StudioBoardGame = {
							...session,
							config: project.config,
							resources: project.resources.map(({ uid, type }) => ({
								uid,
								type,
							})),
							diagnosticSessionId: diagnostics.sessionId,
							disposeFx,
							disposeWithoutSaveFx: disposeFx,
							projectId: project.projectId,
							projectRevision: project.revision,
							getResourceUrlFn: (resourceUid) => {
								const resource = resourcesByUid.get(resourceUid);
								if (resource === undefined)
									throw new Error(
										`Studio game resource ${resourceUid} is unavailable.`,
									);
								return resourceSession.readUrlFn({
									projectId: project.projectId,
									resourceUid,
									version: resource.version,
								});
							},
						};
						return game;
					}).pipe(Effect.onError(() => discardFailedBootstrapFx)),
				);
			}).pipe(Effect.onError((cause) => Scope.close(resourceScope, Exit.failCause(cause))));
		}),
	);
});
