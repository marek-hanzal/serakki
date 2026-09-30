import { Tx } from "~/translation/ui/Tx";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import * as Atom from "effect/reactivity/Atom";
import { FolderOutput } from "lucide-react";
import { useCallback } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { LinkButton } from "~/ui/ui/LinkButton";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

const editorProjectHost = RendererRuntime.runSync(EditorProjectHost);
const exportProjectSourceAtom = Atom.family((projectId: string) =>
	Atom.fn(() => editorProjectHost.exportJsonDirectoryFx(projectId)).pipe(Atom.setIdleTTL(0)),
);

/** Owns portable project export independently from Editor Build artifact publication. */
export const ProjectSourceExport = ({ projectId }: { readonly projectId: string }) => {
	const exportAtom = exportProjectSourceAtom(projectId);
	const exportResult = useAtomValue(exportAtom);
	const runExportFn = useAtomSet(exportAtom);
	const error = RendererRuntime.runSync(readSettledAsyncResultErrorFx(exportResult));
	const exportSourceFn = useCallback(
		() => runExportFn(undefined),
		[
			runExportFn,
		],
	);

	return (
		<div className="grid max-w-sm justify-items-end gap-1">
			<LinkButton
				className="inline-flex items-center gap-1.5 text-sm"
				data-ui="EditorProjectExport"
				disabled={exportResult.waiting}
				cursorIntent={exportResult.waiting ? "progress" : undefined}
				onClick={exportSourceFn}
			>
				<FolderOutput className="size-4" />
				<Tx label="Export" />
			</LinkButton>
			{error === undefined ? null : (
				<p
					className="max-w-full text-right text-xs text-danger"
					data-ui="EditorProjectExportError"
				>
					{error.message}
				</p>
			)}
		</div>
	);
};
