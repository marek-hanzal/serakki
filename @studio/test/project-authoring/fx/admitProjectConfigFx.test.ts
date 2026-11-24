import { Effect } from "effect";
import { expect, it } from "vitest";

import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { admitProjectConfigFx } from "~studio/project-authoring/fx/admitProjectConfigFx";
import {
	createOutput,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { studioTestResources } from "~test/project-authoring/support/studioTestPayload";
import {
	U,
	accepted,
	acceptedSpaceFn,
	acceptedWater,
	brokenCell,
	brokenLine,
	candidateFn,
	lineFn,
	previous,
	unbakedMaterial,
	water,
} from "./admitProjectConfigFx.test/fixture";

it.each([
	{
		name: "duplicate Line UID",
		code: DiagnosticCodeEnumSchema.enum.LineDuplicateUid,
		config: candidateFn({
			items: {
				[U.water]: {
					...water,
					production: lineFn(),
				},
				[U.other]: {
					...createSimpleItem({
						uid: U.other,
						materialUid: U.waterMaterial,
					}),
					production: lineFn(),
				},
			},
		}),
	},
	{
		name: "Item key/UID mismatch",
		code: DiagnosticCodeEnumSchema.enum.ConfigKeyUidMismatch,
		config: candidateFn({
			items: {
				[U.water]: water,
				[U.other]: water,
			},
		}),
	},
])(
	"rejects a $name when opening a project and when the accepted project already has it",
	async ({ code, config }) => {
		for (const props of [
			{
				config,
				operation: "read-project" as const,
			},
			{
				config,
				previous: {
					config,
					resources: studioTestResources,
				},
				operation: "replace-config" as const,
			},
		]) {
			const failure = await Effect.runPromise(admitProjectConfigFx(props).pipe(Effect.flip));
			expect(failure).toBeInstanceOf(ProjectRepositoryError);
			expect(failure.diagnostics).toEqual([
				expect.objectContaining({
					code,
				}),
			]);
		}
	},
);

it.each([
	{
		name: "an edit of the Item that keeps its broken Line",
		patch: {
			items: {
				[U.water]: {
					...acceptedWater,
					title: "Edited water",
				},
			},
		},
	},
	{
		// The broken Space would move from index 5 to 4.
		name: "removing an earlier Space",
		patch: {
			spaces: accepted.spaces.filter(({ uid }) => uid !== U.room10),
		},
	},
	{
		// The broken Line would move from index 1 to 0.
		name: "removing an earlier Line of the same Item",
		patch: {
			items: {
				[U.water]: {
					...acceptedWater,
					production: {
						lines: [
							brokenLine,
						],
					},
				},
			},
		},
	},
	{
		// The broken cell would move from index 1 to 0; Board cells carry no UID.
		name: "removing an earlier Board cell",
		patch: {
			spaces: acceptedSpaceFn(U.second, {
				board: [
					brokenCell,
				],
			}),
		},
	},
	{
		// Material preparation in the commit generates the transmission body after admission.
		name: "a new Material whose required bake resource is not generated yet",
		patch: {
			materials: [
				...accepted.materials,
				unbakedMaterial,
			],
		},
	},
] satisfies {
	readonly name: string;
	readonly patch: Partial<GameConfigSchema.Type>;
}[])("admits $name while the accepted project keeps its unfinished errors", async ({ patch }) => {
	await Effect.runPromise(
		admitProjectConfigFx({
			config: candidateFn(patch),
			previous,
			operation: "replace-config",
		}),
	);
});

const linePath = `["items","${U.water}","production","lines",0,"outcome","sets",0,"roll",0,"outcome",0`;

it.each([
	{
		// The new Line repeats the broken Line's missing Item under its own UID.
		name: "an Item reference in a new Outcome",
		patch: {
			items: {
				[U.water]: {
					...water,
					production: lineFn(
						createOutput([
							{
								itemUid: U.missing,
							},
						]),
					),
				},
			},
		},
		message: `${linePath},"itemUid"]: Item outcome references missing item ${U.missing}.`,
		codes: [
			DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
		],
	},
	{
		name: "a wrong-type Material map",
		patch: {
			materials: accepted.materials.map((material) => ({
				...material,
				normal: {
					artworkUid: U.hero,
					strength: 1,
					influence: 0.6,
				},
			})),
		},
		message: `["materials",0,"normal","artworkUid"]: Referenced resource ${U.hero} must be artwork, but its source type is image.`,
		codes: [
			DiagnosticCodeEnumSchema.enum.ResourceTypeMismatch,
		],
	},
	{
		name: "a Space shrink that strands a positioned Outcome",
		patch: {
			spaces: acceptedSpaceFn(U.room3, {
				width: 1,
				height: 1,
			}),
		},
		message: `${linePath},"target","x"]: Target X must be below 1 in Space ${U.room3} (1 × 1, zero-based coordinates).`,
		codes: [
			DiagnosticCodeEnumSchema.enum.OutcomePositionInvalid,
			DiagnosticCodeEnumSchema.enum.OutcomePositionInvalid,
		],
	},
	{
		// Same key as the accepted broken cell; only the count tells the new one apart.
		name: "a second Board cell for the same missing Item",
		patch: {
			spaces: acceptedSpaceFn(U.second, {
				board: [
					...(accepted.spaces.find(({ uid }) => uid === U.second)?.board ?? []),
					{
						itemUid: U.missing,
						x: 0,
						y: 1,
					},
				],
			}),
		},
		message: `["spaces",2,"board",2,"itemUid"]: Space second references missing item ${U.missing}.`,
		codes: [
			DiagnosticCodeEnumSchema.enum.ConfigMissingReference,
		],
	},
] satisfies {
	readonly name: string;
	readonly patch: Partial<GameConfigSchema.Type>;
	readonly message: string;
	readonly codes: readonly string[];
}[])("rejects $name with only the new diagnostics", async ({ patch, message, codes }) => {
	const failure = await Effect.runPromise(
		admitProjectConfigFx({
			config: candidateFn(patch),
			previous,
			operation: "replace-config",
		}).pipe(Effect.flip),
	);
	expect(failure).toBeInstanceOf(ProjectRepositoryError);
	expect(failure.operation).toBe("replace-config");
	expect(failure.message).toBe(message);
	expect(failure.diagnostics?.map(({ code }) => code)).toEqual(codes);
});
