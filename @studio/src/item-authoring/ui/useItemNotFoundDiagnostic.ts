import { useMatches } from "@tanstack/react-router";
import { useEffect } from "react";

import { writeDiagnosticRecordFx } from "~/application-diagnostics/fx/writeDiagnosticRecordFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

export namespace useItemNotFoundDiagnostic {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
		readonly uid: number;
	}
}

/** Records the missing surface's observed publication, never a pending destination's pathname. */
export const useItemNotFoundDiagnostic = ({
	project,
	uid,
}: useItemNotFoundDiagnostic.Props): void => {
	const pathname = useMatches({
		select: (matches) => matches.at(-1)?.pathname,
	});
	useEffect(() => {
		if (pathname === undefined) return;
		RendererRuntime.runSync(
			writeDiagnosticRecordFx({
				level: "warning",
				category: [
					"studio",
					"item-save",
				],
				event: "item-detail-not-found",
				data: {
					projectId: project.projectId,
					itemUid: uid,
					visibleRevision: project.revision,
					itemCount: project.config.itemById.size,
					pathname,
				},
			}),
		);
	}, [
		pathname,
		project,
		uid,
	]);
};
