import { Effect } from "effect";
import { expect, it } from "vitest";
import type { DistanceSchema } from "~/item-location/schema/DistanceSchema";
import { queryFx } from "~/item-query/fx/queryFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import {
	boardFn,
	itemFn,
	runtimeFn,
	query,
	QueryRuntimeIds,
} from "./queryFx.snapshot.test/fixture";

it("combines Close and Near without Self or other Spaces and preserves exact rings and Far", () => {
	const snapshot = runtimeFn([
		itemFn(11, boardFn(0)),
		itemFn(12, boardFn(1)),
		itemFn(13, {
			...boardFn(1),
			position: {
				x: 1,
				y: 1,
			},
		}),
		itemFn(14, boardFn(2)),
		itemFn(15, {
			...boardFn(2),
			position: {
				x: 2,
				y: 2,
			},
		}),
		itemFn(16, boardFn(3)),
		itemFn(17, {
			...boardFn(1),
			space: QueryRuntimeIds.away,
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
			11,
		],
		any: [
			11,
			12,
			13,
			14,
			15,
			16,
		],
		close: [
			12,
			13,
		],
		nearClose: [
			12,
			13,
			14,
			15,
		],
		near: [
			14,
			15,
		],
		far: [
			12,
			13,
			14,
			15,
			16,
		],
	});
});
