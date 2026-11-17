import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { EngineWorkerViewSchema } from "~/engine-worker/schema/EngineWorkerViewSchema";

/** Resolves only the native deciding primitive's immutable text; it never evaluates gameplay. */
export const readEngineConditionHintFn = (
	config: GameConfig,
	itemUid: number,
	witness: EngineWorkerViewSchema.Witness,
): string | undefined => {
	if (!witness.hasHint) return undefined;
	const condition = config.itemById
		.get(itemUid)
		?.conditions.find(({ uid }) => uid === witness.conditionUid);
	if (condition === undefined) throw new Error("C++ hint references an unknown Condition.");
	if (witness.ruleSetUid === undefined) {
		if (
			condition.root.type !== "group" &&
			witness.ruleIndex === 0 &&
			condition.root.hint !== undefined
		)
			return condition.root.hint;
	} else {
		const pending: ConditionSchema.Node[] = [
			condition.root,
		];
		for (const node of pending) {
			if (node.type !== "group") continue;
			if (node.uid === witness.ruleSetUid) {
				const rule = node.children[witness.ruleIndex];
				if (rule !== undefined && rule.type !== "group" && rule.hint !== undefined)
					return rule.hint;
				break;
			}
			pending.push(...node.children);
		}
	}
	throw new Error("C++ hint witness does not name an authored primitive with a hint.");
};
