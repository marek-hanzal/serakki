import { match } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { MoveStateIssueSchema } from "~/item-move/schema/MoveStateIssueSchema";

/** Validate authored references without retaining or checking a concrete runtime target. */
export const checkMoveStatesFn = ({
	runtime,
	config,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly config: GameConfig;
}): MoveStateIssueSchema.Type[] =>
	runtime.items.flatMap((item): MoveStateIssueSchema.Type[] => {
		const destination = item.selectedMoveDestination;
		if (destination === undefined || destination === "wander") return [];
		const reason = match(destination)
			.with(
				{
					type: "item",
				},
				({ itemUid }) =>
					config.itemById.has(itemUid) ? undefined : ("missing-item" as const),
			)
			.with(
				{
					type: "group",
				},
				({ group }) =>
					[
						...config.itemById.values(),
					].some((definition) => definition.groups?.includes(group))
						? undefined
						: ("missing-group" as const),
			)
			.with(
				{
					type: "any",
				},
				() => undefined,
			)
			.exhaustive();
		return reason === undefined
			? []
			: [
					{
						type: "item:move",
						itemId: item.id,
						destination,
						reason,
					},
				];
	});
