import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import { GameSourceFileSchema } from "~/game-config-source/schema/GameSourceFileSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { encodeGameConfigJsonFn } from "~/game-config/fn/encodeGameConfigJsonFn";
import {
	createRootSource,
	createProducerItem,
	createOutput,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

describe("compiled Item catalog admission", () => {
	it("retains Item-local logic from its source fragment through compilation and portable serialization", async () => {
		const raw = {
			path: "/game/catalogs.json",
			value: {
				items: {
					owner: {
						...createSimpleItem("water"),
						uid: "owner",
						ruleSets: [
							{
								uid: "missing-water",
								title: "Missing water",
								rules: [
									{
										type: "exists",
										query: {
											selector: {
												type: "item",
												itemUid: "water",
											},
											distance: "any",
										},
										not: true,
										hintTrue: "Bring water.",
										hintFalse: "Water is ready.",
									},
									{
										type: "illumination",
										min: 0.15,
										max: 2.5,
										not: false,
										hintTrue: "Enough light.",
										hintFalse: "Bring a lamp closer.",
									},
									{
										type: "time",
										min: 1320,
										max: 300,
										not: true,
										hintTrue: "The world is asleep.",
										hintFalse: "Daylight has returned.",
									},
								],
							},
						],
						conditions: [
							{
								uid: "water-ready",
								title: "Water ready",
								ruleSets: [
									{
										ruleSetUid: "missing-water",
										not: true,
									},
								],
							},
						],
						influences: [
							{
								uid: "water-assistance",
								title: "Water assistance",
								conditionUid: "water-ready",
								modifier: {
									type: "duration-adjustment",
									adjustMs: -500,
								},
							},
						],
					},
				},
			},
		};
		const source = GameSourceFileSchema.parse(JSON.parse(JSON.stringify(raw)));
		const root = createRootSource({
			items: {
				water: createSimpleItem("water"),
			},
		});
		const compilation = await Effect.runPromise(
			compileGameSourcesFx([
				root,
				source,
			]),
		);
		const config = await Effect.runPromise(assertGameConfigValidFx(compilation));
		expect(config.items.owner.ruleSets).toEqual(raw.value.items.owner.ruleSets);
		expect(config.items.owner.conditions).toEqual(raw.value.items.owner.conditions);
		expect(config.items.owner.influences).toEqual(raw.value.items.owner.influences);
		expect(compilation.provenance).toMatchObject({
			items: {
				owner: raw.path,
			},
		});
		const prepared = prepareGameConfigFn(config);
		expect(serializeGameConfigFn(prepared)).toEqual(config);
		expect(GameConfigSchema.parse(JSON.parse(encodeGameConfigJsonFn(prepared)))).toEqual(
			config,
		);
	});

	it("rejects inherited Object members as missing output definitions", async () => {
		const producer = createProducerItem({
			id: "producer",
			outcome: createOutput([
				{
					itemUid: "constructor",
				},
			]),
		});
		const compilation = await Effect.runPromise(
			compileGameSourcesFx([
				createRootSource({
					items: {
						producer,
					},
				}),
			]),
		);
		const error = await Effect.runPromise(
			assertGameConfigValidFx(compilation).pipe(Effect.flip),
		);
		expect(error).toBeInstanceOf(GameValidationError);
		expect(error.diagnostics).toContainEqual(
			expect.objectContaining({
				code: "config:missing-reference",
				referenceId: "constructor",
			}),
		);
	});

	it("assembles an own inherited-member UID without changing the catalog prototype", async () => {
		const item = createSimpleItem("constructor");
		const root = createRootSource({
			items: {
				[item.uid]: item,
			},
		});
		const compilation = await Effect.runPromise(
			compileGameSourcesFx([
				{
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
				},
			]),
		);
		const config = await Effect.runPromise(assertGameConfigValidFx(compilation));
		expect(Object.hasOwn(config.items, item.uid)).toBe(true);
		expect(config.items[item.uid]).toEqual(item);
		expect(config.translations?.cs?.[0]?.translation).toBe("Předmět");
		expect(compilation.provenance.translations).toBe("/game/game.json");
		expect(Object.getPrototypeOf(config.items)).toBe(Object.prototype);
	});
});
