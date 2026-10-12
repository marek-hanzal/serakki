import { Effect } from "effect";
import { expect, it } from "vitest";

import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import {
	createProducerItem,
	createLine,
	createRootSource,
} from "~test/game-config-validation/support/gameValidationTestSource";

it.each([
	"consume",
	"reserve",
] as const)(
	"compiles %s recipes accepting distinct instances of the same or reciprocal definitions",
	async (mode) => {
		const materialsFn = (itemUid: string): InputSchema.Type[] => [
			{
				type: "materials",
				mode,
				query: {
					distance: "close",
					selector: {
						type: "item",
						itemUid,
					},
				},
				quantity: {
					min: 1,
					max: 1,
				},
			},
		];
		const items = Object.fromEntries(
			[
				[
					"self",
					"self",
				],
				[
					"left",
					"right",
				],
				[
					"right",
					"left",
				],
			].map(([id, acceptedUid]) => [
				id,
				createProducerItem({
					id,
					lines: [
						createLine({
							uid: `line:${id}`,
							input: materialsFn(acceptedUid),
						}),
					],
				}),
			]),
		);
		const result = await Effect.runPromise(
			compileGameSourcesFx([
				createRootSource({
					items,
				}),
			]),
		);

		expect(result.diagnostics.filter(({ severity }) => severity === "error")).toEqual([]);
		expect(result.config).toBeDefined();
		expect(Object.keys(result.config?.items ?? {}).sort()).toEqual([
			"left",
			"right",
			"self",
		]);
	},
);
