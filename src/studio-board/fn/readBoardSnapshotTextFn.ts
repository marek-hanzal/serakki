import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readBoardGeometryFn } from "~/game-runtime/fn/readBoardGeometryFn";
import { formatBoardSnapshotTextFn } from "~/studio-board/fn/formatBoardSnapshotTextFn";

/** Collects one TS Runtime's pinned Board facts for the shared text formatter. */
export const readBoardSnapshotTextFn = ({
	config,
	runtime,
	space,
}: {
	readonly config: GameConfig;
	readonly runtime: RuntimeSchema.Type;
	readonly space: number;
}) => {
	const row = runtime.spaces.find((candidate) => candidate.id === space);
	if (row === undefined)
		return formatBoardSnapshotTextFn({
			kind: "not-found",
			space,
		});
	const geometry = readBoardGeometryFn({
		config,
		runtime,
		space,
	});
	if (geometry === undefined)
		return formatBoardSnapshotTextFn({
			kind: "invalid-definition",
			space,
		});
	return formatBoardSnapshotTextFn({
		kind: "ready",
		space,
		spaceUid: row.activeDef,
		current: space === runtime.currentSpace,
		...geometry,
		items: runtime.items
			.filter((item) => item.location.space === space)
			.map((item) => ({
				itemId: item.id,
				itemUid: item.item.uid,
				title: item.item.title,
				position: item.location.position,
			})),
	});
};
