import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { EngineWorkerViewSchema } from "~/engine-worker/schema/EngineWorkerViewSchema";
import { readEngineConditionHintFn } from "~/engine-worker/fn/readEngineConditionHintFn";

/** The native view already contains every gameplay decision; JS adds authored text only. */
export const bindEngineWorkerViewFn = (
	config: GameConfig,
	view: EngineWorkerViewSchema.Type,
): GameViewSchema.Type => {
	if (view.detail === null)
		return {
			...view,
			detail: null,
		};
	const detail = view.detail;
	const itemUid = detail.target.kind === "unavailable" ? undefined : detail.target.itemUid;
	const bindLineFn = ({
		blockingHint,
		...line
	}: NonNullable<typeof detail.actionLine>): GameViewSchema.DetailLine => {
		if (blockingHint === undefined) return line;
		if (itemUid === undefined)
			throw new Error("An unavailable Detail cannot carry a Condition hint.");
		const hint = readEngineConditionHintFn(config, itemUid, blockingHint);
		return hint === undefined
			? line
			: {
					...line,
					blockingHint: {
						conditionUid: blockingHint.conditionUid,
						hint,
					},
				};
	};
	return {
		...view,
		detail: {
			...detail,
			actionLine: detail.actionLine === null ? null : bindLineFn(detail.actionLine),
			lines: detail.lines.map(bindLineFn),
		},
	};
};
