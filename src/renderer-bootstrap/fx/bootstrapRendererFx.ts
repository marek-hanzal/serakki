import { bootstrapSimpleModeFx } from "~/application-settings/fx/bootstrapSimpleModeFx";
import { bootstrapGameLanguageFx } from "~/game-language/fx/bootstrapGameLanguageFx";
import { bootstrapCursorSizeFx } from "~/application-settings/fx/bootstrapCursorSizeFx";
import { bootstrapGraphicsSettingsFx } from "~/application-settings/fx/bootstrapGraphicsSettingsFx";
import { SerakkiWindowTitle } from "~/application-build/constant/SerakkiWindowTitle";
import { RendererGraphicsUnavailableError } from "~/application-shell/error/RendererGraphicsUnavailableError";
import { createHttpStudioMcpRequestTransportFx } from "~/authoring-mcp/fx/createHttpStudioMcpRequestTransportFx";
import { Deferred, Effect, Exit, Option, Scope } from "effect";

import { createClientStudioMcpRequestBridgeFx } from "~/authoring-mcp/fx/createClientStudioMcpRequestBridgeFx";
import { refreshStudioProjectFx } from "~/authoring-session/fx/refreshStudioProjectFx";
import { StudioUnsavedChanges } from "~/authoring-session/service/StudioUnsavedChanges";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { StudioBoardGameResource } from "~/studio-board/service/StudioBoardGameResource";

import { bootstrapGameDirectoryCatalogFx } from "~/game-catalog/fx/bootstrapGameDirectoryCatalogFx";
import { bootstrapRendererLifecycleFx } from "~/application-runtime/fx/bootstrapRendererLifecycleFx";
import { bootstrapRendererControlledCloseFx } from "~/application-runtime/fx/bootstrapRendererControlledCloseFx";
import { installRendererNativeDragGuardFx } from "~/application-runtime/fx/installRendererNativeDragGuardFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import type { SerakkiRouter } from "~/application-shell/type/SerakkiRouter";
import { bootstrapLauncherFx } from "~/launcher/fx/bootstrapLauncherFx";
import { refreshStudioServiceStatusFx } from "~/project-authoring/fx/refreshStudioServiceStatusFx";
import { bootstrapWindowModeSyncFx } from "~/window-mode/fx/bootstrapWindowModeSyncFx";
import { readGraphicsAvailabilityFx } from "~/tile-rendering/fx/readGraphicsAvailabilityFx";

/** Owns the ordered renderer-process bootstrap from platform adapters to React. */
export const bootstrapRendererFx = Effect.fn("bootstrapRendererFx")((router: SerakkiRouter) =>
	Effect.gen(function* () {
		const native = window.serakki;
		const rootElement = document.body;
		// All bootstrap producers retire together before the host, including failed partial admission.
		const bootstrapScope = yield* Scope.fork(yield* Scope.Scope);
		const connection = yield* BackendConnection;
		const gameOwner = yield* Effect.serviceOption(GameEngineResourceFx);
		const replaced = yield* Deferred.make<void>();
		let current = true;
		const onSessionReplacedFn = () => {
			if (!current) return;
			current = false;
			const retirement = Effect.runPromiseExit(
				Option.isSome(gameOwner) ? gameOwner.value.retireFx : Effect.void,
			);

			const navigation = router.navigate({
				to: "/session-replaced",
				ignoreBlocker: true,
				replace: true,
			});
			Effect.runSync(Deferred.succeed(replaced, undefined));
			// Commit unmounts the replaced product before its route producers, Board and host retire.
			void Promise.all([
				retirement,
				navigation,
			])
				.then(([retirementExit]) =>
					Effect.runPromise(
						(Exit.isFailure(retirementExit)
							? Effect.failCause(retirementExit.cause)
							: Effect.void
						).pipe(Effect.ensuring(router.options.context.documentRetirementFx)),
					),
				)
				.catch((cause) =>
					console.error("Serakki could not retire its replaced session.", cause),
				);
		};
		yield* Effect.acquireRelease(
			Effect.sync(() => connection.subscribeSessionReplacedFn(onSessionReplacedFn)),
			(unsubscribeFn) => Effect.sync(unsubscribeFn),
		);

		return yield* Effect.gen(function* () {
			document.title = SerakkiWindowTitle;
			if (!(yield* readGraphicsAvailabilityFx()))
				return yield* Effect.fail(new RendererGraphicsUnavailableError());

			yield* bootstrapGameDirectoryCatalogFx();
			yield* refreshStudioServiceStatusFx.pipe(Effect.forkScoped);
			if (native !== undefined)
				yield* Effect.acquireRelease(
					installRendererNativeDragGuardFx({
						root: rootElement,
					}),
					(removeFn) => Effect.sync(removeFn),
				);
			yield* bootstrapRendererLifecycleFx();
			if (native !== undefined) yield* bootstrapWindowModeSyncFx();
			yield* bootstrapGameLanguageFx();
			yield* bootstrapCursorSizeFx();
			yield* bootstrapGraphicsSettingsFx();
			yield* bootstrapSimpleModeFx();
			yield* bootstrapLauncherFx();

			if (connection.localEvents !== undefined) {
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
			}
			if (native !== undefined)
				yield* bootstrapRendererControlledCloseFx({
					lifecycle: native.lifecycle,
					rendererRuntime: RendererRuntime,
					router,
				});
		}).pipe(
			Effect.provideService(Scope.Scope, bootstrapScope),
			Effect.onError((cause) => Scope.close(bootstrapScope, Exit.failCause(cause))),
			Effect.raceFirst(Deferred.await(replaced).pipe(Effect.as(null))),
		);
	}),
);
