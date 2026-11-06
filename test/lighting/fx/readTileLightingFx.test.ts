import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { startFx } from "~/game-start/fx/startFx";
import { readTileLightingFx } from "~/lighting/fx/readTileLightingFx";
import { createLightingSourcesFx } from "~/lighting/fx/createLightingSourcesFx";
import { LightingSourcesFx } from "~/lighting/context/LightingSourcesFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { transitionAtmosphereFx } from "~/atmosphere/fx/transitionAtmosphereFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { setGameTimeFx } from "~/game-cheat/fx/setGameTimeFx";
import { setCheatEnabledFx } from "~/game-cheat/fx/setCheatEnabledFx";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

const config = GameConfigSchema.parse({
	materials: [
		createTestMaterial("art", "art"),
	],
	meta: {
		id: "light-test",
		title: "Light",
		defaultSpaceSize: {
			width: 5,
			height: 3,
		},
	},
	resources: {
		hero: "hero",
	},
	cursors: {},
	start: {
		time: 720,
		currentSpaceUid: "a",
		initialSpaceUids: [
			"a",
			"b",
		],
	},
	atmospheres: [
		{
			uid: "dark",
			title: "Dark",
			lighting: {
				shadowCapacity: 1,
				frames: [
					{
						uid: "point-0",
						title: "All day",
						time: 0,
						blend: {
							duration: 0,
							angle: null,
							irregularity: 0,
						},
						frame: {
							maxBrightness: 0.5,
							bloom: 0,
							saturation: 1,
							board: {
								color: "#FFFFFF",
								intensity: 0,
							},
							items: {
								color: "#FFFFFF",
								intensity: 0,
							},
						},
					},
				],
			},
		},
		{
			uid: "blue",
			title: "Blue",
			lighting: {
				shadowCapacity: 1,
				frames: [
					{
						uid: "point-0",
						title: "All day",
						time: 0,
						blend: {
							duration: 0,
							angle: null,
							irregularity: 0,
						},
						frame: {
							maxBrightness: 0.8,
							bloom: 0,
							saturation: 0,
							board: {
								color: "#0000FF",
								intensity: 0.2,
							},
							items: {
								color: "#0000FF",
								intensity: 0.1,
							},
						},
					},
				],
			},
		},
	],
	spaces: [
		{
			uid: "a",
			title: "A",
			atmosphereUid: "dark",
			width: 5,
			height: 3,
			mask: [
				{
					x: 3,
					y: 1,
				},
			],
			board: [
				{
					itemUid: "lamp",
					x: 1,
					y: 1,
				},
			],
		},
		{
			uid: "b",
			title: "B",
			atmosphereUid: "blue",
			width: 5,
			height: 3,
			board: [
				{
					itemUid: "lamp",
					x: 2,
					y: 1,
				},
			],
		},
	],
	items: {
		lamp: {
			ui: "simple-production",
			trigger: "open",
			...timeConditions,
			uid: "lamp",
			progress: "default",
			title: "Lamp",
			artwork: {
				scale: 1,
				materialUid: "art",
			},
			lighting: {
				shadow: true,
				shadowOffset: {
					x: 0,
					y: 0,
				},
				occlusionColor: "#241B30",
				source: {
					color: "#FF0000",
					intensity: 2.4,
					saturation: 0,
					radius: 4,
					itemTint: {
						color: "#FF0000",
						strength: 1,
					},
				},
			},
		},
	},
});
const location = {
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "a",
	}),
	position: {
		x: 2,
		y: 1,
	},
};

