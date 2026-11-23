import type { z } from "zod";
import { useState } from "react";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { assignProjectInitialSpaceFn } from "~studio/project-authoring/fn/assignProjectInitialSpaceFn";
import { useProjectFormSession } from "~studio/project-authoring/ui/useProjectFormSession";

export namespace useProjectBoardController {
	export interface Props {
		readonly initialSpace?: number;
	}
	export interface Output {
		readonly selectedSpace: number;
		readonly spaces: readonly z.infer<typeof SpaceSchema>[];
		readonly initialized: boolean;
		readonly currentSpaceUid: number;
		readonly error: string | undefined;
		readonly selectSpaceFn: (spaceUid: number) => void;
		readonly setInitializedFn: (enabled: boolean) => void;
		readonly setCurrentSpaceFn: (spaceUid: number) => void;
	}
}

/** Project startup chooses the starting Space and the startup set; Space authoring owns each definition. */
export const useProjectBoardController = ({
	initialSpace,
}: useProjectBoardController.Props): useProjectBoardController.Output => {
	const {
		value: { start },
		updateFn,
		validationIssues,
		project,
	} = useProjectFormSession();
	const [selectedSpace, selectSpaceFn] = useState(initialSpace ?? start.currentSpaceUid);
	const setInitializedFn = (enabled: boolean) =>
		updateFn((current) => ({
			...current,
			start: {
				...current.start,
				initialSpaceUids: assignProjectInitialSpaceFn(
					current.start.initialSpaceUids,
					selectedSpace,
					enabled,
				),
			},
		}));
	const setCurrentSpaceFn = (spaceUid: number) =>
		updateFn((current) => ({
			...current,
			start: {
				...current.start,
				currentSpaceUid: spaceUid,
				initialSpaceUids: assignProjectInitialSpaceFn(
					current.start.initialSpaceUids,
					spaceUid,
					true,
				),
			},
		}));
	return {
		selectedSpace,
		spaces: project.config.spaces,
		initialized: start.initialSpaceUids.includes(selectedSpace),
		currentSpaceUid: start.currentSpaceUid,
		error: validationIssues.find(({ path }) => path[0] === "start")?.message,
		selectSpaceFn,
		setInitializedFn,
		setCurrentSpaceFn,
	};
};
