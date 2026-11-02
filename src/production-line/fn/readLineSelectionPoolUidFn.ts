import { match } from "ts-pattern";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LineSelectionPool } from "~/production-line/type/LineSelectionPool";

/** Pool identity never includes the chosen Line; instance identity belongs to its state owner. */
export const readLineSelectionPoolUidFn = (source: LineSelectionPool.Source): IdSchema.Type =>
	JSON.stringify(
		match(source)
			.with(
				{
					type: "interval",
				},
				{
					type: "lifetime",
				},
				({ type }) => [
					type,
				],
			)
			.with(
				{
					type: "reaction",
				},
				({ type, uid }) => [
					type,
					uid,
				],
			)
			.with(
				{
					type: "interaction",
				},
				({ type, uid, branch }) => [
					type,
					uid,
					branch,
				],
			)
			.exhaustive(),
	);
