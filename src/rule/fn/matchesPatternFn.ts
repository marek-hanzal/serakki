import { match } from "ts-pattern";
import type { PatternRuleSchema } from "~/rule/schema/PatternRuleSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";

/** One pinned population scan; an empty-cell guard remains live after all positive cells match. */
export const matchesPatternFn = ({
	cells,
	origin,
	items,
}: {
	readonly cells: PatternRuleSchema.Type["cells"];
	readonly origin: BoardLocationSchema.Type;
	readonly items: readonly RuntimeItemSchema.Type[];
}): boolean => {
	if (cells.length === 0) return false;
	const remaining = new Map(
		cells.map(({ dx, dy, expect }) => [
			(dy + 1) * 3 + dx + 1,
			expect,
		]),
	);
	for (const item of items) {
		const location = item.location;
		if (location.scope !== "board" || location.space !== origin.space) continue;
		const dx = location.position.x - origin.position.x;
		const dy = location.position.y - origin.position.y;
		if (Math.abs(dx) > 1 || Math.abs(dy) > 1) continue;
		const key = (dy + 1) * 3 + dx + 1;
		const expected = remaining.get(key);
		if (expected === undefined) continue;
		if (expected === "empty") return false;
		const matches = match(expected)
			.with("occupied", () => true)
			.otherwise((selector) =>
				matchesItemSelectorFn({
					item: item.item,
					selector,
				}),
			);
		if (matches) remaining.delete(key);
		// biome-ignore lint/plugin/review-if-heavy-block: The loop filters each candidate, consumes exact required positions, and can return as soon as the last requirement is matched.
		if (remaining.size === 0) return true;
	}
	return [
		...remaining.values(),
	].every((expected) => expected === "empty");
};
