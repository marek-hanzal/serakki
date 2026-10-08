import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { inventoryTestConfigFn, inventoryStateFn } from "~test/space/support/inventoryTestConfig";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { RuntimeCheckResultSchema } from "~/game-runtime/schema/RuntimeCheckResultSchema";
import {
	referenceNames,
	referenceStateFn,
	reservedStateFn,
} from "./Inventory.hydration.test/referenceStateFn";

const hydrateFn = (state: StateSchema.Type, config: GameConfigSchema.Type) =>
	Effect.runSync(
		fromStateFx({
			state,
		}).pipe(Effect.provideService(GameConfigFx, prepareGameConfigFn(config)), Effect.result),
	);

it.each([
	"duplicate-owner",
	"invalid-address",
	"missing-template",
] as const)("rejects corrupted saved Inventory bindings: %s", (reason) => {
	const config = inventoryTestConfigFn();
	const state = inventoryStateFn();
	state.items[0]!.inventories = {
		room: 20_000,
	};
	state.templateUidBySpace = {
		20_000: "room",
	};
	// biome-ignore lint/plugin/no-switch: Each corruption case mutates a different fixture owner before the same hydration assertion.
	switch (reason) {
		case "duplicate-owner":
			state.items[1]!.inventories = {
				room: 20_000,
			};
			break;
		case "invalid-address":
			state.items[0]!.inventories = {
				room: 10_000,
			};
			break;
		case "missing-template":
			state.templateUidBySpace = {
				20_000: "absent",
			};
			break;
	}
	const result = hydrateFn(state, config);
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result)) {
		expect(result.failure).toMatchObject({
			_tag: "RuntimeInvalidError",
			result: {
				issues: expect.arrayContaining([
					{
						type: "space:inventory",
						itemId: reason === "duplicate-owner" ? "second" : "first",
						space: reason === "invalid-address" ? 10_000 : 20_000,
						path: [
							"items",
							reason === "duplicate-owner" ? 1 : 0,
							"inventories",
							"room",
						],
						reason,
					},
				]),
			},
		});
	}
});

it.each(referenceNames)(
	"rejects a dangling Inventory reference at %s with its exact path",
	(reference) => {
		const space = 20_000;
		const { state, config, path, itemId } = referenceStateFn(reference, space);
		const result = hydrateFn(state, config);
		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result))
			expect(result.failure).toMatchObject({
				_tag: "RuntimeInvalidError",
				result: {
					issues: [
						{
							type: "space:inventory",
							space,
							path,
							...(itemId === undefined
								? {}
								: {
										itemId,
									}),
							reason: "missing-owner",
						},
					],
				},
			});
	},
);

it.each([
	10_000,
	30_000,
	Number.MAX_SAFE_INTEGER,
])("rejects reserved Space %i across navigation, metadata and physical origins", (space) => {
	const { state, config } = reservedStateFn(space);
	const result = hydrateFn(state, config);
	expect(Result.isFailure(result)).toBe(true);
	if (!Result.isFailure(result) || result.failure._tag !== "RuntimeInvalidError") return;
	const issues = result.failure.result.issues;
	expect(
		issues.map((issue) =>
			issue.type === "space:inventory" ? issue.path.join(".") : issue.type,
		),
	).toEqual([
		"currentSpace",
		"previousSpace",
		`templateUidBySpace.${space}`,
		"items.0.location.origin.space",
		"items.1.location.space",
		"items.2.location.origin.space",
		"items.2.location.returnFrom.space",
	]);
	for (const issue of issues)
		expect(issue).toMatchObject({
			type: "space:inventory",
			space,
			reason: "invalid-address",
		});
	expect(RuntimeCheckResultSchema.safeParse(result.failure.result).success).toBe(true);
});

it("accepts an unmapped world Space at the authored range boundary", () => {
	const config = inventoryTestConfigFn();
	const state = inventoryStateFn();
	state.currentSpace = 9_999;
	state.previousSpace = 0;
	state.items[0]!.location = {
		scope: "board",
		space: 9_999,
		position: {
			x: 0,
			y: 0,
		},
	};
	const result = hydrateFn(state, config);
	expect(Result.isSuccess(result)).toBe(true);
});

it.each([
	String(Number.MAX_SAFE_INTEGER + 1),
	"9".repeat(309),
])("rejects an unrepresentable template Space key at save admission", (space) => {
	const state = inventoryStateFn();
	state.templateUidBySpace = {
		[space]: "room",
	};
	const result = StateSchema.safeParse(state);
	expect(result.success).toBe(false);
	if (!result.success)
		expect(result.error.issues).toMatchObject([
			{
				path: [
					"templateUidBySpace",
					space,
				],
			},
		]);
});
