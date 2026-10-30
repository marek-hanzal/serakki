import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";

import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";

const config = createJobTestConfig();
const input = config.items.forge.lines[0].input[1];
if (input.type !== "materials") throw new Error("Expected material fixture.");
input.query.selector = {
	type: "item",
	itemUid: "forge",
};

const stateFn = (items: StateSchema.Type["items"]): StateSchema.Type => ({
	cheats: {
		enabled: false,
		everEnabled: false,
		speedUpGameplay: false,
	},
	time: 720,
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	spaceUidByInstance: {
		[readSpaceInstanceIdFn({
			spaceUid: "home",
		})]: "home",
	},
	jobs: [],
	jobQueue: [],
	items,
});
const bufferedFn = (id: string, ownerItemId: string): StateSchema.Type["items"][number] => ({
	id,
	itemUid: "forge",
	location: {
		scope: "input",
		ownerItemId,
		lineUid: "line:forge:run",
		inputIndex: 1,
	},
});

it.each([
	{
		items: [
			bufferedFn("runtime:a", "runtime:a"),
		],
	},
	{
		items: [
			bufferedFn("runtime:a", "runtime:b"),
			bufferedFn("runtime:b", "runtime:a"),
		],
	},
])("rejects cyclic ownership before admitting decoded save state %#", ({ items }) => {
	const state = StateSchema.parse(stateFn(items));
	const result = Effect.runSync(
		Effect.result(
			decodeSerakkiSaveFx(
				encodeSerakkiSaveFn({
					version: "1.0",
					state,
				}),
			).pipe(
				Effect.flatMap((saved) =>
					fromStateFx({
						state: saved.state,
					}),
				),
				useGameFx({
					config,
				}),
			),
		),
	);
	expect(Result.isFailure(result)).toBe(true);
	if (Result.isFailure(result)) {
		expect(result.failure).toMatchObject({
			_tag: "RuntimeInvalidError",
			result: {
				issues: [
					{
						type: "item:ownership-cycle",
						itemIds: items.map((item) => item.id),
					},
				],
			},
		});
	}
});

it("retains rooted nested ownership and resolves its physical origin after hydration", () => {
	const origin = {
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 0,
			y: 0,
		},
	} as const;
	const state = stateFn([
		{
			id: "runtime:a",
			itemUid: "forge",
			location: origin,
		},
		bufferedFn("runtime:b", "runtime:a"),
		bufferedFn("runtime:c", "runtime:b"),
	]);
	const runtime = Effect.runSync(
		fromStateFx({
			state,
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const nested = runtime.items.find((item) => item.id === "runtime:c");
	if (nested === undefined) throw new Error("Missing nested material.");
	expect(
		Effect.runSync(
			readItemPhysicalContextFx({
				item: nested,
				runtime,
			}),
		).origin,
	).toEqual(origin);
});
