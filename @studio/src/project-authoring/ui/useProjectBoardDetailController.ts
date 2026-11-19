import type { z } from "zod";
import { useCallback, useState } from "react";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { StudioSearchOption } from "~studio/studio-control/type/StudioSearchOption";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
export namespace useProjectBoardDetailController {
	export interface Props {
		readonly project: ProjectPayloadSchema.Type;
		readonly initialSpace?: number;
	}
	export interface Output {
		readonly selectedSpace: number;
		readonly options: readonly StudioSearchOption<number>[];
		readonly space: z.infer<typeof SpaceSchema> | undefined;
		readonly selectSpaceFn: (spaceUid: number) => void;
	}
}
/** Named definitions supply the preview directly; startup membership determines eager instances. */
export const useProjectBoardDetailController = ({
	project,
	initialSpace,
}: useProjectBoardDetailController.Props): useProjectBoardDetailController.Output => {
	const [requestedSpace, setRequestedSpaceFn] = useState(
		initialSpace ?? project.config.start.currentSpaceUid,
	);
	const spaces = project.config.spaces;
	const selectedSpace = spaces.some(({ uid }) => uid === requestedSpace)
		? requestedSpace
		: project.config.start.currentSpaceUid;
	const selectSpaceFn = useCallback((uid: number) => setRequestedSpaceFn(uid), []);
	return {
		selectedSpace,
		space: spaces.find(({ uid }) => uid === selectedSpace),
		options: spaces.map(({ uid, title }) => ({
			id: uid,
			label: title,
			terms: [
				uid,
				title,
			],
		})),
		selectSpaceFn,
	};
};
