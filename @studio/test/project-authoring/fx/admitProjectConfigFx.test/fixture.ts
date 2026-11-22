import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import {
	createLine,
	createOutput,
} from "~test/game-config-validation/support/gameValidationTestSource";
import {
	StudioTestUids,
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

export const U = {
	...StudioTestUids,
	other: 102,
	missing: 9001,
	line: 9101,
	positionedLine: 9102,
	brokenLine: 9103,
	material: 9201,
	bake: 9202,
} as const;

export const water = studioTestConfig.items[U.water];

export const brokenLine = createLine({
	uid: U.brokenLine,
	outcome: createOutput([
		{
			itemUid: U.missing,
		},
	]),
});

export const acceptedWater = {
	...water,
	production: {
		lines: [
			// Valid while Space room-3 keeps its 2 × 2 size.
			createLine({
				uid: U.positionedLine,
				outcome: OutcomePlanSchema.parse({
					type: "roll-set",
					sets: [
						{
							type: "roll",
							roll: [
								{
									chance: 100,
									outcome: [
										{
											subject: "item",
											type: "item",
											itemUid: U.water,
											quantity: {
												min: 1,
												max: 1,
											},
											target: {
												type: "position",
												spaceUid: U.room3,
												x: 1,
												y: 1,
											},
										},
									],
								},
							],
						},
					],
				}),
			}),
			brokenLine,
		],
	},
};

export const brokenCell = {
	itemUid: U.missing,
	x: 1,
	y: 0,
};

type Space = GameConfigSchema.Type["spaces"][number];

const replaceSpaceFn = (spaces: readonly Space[], uid: number, patch: Partial<Space>) =>
	spaces.map((space) =>
		space.uid === uid
			? {
					...space,
					...patch,
				}
			: space,
	);

/**
 * The accepted project keeps unfinished authoring: Space remote selects a missing Atmosphere,
 * Space second places a missing Item after a valid cell, and Water's second Line spawns one.
 */
export const accepted = GameConfigSchema.parse({
	...studioTestConfig,
	spaces: replaceSpaceFn(
		replaceSpaceFn(studioTestConfig.spaces, U.remote, {
			atmosphereUid: U.missing,
		}),
		U.second,
		{
			board: [
				{
					itemUid: U.water,
					x: 0,
					y: 0,
				},
				brokenCell,
			],
		},
	),
	items: {
		[U.water]: acceptedWater,
	},
});

export const previous = {
	config: prepareGameConfigFn(accepted),
	resources: studioTestResources,
};

export const acceptedSpaceFn = (uid: number, patch: Partial<Space>) =>
	replaceSpaceFn(accepted.spaces, uid, patch);

export const candidateFn = (patch: Partial<GameConfigSchema.Type>) =>
	prepareGameConfigFn(
		GameConfigSchema.parse({
			...accepted,
			...patch,
		}),
	);

export const lineFn = (outcome?: ReturnType<typeof createOutput>) => ({
	lines: [
		createLine({
			uid: U.line,
			outcome,
		}),
	],
});

/** A new translucent Material whose required transmission bake is not generated yet. */
export const unbakedMaterial = {
	...createTestMaterial(U.material, U.waterArtwork),
	translucency: {
		artworkUid: U.waterArtwork,
		thicknessArtworkUid: U.waterArtwork,
		strength: 1,
		density: 1,
		radius: 0.01,
	},
	baked: {
		resources: {
			transmission: U.bake,
		},
		alphaBounds: {
			left: 0,
			top: 0,
			right: 1,
			bottom: 1,
		},
		mask: {
			width: 1,
			height: 1,
			padding: 0,
		},
	},
};
