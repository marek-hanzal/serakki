import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import { GameSourceFileSchema } from "~/game-config-source/schema/GameSourceFileSchema";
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
		const compilation = await Effect.runPromise(
			compileGameSourcesFx([
				createRootSource({
					items: {
						[item.uid]: item,
					},
				}),
			]),
		);
		const config = await Effect.runPromise(assertGameConfigValidFx(compilation));
		expect(Object.hasOwn(config.items, item.uid)).toBe(true);
		expect(config.items[item.uid]).toEqual(item);
		expect(Object.getPrototypeOf(config.items)).toBe(Object.prototype);
	});

	it("keeps both exact providers for a duplicate prototype-looking UID", async () => {
		const item = createSimpleItem("constructor");
		const compilation = await Effect.runPromise(
			compileGameSourcesFx([
				createRootSource({
					path: "/game/first.json",
					items: {
						[item.uid]: item,
					},
				}),
				GameSourceFileSchema.parse({
					path: "/game/second.json",
					value: {
						items: {
							[item.uid]: item,
						},
					},
				}),
			]),
		);
		expect(
			compilation.diagnostics.filter(({ code }) => code === "source:duplicate-record"),
		).toEqual([
			expect.objectContaining({
				key: item.uid,
				sources: [
					"/game/first.json",
					"/game/second.json",
				],
			}),
		]);
	});
});
