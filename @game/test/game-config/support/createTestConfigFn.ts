import type { z } from "zod";
import type { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import type { CounterSchema } from "~/counter/schema/CounterSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StartSchema } from "~/game-start/schema/StartSchema";
import type { GroupSchema } from "~/group/schema/GroupSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

/** The native engine requires project UIDs unique across kinds; these sit outside every scenario's range. */
export const TestConfigUids = {
	atmosphere: 7_000_001,
	hero: 7_000_002,
} as const;

export namespace createTestConfigFn {
	/** Gameplay fields only; presentation fields default to one open detail Item drawn with Material `uid`. */
	export type Item = Partial<z.input<typeof ItemSchema>> & {
		readonly uid: number;
	};
	export type Space = Omit<z.input<typeof SpaceSchema>, "title" | "atmosphereUid" | "board"> &
		Partial<Pick<z.input<typeof SpaceSchema>, "title" | "atmosphereUid" | "board">>;
	export interface Props {
		readonly items: readonly Item[];
		readonly spaces: readonly Space[];
		readonly start: z.input<typeof StartSchema>;
		readonly counters?: readonly z.input<typeof CounterSchema>[];
		readonly groups?: readonly z.input<typeof GroupSchema>[];
		/** Defaults to one Atmosphere without lighting phases, used by every Space. */
		readonly atmospheres?: readonly z.input<typeof AtmosphereSchema>[];
	}
}

/**
 * One synthetic GameConfig skeleton for engine scenarios. Materials are derived from the
 * Items' Artwork, so a test authors only the gameplay it exercises.
 */
export const createTestConfigFn = ({
	items,
	spaces,
	start,
	counters = [],
	groups = [],
	atmospheres = [
		{
			uid: TestConfigUids.atmosphere,
			title: "Default",
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
		},
	],
}: createTestConfigFn.Props) => {
	const authored = items.map(({ uid, ...item }) => ({
		uid,
		title: `item-${uid}`,
		description: `item-${uid}`,
		ui: "detail" as const,
		trigger: "open" as const,
		artwork: {
			scale: 0.8,
			materialUid: uid,
		},
		...item,
	}));
	const materialUids = new Set(
		authored.flatMap(({ artwork }) => [
			artwork.materialUid,
			...(artwork.alternatives ?? []).map(({ materialUid }) => materialUid),
		]),
	);
	return GameConfigSchema.parse({
		groups,
		counters,
		materials: Array.from(materialUids, (uid) => createTestMaterial(uid, uid)),
		atmospheres,
		cursors: {},
		resources: {
			hero: TestConfigUids.hero,
		},
		meta: {
			id: "game:test",
			title: "Test",
			defaultSpaceSize: {
				width: 1,
				height: 1,
			},
		},
		start,
		items: Object.fromEntries(
			authored.map((item) => [
				item.uid,
				item,
			]),
		),
		spaces: spaces.map((space) => ({
			title: `space-${space.uid}`,
			atmosphereUid: atmospheres[0]?.uid ?? TestConfigUids.atmosphere,
			board: [],
			...space,
		})),
	});
};
