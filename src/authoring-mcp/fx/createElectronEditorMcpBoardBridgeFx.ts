import { Effect } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";

import { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import type { BoardCommandBatchResult } from "~/editor-board/type/BoardCommandBatchResult";
import { readProjectFx } from "~/project-authoring/fx/readProjectFx";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

/** Native command producers must stop before their Editor Board authority shuts down. */
export interface EditorMcpBoardBridge {
	readonly shutdownFx: Effect.Effect<void>;
}

export namespace createElectronEditorMcpBoardBridgeFx {
	export interface Props {
		readonly api: Pick<
			SerakkiElectronApi.Api["editorMcp"],
			"onBoardCommandFn" | "respondBoardCommandFn" | "onBoardCommandCancelFn"
		>;
		readonly owner: Pick<EditorBoardGameResource, "runCommandsFx">;
		readonly runEffectFn: (
			effect: Effect.Effect<BoardCommandBatchResult, unknown, ProjectRepository>,
			options: {
				readonly signal: AbortSignal;
			},
		) => Promise<BoardCommandBatchResult>;
	}
}

/** Owns native Board request admission, cancellation and transport response settlement. */
export const createElectronEditorMcpBoardBridgeFx = Effect.fn(
	"createElectronEditorMcpBoardBridgeFx",
)(({ api, owner, runEffectFn }: createElectronEditorMcpBoardBridgeFx.Props) =>
	Effect.gen(function* () {
		const activeCommands = new Map<string, AbortController>();
		const unsubscribeFn = yield* Effect.sync(() =>
			api.onBoardCommandFn((request) => {
				const controller = new AbortController();
				activeCommands.set(request.id, controller);
				void runEffectFn(
					Effect.gen(function* () {
						const input = BoardCommandSchema.parse({
							commands: request.commands,
						});
						const project = yield* readProjectFx({
							projectId: request.projectId,
						});
						return yield* owner.runCommandsFx(project, input.commands);
					}),
					{
						signal: controller.signal,
					},
				)
					.then(
						(result) =>
							api.respondBoardCommandFn({
								id: request.id,
								result,
							}),
						(cause) =>
							api.respondBoardCommandFn({
								id: request.id,
								error: cause instanceof Error ? cause.message : String(cause),
							}),
					)
					.finally(() => activeCommands.delete(request.id));
			}),
		);
		const unsubscribeCancelFn = yield* Effect.sync(() =>
			api.onBoardCommandCancelFn((id) => activeCommands.get(id)?.abort()),
		).pipe(
			Effect.onError(() =>
				Effect.sync(() => {
					unsubscribeFn();
					for (const command of activeCommands.values()) command.abort();
				}),
			),
		);
		return {
			shutdownFx: Effect.sync(() => {
				unsubscribeFn();
				unsubscribeCancelFn();
				for (const command of activeCommands.values()) command.abort();
			}),
		} satisfies EditorMcpBoardBridge;
	}),
);
