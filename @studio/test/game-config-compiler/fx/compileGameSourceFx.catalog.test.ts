import { TestEngineImageLayer } from "~test/support/layer/TestEngineImageLayer";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourceFx } from "~studio/game-config-compiler/fx/compileGameSourceFx";
import { assertGameConfigValidFx } from "~studio/game-config-compiler/fx/assertGameConfigValidFx";
import { GameValidationError } from "~studio/game-config-diagnostic/error/GameValidationError";
import {
	createRootSource,
	createLine,
	createProducerItem,
	createOutput,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

describe("compiled Item catalog admission", () => {
	it("retains Item-local logic and source provenance through compilation", async () => {
		const owner = {
			...createSimpleItem({
				uid: 101,
				title: "Water",
			}),
			uid: 102,
			conditions: [
				{
					uid: 2001,
					title: "Water ready",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: 2002,
						title: "Missing water",
						children: [
							{
								type: "range",
								min: 1,
								query: {
									selector: {
										type: "item",
										itemUid: 101,
									},
									distance: "any",
								},
								not: true,
								hint: "Water is ready.",
							},
							{
								type: "time",
								min: 79_200_000,
								max: 18_000_000,
								not: true,
								hint: "Daylight has returned.",
							},
						],
						not: true,
					},
				},
			],

			production: {
				lines: [
					{
						uid: 2003,
						title: "Assist",
						input: [],
						runWhile: 2001,
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 1000,
						ui: "default",
						visible: 2001,
					},
				],
			},
		};
		const source = createRootSource({
			items: {
				101: createSimpleItem({
					uid: 101,
					title: "Water",
				}),
				[owner.uid]: owner,
			},
		});
		const compilation = await Effect.runPromise(
			compileGameSourceFx(source).pipe(Effect.provide(TestEngineImageLayer)),
		);
		const config = await Effect.runPromise(
			assertGameConfigValidFx(compilation).pipe(Effect.provide(TestEngineImageLayer)),
		);
		expect(config.items[owner.uid].conditions).toEqual(owner.conditions);
		expect(config.items[owner.uid].production?.lines[0].runtimeMs).toEqual(
			owner.production.lines[0].runtimeMs,
		);
		expect(compilation.provenance).toMatchObject({
			items: {
				[owner.uid]: source.path,
			},
		});
	});

	it("rejects missing numeric output definitions", async () => {
		const producer = createProducerItem({
			uid: 103,
			lines: [
				createLine({
					uid: 2004,
					outcome: createOutput([
						{
							itemUid: 999999,
						},
					]),
				}),
			],
		});
		const compilation = await Effect.runPromise(
			compileGameSourceFx(
				createRootSource({
					items: {
						[producer.uid]: producer,
					},
				}),
			).pipe(Effect.provide(TestEngineImageLayer)),
		);
		const error = await Effect.runPromise(
			assertGameConfigValidFx(compilation)
				.pipe(Effect.provide(TestEngineImageLayer))
				.pipe(Effect.flip),
		);
		expect(error).toBeInstanceOf(GameValidationError);
		expect(error.diagnostics).toContainEqual(
			expect.objectContaining({
				code: "config:missing-reference",
				referenceId: 999999,
			}),
		);
	});

	it("admits a numeric UID and prototype-looking display title without changing the catalog prototype", async () => {
		const item = createSimpleItem({
			uid: 999999,
			title: "constructor",
		});
		const root = createRootSource({
			items: {
				[item.uid]: item,
			},
		});
		const compilation = await Effect.runPromise(
			compileGameSourceFx({
				...root,
				value: {
					...root.value,
					translations: {
						cs: [
							{
								target: {
									type: "item",
									itemUid: item.uid,
									field: "title",
								},
								value: item.title,
								translation: "Předmět",
							},
						],
					},
				},
			}).pipe(Effect.provide(TestEngineImageLayer)),
		);
		const config = await Effect.runPromise(
			assertGameConfigValidFx(compilation).pipe(Effect.provide(TestEngineImageLayer)),
		);
		expect(Object.hasOwn(config.items, item.uid)).toBe(true);
		expect(config.items[item.uid]).toEqual(item);
		expect(config.translations?.cs?.[0]?.translation).toBe("Předmět");
		expect(compilation.provenance.translations).toBe("/game/project.json");
		expect(Object.getPrototypeOf(config.items)).toBe(Object.prototype);
	});
});
