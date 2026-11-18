import type { GameConfig } from "~/game-config/type/GameConfig";
import { readAtmosphereBackgroundsFn } from "~/atmosphere/fn/readAtmosphereBackgroundsFn";

export namespace readMaterialUsagesFn {
	export interface Usage {
		readonly kind: "item" | "atmosphere";
		readonly materialUid: number;
		readonly ownerUid: number;
		readonly title: string;
		readonly path: (string | number)[];
	}
}

/** Authored assignments, including hidden phases, retain Material identity independently of Item use. */
export const readMaterialUsagesFn = (
	config: Pick<GameConfig, "itemById" | "atmospheres">,
): readonly readMaterialUsagesFn.Usage[] => [
	...Array.from(config.itemById.values()).flatMap((item) => [
		{
			kind: "item" as const,
			materialUid: item.artwork.materialUid,
			ownerUid: item.uid,
			title: item.title,
			path: [
				"items",
				String(item.uid),
				"artwork",
				"materialUid",
			],
		},
		...(item.artwork.alternatives ?? []).map((alternative, index) => ({
			kind: "item" as const,
			materialUid: alternative.materialUid,
			ownerUid: item.uid,
			title: `${item.title} · appearance ${index + 1}`,
			path: [
				"items",
				String(item.uid),
				"artwork",
				"alternatives",
				index,
				"materialUid",
			],
		})),
	]),
	...config.atmospheres.flatMap((atmosphere, index) =>
		readAtmosphereBackgroundsFn(atmosphere.lighting).flatMap(({ background, path }) =>
			background?.materialUid === undefined
				? []
				: [
						{
							kind: "atmosphere" as const,
							materialUid: background.materialUid,
							ownerUid: atmosphere.uid,
							title: `${atmosphere.title} · ${path[0]} background`,
							path: [
								"atmospheres",
								index,
								"lighting",
								...path,
								"materialUid",
							],
						},
					],
		),
	),
];
