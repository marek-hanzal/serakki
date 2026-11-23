import type { z } from "zod";
import { useStore } from "@tanstack/react-form";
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
	const { form, validationIssues, canEditFn, project } = useProjectFormSession();
	const start = useStore(form.store, (state) => state.values.start);
	const [selectedSpace, selectSpaceFn] = useState(initialSpace ?? start.currentSpaceUid);
	const setInitializedFn = (enabled: boolean) => {
		if (canEditFn())
			form.setFieldValue(
				"start.initialSpaceUids",
				assignProjectInitialSpaceFn(start.initialSpaceUids, selectedSpace, enabled),
			);
	};
	const setCurrentSpaceFn = (spaceUid: number) => {
		if (!canEditFn()) return;
		form.setFieldValue("start.currentSpaceUid", spaceUid);
		form.setFieldValue(
			"start.initialSpaceUids",
			assignProjectInitialSpaceFn(start.initialSpaceUids, spaceUid, true),
		);
	};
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
