import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { LocationSchema } from "~/item-location/schema/LocationSchema";
import { match } from "ts-pattern";

/** A physical root retains its home origin; internally owned items have no origin of their own. */
export const readPhysicalRootOriginFn = (
	location: LocationSchema.Type,
): BoardLocationSchema.Type | undefined =>
	match(location)
		.with(
			{
				scope: "board",
			},
			(board) => board,
		)
		.with(
			{
				scope: "delivery",
			},
			({ origin }) => origin,
		)
		.with(
			{
				scope: "terminal",
			},
			({ origin }) => origin,
		)
		.with(
			{
				scope: "input",
			},
			() => undefined,
		)
		.with(
			{
				scope: "job",
			},
			() => undefined,
		)
		.with(
			{
				scope: "reserved",
			},
			() => undefined,
		)
		.exhaustive();
