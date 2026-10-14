import { createHttpEditorMcpRequestTransportFx } from "~/authoring-mcp/fx/createHttpEditorMcpRequestTransportFx";
import { RegistryContext } from "@effect/atom-react";
import { RouterProvider } from "@tanstack/react-router";
import { Cause, Effect, Exit, Scope } from "effect";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { createClientEditorMcpRequestBridgeFx } from "~/authoring-mcp/fx/createClientEditorMcpRequestBridgeFx";
import { refreshEditorProjectFx } from "~/authoring-session/fx/refreshEditorProjectFx";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";

import { SerakkiWindowTitle } from "~/application-build/constant/SerakkiWindowTitle";
import { bootstrapGameDirectoryCatalogFx } from "~/game-catalog/fx/bootstrapGameDirectoryCatalogFx";
import { bootstrapRendererLifecycleFx } from "~/application-runtime/fx/bootstrapRendererLifecycleFx";
import { bootstrapRendererControlledCloseFx } from "~/application-runtime/fx/bootstrapRendererControlledCloseFx";
import { installRendererNativeDragGuardFx } from "~/application-runtime/fx/installRendererNativeDragGuardFx";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { AccentDataset } from "~/application-settings/ui/AccentDataset";
import { GraphicsUnavailablePage } from "~/application-shell/ui/GraphicsUnavailablePage";
import { renderRendererFx } from "~/application-shell/ui/renderRendererFx";
import { createSerakkiRouterFx } from "~/createSerakkiRouterFx";
import { bootstrapLauncherFx } from "~/launcher/fx/bootstrapLauncherFx";
import { LauncherStartupHydrator } from "~/launcher/ui/LauncherStartupHydrator";
import { refreshEditorServiceStatusFx } from "~/project-authoring/fx/refreshEditorServiceStatusFx";
import { bootstrapTranslationFx } from "~/translation/fx/bootstrapTranslationFx";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { bootstrapWindowModeSyncFx } from "~/window-mode/fx/bootstrapWindowModeSyncFx";
import { readGraphicsAvailabilityFx } from "~/tile-rendering/fx/readGraphicsAvailabilityFx";

const readRendererRootFx = Effect.sync(() => {
	const rootElement = document.getElementById("root");
	if (rootElement === null) throw new Error("Serakki root element is missing.");
	return rootElement;
});

const forceCloseUnrenderableRendererFx = Effect.sync(() =>
	window.serakki?.lifecycle.forceCloseFn(),
).pipe(
	Effect.catchCause((cause) =>
		Effect.sync(() => {
			console.error(
				"Serakki could not close after its fatal renderer surface failed.",
				Cause.squash(cause),
			);
		}),
	),
);

/** Owns the ordered renderer-process bootstrap from platform adapters to React. */
export const bootstrapRendererFx = Effect.fn("bootstrapRendererFx")(() =>
	Effect.gen(function* () {
		const native = window.serakki;
		const onCloseFn = native === undefined ? undefined : () => native.lifecycle.forceCloseFn();
		const rootElement = yield* readRendererRootFx;
		const root = yield* Effect.sync(() => createRoot(rootElement));
		// All bootstrap producers retire together before the host, including failed partial admission.
		const bootstrapScope = yield* Scope.fork(yield* Scope.Scope);

		yield* renderRendererFx({
			onCloseFn,
			root,
			viewFx: Effect.gen(function* () {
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
					return <GraphicsUnavailablePage onCloseFn={onCloseFn} />;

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

				const router = yield* createSerakkiRouterFx({
					rendererRuntime: RendererRuntime,
				});
				const boardOwner = yield* Effect.sync(() =>
					RendererRuntime.runSync(EditorBoardGameResource),
				);
				// Register after router creation in the host Scope: backend producers stop before Board disposal.
				yield* Effect.acquireRelease(
					createClientEditorMcpRequestBridgeFx({
						api: yield* createHttpEditorMcpRequestTransportFx(),
						owner: boardOwner,
						router,
						unsavedChanges: RendererRuntime.runSync(EditorUnsavedChanges),
						writeAdmission: RendererRuntime.runSync(ProjectWriteAdmission),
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
				if (native !== undefined)
					yield* bootstrapRendererControlledCloseFx({
						lifecycle: native.lifecycle,
						rendererRuntime: RendererRuntime,
						router,
					});

				return (
					<StrictMode>
						<TranslationContext.Provider value={translation.translator}>
							<RegistryContext.Provider value={RendererAtomRegistry}>
								<AccentDataset />
								<LauncherStartupHydrator />
								<RouterProvider router={router} />
							</RegistryContext.Provider>
						</TranslationContext.Provider>
					</StrictMode>
				);
			}).pipe(
				Effect.provideService(Scope.Scope, bootstrapScope),
				Effect.onError((cause) => Scope.close(bootstrapScope, Exit.failCause(cause))),
			),
		}).pipe(Effect.onError((cause) => Scope.close(bootstrapScope, Exit.failCause(cause))));
	}).pipe(
		Effect.onExit((exit) =>
			Exit.isFailure(exit) ? forceCloseUnrenderableRendererFx : Effect.void,
		),
	),
);
