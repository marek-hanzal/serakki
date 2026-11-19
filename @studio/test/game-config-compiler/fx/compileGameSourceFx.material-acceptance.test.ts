import type { z } from "zod";
import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { compileGameSourceFx } from "~studio/game-config-compiler/fx/compileGameSourceFx";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import {
	createProducerItem,
	createLine,
	createRootSource,
} from "~test/game-config-validation/support/gameValidationTestSource";

const Uids = {
	self: 101,
	left: 102,
	right: 103,
	selfLine: 601,
	leftLine: 602,
	rightLine: 603,
} as const;

it("compiles recipes accepting distinct instances of the same or reciprocal definitions", async () => {
	const materialsFn = (itemUid: number): z.infer<typeof InputSchema>[] => [
		{
			type: "materials",
			query: {
				distance: "close",
				selector: {
					type: "item",
					itemUid,
				},
			},
			quantity: 1,
		},
	];
	const items = {
		[Uids.self]: createProducerItem({
			uid: Uids.self,
			lines: [
				createLine({
					uid: Uids.selfLine,
					input: materialsFn(Uids.self),
				}),
			],
		}),
		[Uids.left]: createProducerItem({
			uid: Uids.left,
			lines: [
				createLine({
					uid: Uids.leftLine,
					input: materialsFn(Uids.right),
				}),
			],
		}),
		[Uids.right]: createProducerItem({
			uid: Uids.right,
			lines: [
				createLine({
					uid: Uids.rightLine,
					input: materialsFn(Uids.left),
				}),
			],
		}),
	};
	const result = await Effect.runPromise(
		compileGameSourceFx(
			createRootSource({
				items,
			}),
		).pipe(Effect.provide(TestEngineImageLayer)),
	);

	expect(result.diagnostics.filter(({ severity }) => severity === "error")).toEqual([]);
	expect(result.config).toBeDefined();
	expect(Object.keys(result.config?.items ?? {})).toEqual([
		String(Uids.self),
		String(Uids.left),
		String(Uids.right),
	]);
});
