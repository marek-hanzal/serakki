import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readLineSelectionPoolUidFn } from "~/production-line/fn/readLineSelectionPoolUidFn";
import type { LineReferenceSchema } from "~/production-line/schema/LineReferenceSchema";
import type { LineSelectionLockSchema } from "~/production-line/schema/LineSelectionLockSchema";
import type { LineSelectionStateIssueSchema } from "~/production-line/schema/LineSelectionStateIssueSchema";

/** Hydration and commit validate references without evaluating or expiring saved locks. */
export const checkLineSelectionStatesFn = ({
	runtime,
	config,
	items = runtime.items,
	spaces,
}: {
	readonly runtime: RuntimeSchema.Type;
	readonly config: GameConfig;
	readonly items?: readonly RuntimeItemSchema.Type[];
	readonly spaces?: ReadonlySet<IdSchema.Type>;
}): LineSelectionStateIssueSchema.Type[] => {
	const issues: LineSelectionStateIssueSchema.Type[] = [];
	const inspectFn = (
		owner: LineSelectionStateIssueSchema.Type["owner"],
		definition: Pick<
			ItemSchema.Type,
			"lines" | "conditions" | "interval" | "lifetime" | "reactions" | "interactions"
		>,
		locks: Readonly<Record<string, LineSelectionLockSchema.Type>> | undefined,
	) => {
		if (locks === undefined) return;
		const pools = new Map<string, readonly IdSchema.Type[]>();
		const standaloneUids = new Set(definition.lines.map(({ uid }) => uid));
		const resolveReferencesFn = (references: readonly LineReferenceSchema.Type[]) =>
			references.map(({ lineUid }) => lineUid).filter((uid) => standaloneUids.has(uid));
		for (const type of [
			"interval",
			"lifetime",
		] as const) {
			const timer = definition[type];
			if (timer !== undefined)
				pools.set(
					readLineSelectionPoolUidFn({
						type,
					}),
					timer.lines.map(({ line }) => line.uid),
				);
		}
		for (const reaction of definition.reactions ?? [])
			pools.set(
				readLineSelectionPoolUidFn({
					type: "reaction",
					uid: reaction.uid,
				}),
				resolveReferencesFn(reaction.lines),
			);
		for (const interaction of definition.interactions ?? []) {
			if (interaction.dragged !== undefined)
				pools.set(
					readLineSelectionPoolUidFn({
						type: "interaction",
						uid: interaction.uid,
						branch: "dragged",
					}),
					interaction.dragged.map(({ line }) => line.uid),
				);
			if (interaction.receiver !== undefined)
				pools.set(
					readLineSelectionPoolUidFn({
						type: "interaction",
						uid: interaction.uid,
						branch: "target",
					}),
					interaction.receiver.map(({ line }) => line.uid),
				);
		}
		for (const [poolUid, lock] of Object.entries(locks)) {
			const pool = pools.get(poolUid);
			let reason: LineSelectionStateIssueSchema.Type["reason"] | undefined;
			if (pool === undefined) reason = "missing-pool";
			else if (!pool.includes(lock.lineUid)) reason = "missing-line";
			else if (
				lock.unlockConditionUid !== undefined &&
				!definition.conditions.some(({ uid }) => uid === lock.unlockConditionUid)
			)
				reason = "missing-condition";
			if (reason !== undefined)
				issues.push({
					type: "line:selection-lock",
					owner,
					poolUid,
					...lock,
					reason,
				});
		}
	};
	for (const item of items)
		inspectFn(
			{
				type: "item",
				itemId: item.id,
			},
			item.item,
			item.lineSelectionLocks,
		);
	for (const [space, state] of Object.entries(runtime.spaceExecutionByInstance ?? {})) {
		if (spaces !== undefined && !spaces.has(space)) continue;
		if (state.lineSelectionLocks === undefined) continue;
		const definition = config.spaces.find(
			({ uid }) => uid === runtime.spaceUidByInstance[space],
		);
		if (definition !== undefined)
			inspectFn(
				{
					type: "space",
					space,
				},
				definition,
				state.lineSelectionLocks,
			);
	}
	return issues;
};
