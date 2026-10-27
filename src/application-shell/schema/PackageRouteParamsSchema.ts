import { Result } from "effect";
import { z } from "zod";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Exact package identities share one reserved URL envelope across native and hosted Game routes. */
export const PackageRouteParamsSchema = z.object({
	packageId: z.codec(z.string(), IdSchema, {
		decode: (segment, context) => {
			const decoded = decodeRouteIdFn(segment);
			if (Result.isSuccess(decoded)) return decoded.success;
			context.issues.push({
				code: "custom",
				message: decoded.failure,
				input: segment,
			});
			return z.NEVER;
		},
		encode: encodeRouteIdFn,
	}),
});
export type PackageRouteParamsSchema = typeof PackageRouteParamsSchema;
export namespace PackageRouteParamsSchema {
	export type Type = z.infer<PackageRouteParamsSchema>;
}
