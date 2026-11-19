import { Result } from "effect";
import { z } from "zod";
import { decodeRouteIdFn } from "~studio/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~studio/application-shell/fn/encodeRouteIdFn";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";

/** Exact package identities share one reserved URL envelope across installed Game routes. */
export const PackageRouteParamsSchema = z.object({
	packageId: z.codec(z.string(), OpaqueIdSchema, {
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
