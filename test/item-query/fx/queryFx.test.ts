import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import type { DistanceSchema } from "~/item-location/schema/DistanceSchema";
import { queryFx } from "~/item-query/fx/queryFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { boardFn, itemFn, runtimeFn, query } from "./queryFx.snapshot.test/fixture";

it("combines Close and Near without Self or other Spaces and preserves exact rings and Far", () => {
	const snapshot = runtimeFn([
		itemFn("origin", boardFn(0)),
		itemFn("close", boardFn(1)),
		itemFn("close-diagonal", {
			...boardFn(1),
			position: {
				x: 1,
				y: 1,
			},
		}),
		itemFn("near", boardFn(2)),
		itemFn("near-diagonal", {
			...boardFn(2),
			position: {
				x: 2,
				y: 2,
			},
		}),
		itemFn("far", boardFn(3)),
		itemFn("other-space", {
			...boardFn(1),
			space: readSpaceInstanceIdFn({
				spaceUid: "remote",
			}),
		}),
	]);
	const result = Effect.runSync(
		Effect.gen(function* () {
			const readFx = (distance: DistanceSchema.Type) =>
				queryFx({
					origin: boardFn(),
					query: {
						...query,
						distance,
					},
				}).pipe(Effect.map((items) => items.map(({ id }) => id)));
			return {
				any: yield* readFx("any"),
				self: yield* readFx("self"),
				close: yield* readFx("close"),
				nearClose: yield* readFx("near-close"),
				near: yield* readFx("near"),
				far: yield* readFx("far"),
			};
		}).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(snapshot),
			}),
		),
	);
	expect(result).toEqual({
		self: [
			"origin",
		],
		any: [
			"origin",
			"close",
			"close-diagonal",
			"near",
			"near-diagonal",
			"far",
		],
		close: [
			"close",
			"close-diagonal",
		],
		nearClose: [
			"close",
			"close-diagonal",
			"near",
			"near-diagonal",
		],
		near: [
			"near",
			"near-diagonal",
		],
		far: [
			"close",
			"close-diagonal",
			"near",
			"near-diagonal",
			"far",
		],
	});
});
