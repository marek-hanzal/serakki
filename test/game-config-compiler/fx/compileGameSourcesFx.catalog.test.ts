import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import {
	createRootSource,
	createProducerItem,
	createOutput,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";

describe("compiled Item catalog admission", () => {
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