// Scene samples cannot prove that engine queries use exact canonical Space ownership instead of visible actors.
it("samples canonical sources and the selected Space atmosphere without leaking lights across Boards", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const pinned = yield* readRuntimeFx();
			const prepared = yield* createLightingSourcesFx(pinned);
			const readPreparedFx = (cell: BoardLocationSchema.Type, context?: RuntimeSchema.Type) =>
				readTileLightingFx(cell, context).pipe(
					Effect.provideService(LightingSourcesFx, prepared),
				);
			const local = yield* readPreparedFx(location);
			expect(local).toEqual(yield* readTileLightingFx(location));
			const captured = yield* readPreparedFx(location, {
				...pinned,
				time: 0,
				items: [],
				spaceUidByInstance: {
					...pinned.spaceUidByInstance,
					[location.space]: "b",
				},
			});
			expect(captured.time).toBe(pinned.time);
			expect(captured.contributions).toEqual(local.contributions);
			expect(captured.ambient.blue).toBe(0.2);
			const contextCell = yield* readPreparedFx(
				{
					...location,
					position: {
						x: 3,
						y: 1,
					},
				},
				{
					...pinned,
					spaceUidByInstance: {
						...pinned.spaceUidByInstance,
						[location.space]: "b",
					},
				},
			);
			expect(contextCell.location.position).toEqual({
				x: 3,
				y: 1,
			});
			expect(local.contributions).toHaveLength(1);
			expect(local.contributions[0]?.distance).toBe(1);
			expect(local.ambient).toEqual({
				red: 0,
				green: 0,
				blue: 0,
			});
			expect(local.total.green).toBe(0);
			expect(local.total.blue).toBe(0);
			expect(local.total.red).toBeCloseTo((2.4 * (1 - 1 / 256) ** 2) / 2);
			const other = yield* readPreparedFx({
				...location,
				space: readSpaceInstanceIdFn({
					spaceUid: "b",
				}),
			});
			expect(other.contributions).toHaveLength(1);
			expect(other.contributions[0]?.distance).toBe(0);
			expect(other.total).toEqual({
				red: 2.4,
				green: 0,
				blue: 0.2,
			});
			expect(other.illuminance).toBeCloseTo(0.2126 * 2.4 + 0.0722 * 0.2);
			// Grading changes displayed color, never the colored energy used by gameplay.
			expect(other.color >> 16).toBe((other.color >> 8) & 255);
			expect(other.color & 255).toBe((other.color >> 8) & 255);
			const outside = yield* readPreparedFx({
				...location,
				position: {
					x: 5,
					y: 1,
				},
			}).pipe(Effect.result);
			expect(Result.isFailure(outside)).toBe(true);
			const disabled = yield* readPreparedFx({
				...location,
				position: {
					x: 3,
					y: 1,
				},
			}).pipe(Effect.result);
			expect(Result.isFailure(disabled)).toBe(true);
			const acrossHole = yield* readPreparedFx({
				...location,
				position: {
					x: 4,
					y: 1,
				},
			});
			expect(acrossHole.contributions).toHaveLength(1);
			expect(acrossHole.total.red).toBeGreaterThan(0);
			// A nested operation can inherit preparation while pinning newer facts.
			const removed = {
				...pinned,
				items: pinned.items.filter(
					(item) =>
						item.location.scope !== "board" || item.location.space !== location.space,
				),
			};
			const afterRemoval = yield* readPreparedFx(location).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(removed),
				}),
			);
			expect(afterRemoval.total).toEqual({
				red: 0,
				green: 0,
				blue: 0,
			});
			expect(afterRemoval.contributions).toEqual([]);
			expect(yield* readPreparedFx(location)).toEqual(local);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

// A save in the middle of a front must not lose its target/progress; wall-clock and clock cheats cannot settle it.
it("persists a moving atmosphere front and advances it only with accepted simulation steps", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const command = {
				space: readSpaceInstanceIdFn({
					spaceUid: "a",
				}),
				atmosphereUid: "blue",
				duration: 0.15,
				sweep: {
					angle: 0,
					softness: 0.3,
					irregularity: 0,
				},
			};
			yield* transitionAtmosphereFx(command);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			const midway = yield* readRuntimeFx();
			expect(
				midway.atmosphereBySpace?.[
					readSpaceInstanceIdFn({
						spaceUid: "a",
					})
				]?.transition?.elapsed,
			).toBe(0.075);
			const left = yield* readTileLightingFx({
				...location,
				position: {
					x: 0,
					y: 1,
				},
			});
			const right = yield* readTileLightingFx({
				...location,
				position: {
					x: 4,
					y: 1,
				},
			});
			expect(left.ambient.blue).toBeGreaterThan(right.ambient.blue);
			expect(left.atmosphere.saturation).toBeLessThan(right.atmosphere.saturation);
			const saved = fromRuntimeFn({
				runtime: midway,
			});
			const restored = yield* fromStateFx({
				state: saved,
			});
			expect(restored.atmosphereBySpace).toEqual(midway.atmosphereBySpace);
			yield* modifyRuntimeFx(() =>
				Effect.succeed([
					undefined,
					restored,
				] as const),
			);
			const rejected = yield* transitionAtmosphereFx({
				...command,
				atmosphereUid: "dark",
			}).pipe(Effect.result);
			expect(Result.isFailure(rejected)).toBe(true);
			expect((yield* readRuntimeFx()).atmosphereBySpace).toBe(restored.atmosphereBySpace);
			yield* setCheatEnabledFx({
				enabled: true,
			});
			yield* setGameTimeFx(0);
			expect((yield* readRuntimeFx()).atmosphereBySpace).toBe(restored.atmosphereBySpace);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			expect(
				(yield* readRuntimeFx()).atmosphereBySpace?.[
					readSpaceInstanceIdFn({
						spaceUid: "a",
					})
				],
			).toEqual({
				atmosphereUid: "blue",
			});
			expect((yield* readTileLightingFx(location)).ambient.blue).toBe(0.2);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
