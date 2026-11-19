import { studioMcpCommandFn } from "~studio/authoring-mcp/serverfn/studioMcpCommandFn";
import { studioMcpOverviewFn } from "~studio/authoring-mcp/serverfn/studioMcpOverviewFn";
import { studioMcpContextClearFn } from "~studio/authoring-mcp/serverfn/studioMcpContextClearFn";
import { studioMcpContextSetFn } from "~studio/authoring-mcp/serverfn/studioMcpContextSetFn";
import { Effect, Semaphore, FiberSet } from "effect";
import type { StudioMcp } from "~studio/authoring-mcp/service/StudioMcp";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import { StudioMcpOverviewSchema } from "~studio/authoring-mcp/schema/StudioMcpOverviewSchema";
import { StudioMcpCommandResultSchema } from "~studio/authoring-mcp/schema/StudioMcpCommandResultSchema";
export const createHttpStudioMcpFx = Effect.fn("createHttpStudioMcpFx")(function* (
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
								await studioMcpContextSetFn({
									fetch: events.fetchFn,
									data: {
										projectId: intent.projectId,
									},
								});
							else if (clearedProjectId !== undefined)
								await studioMcpContextClearFn({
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
						console.warn("Serakki could not restore the Studio context.", cause),
					);
			}),
		),
		(unsubscribeFn) => Effect.sync(unsubscribeFn),
	);
	return {
		readOverviewFx: events.readyFx.pipe(
			Effect.andThen(
				Effect.tryPromise(async () =>
					StudioMcpOverviewSchema.parse(
						await studioMcpOverviewFn({
							fetch: events.fetchFn,
						}),
					),
				),
			),
		),
		executeCommandFx: (command) =>
			events.readyFx.pipe(
				Effect.andThen(
					Effect.tryPromise(async () =>
						StudioMcpCommandResultSchema.parse(
							await studioMcpCommandFn({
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
	} satisfies StudioMcp.Service;
});
