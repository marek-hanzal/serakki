import { RegistryContext } from "@effect/atom-react";
import { RouterProvider, type RouterHistory } from "@tanstack/react-router";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import type { EditorHostNavigation } from "~/authoring-shell/ui/EditorHostNavigation";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createEditorRouterFx } from "~/editor-entry/ui/createEditorRouterFx";
import type { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { TranslationContext } from "~/translation/ui/TranslationContext";

export namespace mountEditorFx {
	export interface Props {
		readonly element: HTMLElement;
		readonly history: RouterHistory;
		readonly navigation: EditorHostNavigation;
		readonly translator: createTranslatorFn.Translator;
	}
}

/** Borrows the document's installed host; caller Scope owns only this Editor view and its routed Board. */
export const mountEditorFx = Effect.fn("mountEditorFx")(function* ({
	element,
	history,
	navigation,
	translator,
}: mountEditorFx.Props) {
	const selectedContext = yield* RendererRuntime.contextEffect;
	const registry = yield* Effect.gen(function* () {
		const selectedRegistry = yield* AtomRegistry.AtomRegistry;
		if (selectedRegistry !== RendererAtomRegistry)
			return yield* Effect.die(
				new Error("Editor entry must use the document's renderer Atom registry."),
			);
		yield* ProjectRepository;
		yield* ProjectWriteAdmission;
		yield* EditorUnsavedChanges;
		yield* ProjectResourceUrls;
		return selectedRegistry;
	}).pipe(Effect.provide(selectedContext));
	const router = yield* createEditorRouterFx({
		context: {
			rendererRuntime: RendererRuntime,
		},
		history,
		navigation,
	});
	const root = yield* Effect.acquireRelease(
		Effect.sync(() => createRoot(element)),
		(root) => Effect.sync(() => root.unmount()),
	);
	yield* Effect.sync(() =>
		root.render(
			<StrictMode>
				<TranslationContext.Provider value={translator}>
					<RegistryContext.Provider value={registry}>
						<RouterProvider router={router} />
					</RegistryContext.Provider>
				</TranslationContext.Provider>
			</StrictMode>,
		),
	);
	return router;
});
