import type { z } from "zod";
import { useCallback } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";

export namespace useSpaceDestinationController {
	export interface Props {
		readonly value: z.infer<typeof SpaceDestinationSchema>;
		readonly onChangeFn: (space: z.infer<typeof SpaceDestinationSchema>) => void;
	}
	export interface Output {
		readonly kind: "space" | "previous" | "inventory";
		readonly spaces: readonly z.infer<typeof SpaceSchema>[];
		readonly changeKindFn: (kind: string) => void;
		readonly changeSpaceFn: (spaceUid: number) => void;
	}
}

/** A consuming operation selects shared or owner-specific meaning for the same definition. */
export const useSpaceDestinationController = ({
	value,
	onChangeFn,
}: useSpaceDestinationController.Props): useSpaceDestinationController.Output => {
	const project = useStudioProject();
	const spaces = project.config.spaces;
	const kind = value === "previous" ? "previous" : value.type;
	const changeKindFn = (nextKind: string) => {
		if (nextKind === "previous") {
			onChangeFn("previous");
			return;
		}
		if (nextKind !== "space" && nextKind !== "inventory") return;
		onChangeFn({
			type: nextKind,
			spaceUid: value === "previous" ? (spaces[0]?.uid ?? 0) : value.spaceUid,
		});
	};
	const changeSpaceFn = useCallback(
		(spaceUid: number) => {
			if (value !== "previous")
				onChangeFn({
					type: value.type,
					spaceUid,
				});
		},
		[
			onChangeFn,
			value,
		],
	);
	return {
		kind,
		spaces,
		changeKindFn,
		changeSpaceFn,
	};
};
