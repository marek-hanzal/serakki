import { editorMcpCommandFn } from "~/authoring-mcp/serverfn/EditorMcpServerFns";
import { editorMcpConfigureFn } from "~/authoring-mcp/serverfn/EditorMcpServerFns";
import { editorMcpOverviewFn } from "~/authoring-mcp/serverfn/EditorMcpServerFns";
import { editorMcpContextClearFn } from "~/authoring-mcp/serverfn/EditorMcpServerFns";
import { editorMcpContextSetFn } from "~/authoring-mcp/serverfn/EditorMcpServerFns";
import { Effect, Semaphore, FiberSet } from "effect";
import type { EditorMcpService } from "~/authoring-mcp/service/EditorMcp";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import { EditorMcpCommandResultSchema } from "~/authoring-mcp/schema/EditorMcpCommandResultSchema";
export const createHttpEditorMcpFx = Effect.fn("createHttpEditorMcpFx")(function* (
	events: BackendConnection.LocalEvents,
) {
	const writes = yield* Semaphore.make(1);
	const runPromiseFn = yield* FiberSet.makeRuntimePromise<never>();
	let desired: {
		readonly projectId: string | undefined;
	} = {
		projectId: undefined,
	};
	const publishContextFx = (intent: typeof desired, clearedProjectId?: string) =>
		events.readyFx.pipe(
			Effect.andThen(
				writes.withPermits(1)(
					Effect.uninterruptible(
						Effect.tryPromise(async () => {
							if (desired !== intent) return;
							if (intent.projectId !== undefined)
								await editorMcpContextSetFn({
									fetch: events.fetchFn,
									data: {
										projectId: intent.projectId,
									},
								});
							else if (clearedProjectId !== undefined)
								await editorMcpContextClearFn({
									fetch: events.fetchFn,
									data: {
										projectId: clearedProjectId,
									},
								});
						}),
					),
				),
			),
		);
	const setProjectContextFx = (id: string) =>
		Effect.suspend(() => {
			desired = {
				projectId: id,
			};
			return publishContextFx(desired);
		});
	yield* Effect.acquireRelease(
		Effect.sync(() =>
			events.subscribeFn((event) => {
				if (event.type === "reconnected" && desired.projectId !== undefined)
					void runPromiseFn(publishContextFx(desired)).catch((cause) =>
						console.warn("Serakki could not restore the Editor context.", cause),
					);
			}),
		),
		(unsubscribeFn) => Effect.sync(unsubscribeFn),
	);
	return {
		readOverviewFx: events.readyFx.pipe(
			Effect.andThen(
				Effect.tryPromise(async () =>
					EditorMcpOverviewSchema.parse(
						await editorMcpOverviewFn({
							fetch: events.fetchFn,
						}),
					),
				),
			),
		),
		configureFx: (configuration) =>
			events.readyFx.pipe(
				Effect.andThen(
					Effect.tryPromise(async () =>
						EditorMcpOverviewSchema.parse(
							await editorMcpConfigureFn({
								fetch: events.fetchFn,
								data: configuration,
							}),
						),
					),
				),
			),
		executeCommandFx: (command) =>
			events.readyFx.pipe(
				Effect.andThen(
					Effect.tryPromise(async () =>
						EditorMcpCommandResultSchema.parse(
							await editorMcpCommandFn({
								fetch: events.fetchFn,
								data: command,
							}),
						),
					),
				),
			),
		setProjectContextFx,
		clearProjectContextFx: (id) =>
			Effect.suspend(() => {
				if (desired.projectId !== id) return Effect.void;
				desired = {
					projectId: undefined,
				};
				return publishContextFx(desired, id);
			}),
		subscribeOverviewFx: (listenerFn) =>
			Effect.acquireRelease(
				Effect.sync(() =>
					events.subscribeFn((event) => {
						if (event.type === "mcp-overview-changed") listenerFn(event.overview);
					}),
				),
				(unsubscribeFn) => Effect.sync(unsubscribeFn),
			).pipe(Effect.asVoid),
	} satisfies EditorMcpService;
});
