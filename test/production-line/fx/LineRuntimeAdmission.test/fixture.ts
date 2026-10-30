import { Effect } from "effect";
import {
	createRootSource,
	createSimpleItem,
	createLine,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { RuleSchema } from "~/production-line/schema/RuleSchema";

const when = [
	{
		type: "exists",
		query: {
			distance: "far",
			selector: {
				type: "item",
				itemUid: "modifier",
			},
		},
	},
] satisfies RuleSchema.Type["when"];

export const lineRuntimeOverflowCases = [
	{
		label: "non-finite duration",
		rules: [
			{
				type: "runtime:multiplier",
				multiplier: 1e308,
				when,
			},
		],
	},
	{
		label: "finite unsafe duration",
		rules: [
			{
				type: "runtime:adjust",
				adjustMs: Number.MAX_SAFE_INTEGER,
				when,
			},
			{
				type: "runtime:adjust",
				adjustMs: Number.MAX_SAFE_INTEGER,
				when,
			},
		],
	},
] satisfies {
	label: string;
	rules: RuleSchema.Type[];
}[];

/** Compile the extreme but admitted operands before testing live conditional admission. */
export const createLineRuntimeAdmissionConfigFx = Effect.fn("createLineRuntimeAdmissionConfigFx")(
	function* (rules: RuleSchema.Type[]) {
		const owner = ItemSchema.parse({
			...createSimpleItem("owner"),
			maxQueueSize: 2,
			units: {
				amount: 2,
			},
			lines: [
				{
					...createLine({
						uid: "line:bounded",
					}),
					runtimeMs: 1000,
					rules,
					input: [
						{
							type: "units",
							units: {
								cost: 1,
								from: "self",
							},
							query: {
								distance: "self",
								selector: {
									type: "item",
									itemUid: "owner",
								},
							},
						},
					],
				},
			],
		});
		const modifier = ItemSchema.parse({
			...createSimpleItem("modifier"),
			lifetime: {
				durationMs: 200,
			},
		});
		const compiled = yield* compileGameSourcesFx([
			createRootSource({
				items: {
					owner,
					modifier,
				},
				spaces: [
					{
						atmosphereUid: "atmosphere:default",
						mask: [],
						uid: "initial",
						title: "Initial",
						width: 3,
						height: 3,
						board: [
							{
								itemUid: owner.uid,
								x: 0,
								y: 0,
							},
						],
					},
				],
			}),
		]);
		return yield* assertGameConfigValidFx(compiled);
	},
);
