import type { z } from "zod";
import { useStore } from "@tanstack/react-form";
import { useCallback, useState, type Dispatch, type SetStateAction } from "react";
import type { BoardGridCell } from "~studio/board-authoring/type/BoardGridCell";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { assignProjectInitialSpaceFn } from "~studio/project-authoring/fn/assignProjectInitialSpaceFn";
import type { BoardGridPosition } from "~studio/board-authoring/type/BoardGridPosition";
import { paintSpaceMaskFn } from "~studio/space-authoring/fn/paintSpaceMaskFn";
import { useProjectFormSession } from "~studio/project-authoring/ui/useProjectFormSession";

export namespace useProjectBoardController {
	export interface Props {
		readonly initialSpace?: number;
	}
	export interface Output {
		readonly selectedSpace: number;
		readonly space: z.infer<typeof SpaceSchema> | undefined;
		readonly spaces: readonly z.infer<typeof SpaceSchema>[];
		readonly initialized: boolean;
		readonly currentSpaceUid: number;
		readonly error: string | undefined;
		readonly selectSpaceFn: (spaceUid: number) => void;
		readonly setInitializedFn: (enabled: boolean) => void;
		readonly setCurrentSpaceFn: (spaceUid: number) => void;
		readonly changeCellsFn: Dispatch<SetStateAction<readonly BoardGridCell[]>>;
		readonly paintMaskFn: (positions: readonly BoardGridPosition[], enabled: boolean) => void;
		readonly sourceRevision: number;
	}
}

/** Project startup selects named definitions; room authoring never carries an ownership mode. */
export const useProjectBoardController = ({
	initialSpace,
}: useProjectBoardController.Props): useProjectBoardController.Output => {
	const { form, boardReveal, validationIssues, canEditFn, project } = useProjectFormSession();
	const start = useStore(form.store, (state) => state.values.start);
	const spaces = useStore(form.store, (state) => state.values.spaces);
	const [selection, setSelectionFn] = useState({
		form,
		reveal: boardReveal,
		spaceUid: initialSpace ?? boardReveal?.space ?? start.currentSpaceUid,
	});
	const selectedSpace =
		selection.form === form && selection.reveal === boardReveal
			? selection.spaceUid
			: (boardReveal?.space ?? initialSpace ?? start.currentSpaceUid);
	const space = spaces.find(({ uid }) => uid === selectedSpace);
	const selectSpaceFn = useCallback(
		(spaceUid: number) => {
			if (canEditFn())
				setSelectionFn({
					form,
					reveal: boardReveal,
					spaceUid,
				});
		},
		[
			canEditFn,
			form,
			boardReveal,
		],
	);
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
	const changeCellsFn = useCallback(
		(change: SetStateAction<readonly BoardGridCell[]>) => {
			if (canEditFn())
				form.setFieldValue("spaces", (entries) =>
					entries.map((entry) =>
						entry.uid === selectedSpace
							? {
									...entry,
									board: [
										...(typeof change === "function"
											? change(entry.board)
											: change),
									],
								}
							: entry,
					),
				);
		},
		[
			canEditFn,
			form,
			selectedSpace,
		],
	);
	const paintMaskFn = useCallback(
		(positions: readonly BoardGridPosition[], enabled: boolean) => {
			if (!canEditFn()) return;
			form.setFieldValue("spaces", (entries) =>
				entries.map((entry) =>
					entry.uid === selectedSpace
						? {
								...entry,
								mask: paintSpaceMaskFn({
									mask: entry.mask,
									positions,
									enabled,
								}),
							}
						: entry,
				),
			);
		},
		[
			canEditFn,
			form,
			selectedSpace,
		],
	);
	const issue = validationIssues.find(({ path }) => {
		if (path[0] === "start" && path[1] === "initialSpaceUids" && typeof path[2] === "number")
			return start.initialSpaceUids[path[2]] === selectedSpace;
		if (path[0] === "start" && path[1] === "currentSpaceUid")
			return start.currentSpaceUid === selectedSpace;
		return (
			path[0] === "spaces" &&
			typeof path[1] === "number" &&
			spaces[path[1]]?.uid === selectedSpace
		);
	});
	return {
		selectedSpace,
		space,
		spaces,
		initialized: start.initialSpaceUids.includes(selectedSpace),
		currentSpaceUid: start.currentSpaceUid,
		error: issue?.message,
		selectSpaceFn,
		setInitializedFn,
		setCurrentSpaceFn,
		changeCellsFn,
		paintMaskFn,
		sourceRevision: project.revision,
	};
};
