import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { Tx } from "~/translation/ui/Tx";
import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { FolderOutput } from "lucide-react";
import { useCallback } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectTransfer } from "~/project-authoring/service/EditorProjectTransfer";
import { LinkButton } from "~/ui/ui/LinkButton";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";

const exportProjectSourceAtom = Atom.family((projectId: string) =>
	RendererCommandRuntime.fn(() =>
		Effect.flatMap(
			Effect.serviceOption(EditorProjectTransfer),
			(transfer) =>
				Option.getOrUndefined(transfer)?.exportJsonDirectoryFx?.(projectId) ??
				Effect.fail(
					new ProjectRepositoryError({
						operation: "export-json-directory",
						message: "Exporting project source is unavailable in this Editor.",
					}),
				),
		),
	).pipe(Atom.setIdleTTL(0)),
);

/** Owns portable project export independently from Editor Build artifact publication. */
export const ProjectSourceExport = ({ projectId }: { readonly projectId: string }) => {
	const transfer = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(EditorProjectTransfer)),
	);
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

	if (transfer?.exportJsonDirectoryFx === undefined) return null;
	return (
		<div className="grid max-w-sm justify-items-end gap-1">
			<LinkButton
				data-action="export project"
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
