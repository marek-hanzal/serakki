import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { openEditorSerapackFx } from "~/project-authoring/fx/openEditorSerapackFx";

/** Keeps an admitted Editor open/import command alive through navigation. */
export const openEditorSerapackAtom = RendererCommandRuntime.fn(
	(packageId: string) => openEditorSerapackFx(packageId),
	{
		concurrent: true,
	},
);
