import { SerakkiWindowTitle } from "~/application-build/constant/SerakkiWindowTitle";
import { RendererGraphicsUnavailableError } from "~/application-shell/error/RendererGraphicsUnavailableError";
import { createHttpEditorMcpRequestTransportFx } from "~/authoring-mcp/fx/createHttpEditorMcpRequestTransportFx";
import { Deferred, Effect, Exit, Option, Scope } from "effect";

import { createClientEditorMcpRequestBridgeFx } from "~/authoring-mcp/fx/createClientEditorMcpRequestBridgeFx";
import { refreshEditorProjectFx } from "~/authoring-session/fx/refreshEditorProjectFx";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";

import { bootstrapGameDirectoryCatalogFx } from "~/game-catalog/fx/bootstrapGameDirectoryCatalogFx";
import { bootstrapRendererLifecycleFx } from "~/application-runtime/fx/bootstrapRendererLifecycleFx";
import { bootstrapRendererControlledCloseFx } from "~/application-runtime/fx/bootstrapRendererControlledCloseFx";
import { installRendererNativeDragGuardFx } from "~/application-runtime/fx/installRendererNativeDragGuardFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import type { SerakkiRouter } from "~/application-shell/type/SerakkiRouter";
import { bootstrapLauncherFx } from "~/launcher/fx/bootstrapLauncherFx";
import { refreshEditorServiceStatusFx } from "~/project-authoring/fx/refreshEditorServiceStatusFx";
import { bootstrapTranslationFx } from "~/translation/fx/bootstrapTranslationFx";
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
			const translation = yield* bootstrapTranslationFx({
				readPreferredLanguagesFn:
					native?.localization.readPreferredLanguagesFn ??
					(() =>
						Promise.resolve([
							...navigator.languages,
						])),
			});
			document.title = SerakkiWindowTitle;
			document.documentElement.lang = translation.locale;
			if (!(yield* readGraphicsAvailabilityFx()))
				return yield* Effect.fail(new RendererGraphicsUnavailableError());

			yield* bootstrapGameDirectoryCatalogFx();
			yield* refreshEditorServiceStatusFx.pipe(Effect.forkScoped);
			if (native !== undefined)
				yield* Effect.acquireRelease(
					installRendererNativeDragGuardFx({
						root: rootElement,
					}),
					(removeFn) => Effect.sync(removeFn),
				);
			yield* bootstrapRendererLifecycleFx();
			if (native !== undefined) yield* bootstrapWindowModeSyncFx();
			yield* bootstrapLauncherFx();

			if (connection.localEvents !== undefined) {
				const boardOwner = yield* EditorBoardGameResource;
				// Register after router creation in the host Scope: backend producers stop before Board disposal.
				yield* Effect.acquireRelease(
					createClientEditorMcpRequestBridgeFx({
						api: yield* createHttpEditorMcpRequestTransportFx(connection.localEvents),
						owner: boardOwner,
						router,
						unsavedChanges: yield* EditorUnsavedChanges,
						writeAdmission: yield* ProjectWriteAdmission,
						refreshProjectFn: (projectId, options) =>
							RendererRuntime.runPromise(
								refreshEditorProjectFx({
									projectId,
									allowProjectIdChange: false,
									isNavigationPendingFn: () => router.state.status === "pending",
								}).pipe(
									Effect.map((fresh) => ({
										status: "refreshed" as const,
										projectId: fresh.projectId,
										revision: fresh.revision,
										itemCount: fresh.config.itemById.size,
										resourceCount: fresh.resources.length,
									})),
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

			return translation;
		}).pipe(
			Effect.provideService(Scope.Scope, bootstrapScope),
			Effect.onError((cause) => Scope.close(bootstrapScope, Exit.failCause(cause))),
			Effect.raceFirst(Deferred.await(replaced).pipe(Effect.as(null))),
		);
	}),
);
