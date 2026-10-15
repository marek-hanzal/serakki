import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect, Semaphore } from "effect";

import type { GameSession } from "~/game-session/type/GameSession";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { setCheatEnabledFx } from "~/game-cheat/fx/setCheatEnabledFx";
import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";

import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import { runBoardCommandBatchFx } from "~/editor-board/fx/runBoardCommandBatchFx";

/** Gives MCP HTTP tests a private manual Board without a renderer process. */
export const createManualBoardHarnessFx = Effect.fn("createManualBoardHarnessFx")(
	(repository: ProjectRepositoryService) =>
		Effect.gen(function* () {
			const gate = yield* Semaphore.make(1);
			let current:
				| {
						project: ProjectPayloadSchema.Type;
						session: GameSession;
				  }
				| undefined;
			const closeFx = gate.withPermits(1)(
				Effect.gen(function* () {
					if (current !== undefined) {
						yield* current.session.disposeWithoutSaveFx;
						current = undefined;
					}
				}),
			);
			const resetSessionFx = (project: ProjectPayloadSchema.Type) =>
				Effect.gen(function* () {
					if (current !== undefined) yield* current.session.disposeWithoutSaveFx;
					current = undefined;
					const session = yield* createGameSessionFx({
						config: project.config,
						startPaused: true,
					});
					yield* Effect.gen(function* () {
						yield* session.runFx(startFx());
						yield* session.runFx(
							setCheatEnabledFx({
								enabled: true,
							}),
						);
					}).pipe(Effect.onError(() => session.disposeWithoutSaveFx.pipe(Effect.ignore)));
					current = {
						project,
						session,
					};
					return session;
				});
			const runFx = (projectId: string, commands: BoardCommandSchema.Type["commands"]) =>
				gate.withPermits(1)(
					Effect.gen(function* () {
						const project = yield* repository.readProjectFx(projectId);
						if (project === null)
							return yield* Effect.fail(
								new Error(`Editor project ${projectId} does not exist.`),
							);
						if (
							current === undefined ||
							current.project.projectId !== projectId ||
							current.project.revision !== project.revision
						)
							yield* resetSessionFx(project);
						if (current === undefined)
							return yield* Effect.fail(new Error("Test Board could not start."));
						return yield* runBoardCommandBatchFx({
							project,
							session: current.session,
							commands,
							readModeFn: () => "manual",
							resetSessionFx: () => resetSessionFx(project),
							setModeFx: (mode) =>
								mode === "manual"
									? Effect.void
									: Effect.fail(new Error("Test Board stays in manual mode.")),
						});
					}),
				);
			return {
				runFx,
				closeFx,
			};
		}),
);
