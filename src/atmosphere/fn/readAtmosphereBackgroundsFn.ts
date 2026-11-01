import { match } from "ts-pattern";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";

/** Exact authored paths serve rendering, reference admission and guarded Material deletion. */
export const readAtmosphereBackgroundsFn = (lighting: AtmosphereLightingSchema.Type) =>
	match(lighting)
		.with(
			{
				type: "off",
			},
			(value) => [
				{
					background: value.background,
					path: [
						"background",
					],
				},
			],
		)
		.with(
			{
				type: "fixed",
			},
			(value) => [
				{
					background: value.frame.background,
					path: [
						"frame",
						"background",
					],
				},
			],
		)
		.with(
			{
				type: "cycle",
			},
			(value) =>
				(
					[
						"dawn",
						"day",
						"noon",
						"dusk",
						"night",
						"midnight",
					] as const
				).map((phase) => ({
					background: value[phase].background,
					path: [
						phase,
						"background",
					],
				})),
		)
		.exhaustive();
