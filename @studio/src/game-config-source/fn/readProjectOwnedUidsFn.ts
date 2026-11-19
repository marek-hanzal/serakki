import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";
import { match, P } from "ts-pattern";

/** Enumerates definitions, excluding references such as initial Counter equipment. */
export const readProjectOwnedUidsFn = (
	config: GameConfigSchema.Type | GameConfig,
	resourceUids: readonly number[] = [],
	noteIds: readonly number[] = [],
): number[] => [
	...config.groups.map(({ uid }) => uid),
	...config.counters.map(({ uid }) => uid),
	...config.materials.map(({ uid }) => uid),
	...config.atmospheres.flatMap(({ uid, lighting }) => [
		uid,
		...lighting.phases.map((phase) => phase.uid),
	]),
	...config.spaces.map(({ uid }) => uid),
	...Object.keys(config.music?.playlists ?? {}).map(Number),
	...match(config)
		.with(
			{
				itemById: P.select(),
			},
			(catalog) => [
				...catalog.values(),
			],
		)
		.otherwise(({ items }) => Object.values(items))
		.flatMap((item) => [
			item.uid,
			...item.conditions.flatMap((condition) => [
				condition.uid,
				...readConditionNodesFn(condition.root).flatMap(({ node }) =>
					match(node)
						.with(
							{
								type: "group",
								uid: P.select(),
							},
							(uid) => [
								uid,
							],
						)
						.otherwise(() => []),
				),
			]),
			...(item.interactions ?? []).map(({ uid }) => uid),
			...(item.interval ?? []).map(({ uid }) => uid),
			...(item.production?.lines ?? []).map(({ uid }) => uid),
		]),
	...resourceUids,
	...noteIds,
];
