import * as Atom from "effect/reactivity/Atom";

import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { importEditorResourcesFx } from "~/resource-authoring/fx/importEditorResourcesFx";

/** Shares one admitted Image import command across the library and Project roles. */
export const importEditorImagesAtom = RendererCommandRuntime.fn(
	({ files, projectId }: { readonly files: ReadonlyArray<File>; readonly projectId: string }) =>
		importEditorResourcesFx({
			files,
			projectId,
			source: "files",
			type: "image",
		}),
).pipe(Atom.withLabel("EditorImageImport"), Atom.setIdleTTL(0));
