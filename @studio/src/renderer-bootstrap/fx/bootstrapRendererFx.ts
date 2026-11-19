import { bootstrapCursorSizeFx } from "~/application-settings/fx/bootstrapCursorSizeFx";
import { bootstrapGraphicsSettingsFx } from "~/application-settings/fx/bootstrapGraphicsSettingsFx";
import { RendererGraphicsUnavailableError } from "~studio/application-shell/error/RendererGraphicsUnavailableError";
import { createHttpStudioMcpRequestTransportFx } from "~studio/authoring-mcp/fx/createHttpStudioMcpRequestTransportFx";
import { Deferred, Effect, Exit, Scope } from "effect";

import { createClientStudioMcpRequestBridgeFx } from "~studio/authoring-mcp/fx/createClientStudioMcpRequestBridgeFx";
import { refreshStudioProjectFx } from "~studio/authoring-session/fx/refreshStudioProjectFx";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";

import { bootstrapRendererLifecycleFx } from "~/application-runtime/fx/bootstrapRendererLifecycleFx";
import { bootstrapRendererControlledCloseFx } from "~studio/application-runtime/fx/bootstrapRendererControlledCloseFx";
import { installRendererNativeDragGuardFx } from "~/application-runtime/fx/installRendererNativeDragGuardFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { BackendConnection } from "~studio/backend-connection/service/BackendConnection";
import type { SerakkiRouter } from "~studio/application-shell/type/SerakkiRouter";
import { bootstrapLauncherFx } from "~studio/launcher/fx/bootstrapLauncherFx";
import { bootstrapWindowModeSyncFx } from "~/window-mode/fx/bootstrapWindowModeSyncFx";
import { readGraphicsAvailabilityFx } from "~/tile-rendering/fx/readGraphicsAvailabilityFx";

/** Owns the ordered renderer-process bootstrap from platform adapters to React. */
export const bootstrapRendererFx = Effect.fn("bootstrapRendererFx")(
	(
		router: SerakkiRouter,
		lifecycle: Pick<
			Window["serakkiStudio"]["lifecycle"],
			"onBeforeCloseFn" | "onBeforeCloseReadyFn"
		>,
	) =>
		Effect.gen(function* () {
			const rootElement = document.body;
			// All bootstrap producers retire together before the host, including failed partial admission.
			const bootstrapScope = yield* Scope.fork(yield* Scope.Scope);
			const connection = yield* BackendConnection;

			const replaced = yield* Deferred.make<void>();
			let current = true;
			const onSessionReplacedFn = () => {
				if (!current) return;
				current = false;

				const navigation = router.navigate({
					to: "/session-replaced",
					ignoreBlocker: true,
					replace: true,
				});
				Effect.runSync(Deferred.succeed(replaced, undefined));
				// Commit unmounts the replaced product before its route producers, Board and host retire.
				void navigation
					.then(() => Effect.runPromise(router.options.context.documentRetirementFx))
					.catch((cause) =>
						console.error("Serakki could not retire its replaced session.", cause),
					);
			};
			yield* Effect.acquireRelease(
				Effect.sync(() => connection.subscribeSessionReplacedFn(onSessionReplacedFn)),
				(unsubscribeFn) => Effect.sync(unsubscribeFn),
			);

			return yield* Effect.gen(function* () {
				document.title = "Serakki Studio";
				if (!(yield* readGraphicsAvailabilityFx()))
					return yield* Effect.fail(new RendererGraphicsUnavailableError());

				yield* Effect.acquireRelease(
					installRendererNativeDragGuardFx({
						root: rootElement,
					}),
					(removeFn) => Effect.sync(removeFn),
				);
				yield* bootstrapRendererLifecycleFx();
				yield* bootstrapWindowModeSyncFx();
				yield* bootstrapCursorSizeFx();
				yield* bootstrapGraphicsSettingsFx();
				yield* bootstrapLauncherFx();

				const boardOwner = yield* StudioBoardGameResource;
				// Register after router creation in the host Scope: backend producers stop before Board disposal.
				yield* Effect.acquireRelease(
					createClientStudioMcpRequestBridgeFx({
						api: yield* createHttpStudioMcpRequestTransportFx(connection.localEvents),
						owner: boardOwner,
						router,
						unsavedChanges: yield* StudioUnsavedChanges,
						writeAdmission: yield* ProjectWriteAdmission,
						refreshProjectFn: (projectId, options) =>
							RendererRuntime.runPromise(
								refreshStudioProjectFx({
									projectId,
									allowProjectIdChange: false,
									isNavigationPendingFn: () => router.state.status === "pending",
								}).pipe(
									Effect.flatMap(({ project, token }) =>
										token === undefined
											? Effect.fail(
													new Error(
														"Local Refresh did not return its publication token.",
													),
												)
											: Effect.succeed({
													status: "refreshed" as const,
													projectId: project.projectId,
													revision: project.revision,
													itemCount: project.config.itemById.size,
													resourceCount: project.resources.length,
													token,
												}),
									),
								),
								options,
							),
						runEffectFn: (effect, options) =>
							RendererRuntime.runPromise(effect, options),
					}),
					(bridge) => bridge.shutdownFx,
				);
				yield* bootstrapRendererControlledCloseFx({
					lifecycle,
					rendererRuntime: RendererRuntime,
				});
			}).pipe(
				Effect.provideService(Scope.Scope, bootstrapScope),
				Effect.onError((cause) => Scope.close(bootstrapScope, Exit.failCause(cause))),
				Effect.raceFirst(Deferred.await(replaced).pipe(Effect.as(null))),
			);
		}),
);
