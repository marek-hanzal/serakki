import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import { readEffectiveLineFn } from "~/production-job/fn/readEffectiveLineFn";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { startFx } from "~/game-start/fx/startFx";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { DefaultLineIssueReasonEnumSchema } from "~/production-job/schema/DefaultLineIssueReasonEnumSchema";

const line = (id: string, title: string) => ({
	...constantLineConditions,
	uid: id,
	title,
	description: `${title} description.`,
	input: [],
});

const config = GameConfigSchema.parse({
	materials: [
		"artwork:producer",
	].map((uid) => createTestMaterial(uid, uid)),
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
	},
	meta: {
		id: "game:default-line",
		title: "Default line",
		board: {
			width: 1,
			height: 1,
		},
	},
	spaces: [
		{
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: "start",
			title: "Start",
			width: 1,
			height: 1,
			board: [
				{
					itemUid: "producer",
					x: 0,
					y: 0,
				},
			],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: "start",
		initialSpaceUids: [
			"start",
		],
	},
	items: {
		producer: {
			...constantConditions,
			uid: "producer",

			title: "Producer",
			description: "Owns two lines.",
			ui: "production",
			trigger: "open",
			progress: "default",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:producer",
			},

			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:first",
						lineUid: "line:first",
						runtimeMs: 1000,
						default: true,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: "line:second",
						lineUid: "line:second",
						runtimeMs: 1000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
			lines: [
				line("line:first", "First"),
				line("line:second", "Second"),
			],
		},
	},
});

describe("setLineSelectionFx", () => {
	it("clears only the expected effective Default, including an authored fallback", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const started = yield* startFx();
				const owner = started.items[0];
				if (owner === undefined) throw new Error("Missing producer.");
				const clearFirst = setLineSelectionFx({
					ownerItemId: owner.id,
					selection: "default",
					productionUid: null,
					expectedProductionUid: "line:first",
				});
				yield* clearFirst;
				const clearedFallback = yield* readRuntimeFx();
				yield* setLineSelectionFx({
					ownerItemId: owner.id,
					selection: "default",
					productionUid: "line:second",
				});
				const beforeStaleClear = yield* readRuntimeFx();
				const receipt = yield* clearFirst;
				return {
					owner,
					clearedFallback,
					beforeStaleClear,
					afterStaleClear: yield* readRuntimeFx(),
					receipt,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result.clearedFallback.defaultProductionByOwnerItemId[result.owner.id]).toBeNull();
		expect(result.afterStaleClear).toBe(result.beforeStaleClear);
		expect(result.receipt.productionUid).toBe("line:second");
	});
	it("reads the authored fallback without creating runtime state", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const runtime = yield* startFx();
				const owner = runtime.items[0];
				if (owner === undefined) throw new Error("Missing producer.");
				return {
					effectiveLine: readEffectiveLineFn({
						ownerItemId: owner.id,
						ownerItem: owner.item,
						runtime,
					}),
					runtime,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.runtime.defaultProductionByOwnerItemId).toEqual({});
		expect(result.effectiveLine?.sourceUid).toBe("line:first");
	});

	it("persists one exact default override through save and hydration", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const started = yield* startFx();
				const owner = started.items[0];
				if (owner === undefined) throw new Error("Missing producer.");
				yield* setLineSelectionFx({
					selection: "default",
					ownerItemId: owner.id,
					productionUid: "line:second",
				});
				const runtime = yield* readRuntimeFx();
				const state = fromRuntimeFn({
					runtime,
				});
				const restored = yield* fromStateFx({
					state,
				});
				return {
					owner,

					runtime,
					state,
					restored,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.runtime.defaultProductionByOwnerItemId).toEqual({
			[result.owner.id]: "line:second",
		});
		expect(result.state.defaultProductionByOwnerItemId).toEqual(
			result.runtime.defaultProductionByOwnerItemId,
		);
		expect(result.restored.defaultProductionByOwnerItemId).toEqual(
			result.runtime.defaultProductionByOwnerItemId,
		);
	});

	it("persists an explicit no-default override instead of restoring the authored fallback", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const started = yield* startFx();
				const owner = started.items[0];
				if (owner === undefined) throw new Error("Missing producer.");
				yield* setLineSelectionFx({
					selection: "default",
					ownerItemId: owner.id,
					productionUid: "line:second",
				});
				yield* setLineSelectionFx({
					productionUid: null,
					selection: "default",
					ownerItemId: owner.id,
				});
				const runtime = yield* readRuntimeFx();
				const state = fromRuntimeFn({
					runtime,
				});
				const restored = yield* fromStateFx({
					state,
				});
				return {
					restored,
					runtime,
					state,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.runtime.defaultProductionByOwnerItemId).toEqual({
			[result.runtime.items[0]!.id]: null,
		});
		expect(result.state.defaultProductionByOwnerItemId).toEqual(
			result.runtime.defaultProductionByOwnerItemId,
		);
		expect(result.restored.defaultProductionByOwnerItemId).toEqual(
			result.runtime.defaultProductionByOwnerItemId,
		);
		const restoredOwner = result.restored.items[0]!;
		expect(
			readEffectiveLineFn({
				ownerItemId: restoredOwner.id,
				ownerItem: restoredOwner.item,
				runtime: result.restored,
			}),
		).toBeUndefined();
	});

	it("rejects foreign lines and reports stale persisted selections", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const runtime = yield* startFx();
				const owner = runtime.items[0];
				if (owner === undefined) throw new Error("Missing producer.");
				const rejected = yield* Effect.result(
					setLineSelectionFx({
						selection: "default",
						ownerItemId: owner.id,
						productionUid: "line:missing",
					}),
				);
				const checked = yield* checkRuntimeFx({
					runtime: {
						...runtime,
						defaultProductionByOwnerItemId: {
							[owner.id]: "line:missing",
							"runtime:missing": "line:first",
						},
					},
				});
				return {
					checked,
					rejected,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(Result.isFailure(result.rejected)).toBe(true);
		if (Result.isFailure(result.rejected)) {
			expect(result.rejected.failure).toMatchObject({
				_tag: "ItemLineUseNotFoundError",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:missing",
				}),
			});
		}
		expect(result.checked.issues).toContainEqual({
			type: RuntimeCheckIssueEnumSchema.enum.DefaultLine,
			ownerItemId: expect.any(String),
			productionUid: "line:missing",
			reason: DefaultLineIssueReasonEnumSchema.enum.LineMissing,
		});
		expect(result.checked.issues).toContainEqual({
			type: RuntimeCheckIssueEnumSchema.enum.DefaultLine,
			ownerItemId: "runtime:missing",
			productionUid: "line:first",
			reason: DefaultLineIssueReasonEnumSchema.enum.OwnerMissing,
		});
	});

	it("removes the selection with the exact owner identity", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const started = yield* startFx();
				const owner = started.items[0];
				if (owner === undefined) throw new Error("Missing producer.");
				const selected = {
					...started,
					defaultProductionByOwnerItemId: {
						[owner.id]: "line:first",
					},
				};
				return yield* removeRuntimeItemIdentityFx({
					item: owner,
					runtime: selected,
				});
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.runtime.items).toEqual([]);
		expect(result.runtime.defaultProductionByOwnerItemId).toEqual({});
	});
});
