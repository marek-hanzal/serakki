import type { z } from "zod";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import type { StartSchema } from "~/game-start/schema/StartSchema";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { prepareGameSourceProvenanceFn } from "~studio/game-config-diagnostic/fn/prepareGameSourceProvenanceFn";

export const ValidationTestUids = {
	initialSpace: 201,
	defaultAtmosphere: 301,
	hero: 401,
	sharedArtwork: 402,
	sharedMaterial: 501,
} as const;

interface ItemProps {
	readonly uid: IdSchema.Type;
	readonly title?: string;
	readonly materialUid?: IdSchema.Type;
	readonly conditions?: ItemSchema.Type["conditions"];
}

const createItemBase = ({
	uid,
	title = "Test Item",
	materialUid = ValidationTestUids.sharedMaterial,
	conditions = [],
}: ItemProps) => ({
	ui: "detail",
	trigger: "open",
	conditions,
	uid,
	title,
	description: title,
	artwork: {
		scale: 0.8,
		materialUid,
	},
});

export const createSimpleItem = (props: ItemProps) => ItemSchema.parse(createItemBase(props));

export const createLine = ({
	uid,
	input = [],
	outcome = {
		type: "sequence",
		outcome: [],
	},
	title = "Test line",
}: {
	readonly uid: IdSchema.Type;
	readonly input?: ReadonlyArray<z.infer<typeof InputSchema>>;
	readonly outcome?: z.infer<typeof OutcomePlanSchema>;
	readonly title?: string;
}) =>
	ProductionLineSchema.parse({
		runtimeMs: 0,
		uid,
		title,
		description: title,
		input,
		outcome,
	});

export const createExpiryLine = (outcome: z.infer<typeof OutcomePlanSchema>, uid: IdSchema.Type) =>
	createLine({
		uid,
		outcome,
	});

export const createProducerItem = ({
	lines,
	interval,
	...item
}: ItemProps & {
	readonly lines: ReadonlyArray<ProductionLineSchema.Type>;
	readonly interval?: ItemSchema.Type["interval"];
}) =>
	ItemSchema.parse({
		...createItemBase(item),
		ui: "production",
		interval,
		production: {
			lines,
		},
	});

export const createOutput = (
	drops: ReadonlyArray<{
		itemUid: IdSchema.Type;
		placement?: "drop" | "random";
	}>,
) =>
	OutcomePlanSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				roll: [
					{
						chance: 100,
						outcome: drops.map(({ itemUid, placement = "drop" }) => ({
							subject: "item" as const,
							type: "item",
							itemUid,
							quantity: {
								min: 1,
								max: 1,
							},
							placement,
						})),
					},
				],
			},
		],
	});

export const createRootSource = ({
	groups = [],
	counters = [],
	path = "/game/project.json",
	items = {},
	materials = [
		createTestMaterial(ValidationTestUids.sharedMaterial, ValidationTestUids.sharedArtwork),
	],
	spaces = [
		{
			atmosphereUid: ValidationTestUids.defaultAtmosphere,
			mask: [],
			uid: ValidationTestUids.initialSpace,
			title: "Initial",
			width: 3,
			height: 3,
			board: [],
		},
	],
	start = {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: ValidationTestUids.initialSpace,
		initialSpaceUids: [
			ValidationTestUids.initialSpace,
		],
	},
}: {
	path?: string;
	groups?: GameConfigSchema.Type["groups"];
	counters?: GameConfigSchema.Type["counters"];
	items?: Record<number, unknown>;
	materials?: MaterialSchema.Type[];
	start?: StartSchema.Type;
	spaces?: z.infer<typeof SpaceSchema>[];
} = {}) => ({
	path,
	value: GameConfigSchema.parse({
		groups,
		counters,
		materials,
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: ValidationTestUids.defaultAtmosphere,
				title: "Default",
			},
		],
		cursors: {},
		$schema: "schema.json",
		resources: {
			hero: ValidationTestUids.hero,
		},
		meta: {
			id: "game:test",
			title: "Test",
			defaultSpaceSize: {
				width: 3,
				height: 3,
			},
		},
		start,
		spaces,
		items,
	}),
});

/** Prepares one validator snapshot whose authored Items all come from the fixture's single source file. */
export const prepareRootSource = ({ path, value }: ReturnType<typeof createRootSource>) => ({
	config: prepareGameConfigFn(value),
	provenance: prepareGameSourceProvenanceFn({
		items: Object.fromEntries(
			Object.keys(value.items).map((itemUid) => [
				itemUid,
				path,
			]),
		),
	}),
});
