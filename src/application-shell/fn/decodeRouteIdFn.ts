import { Result } from "effect";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";

/** Decodes the reserved route segment before a loader or draft owner receives its identity. */
export const decodeRouteIdFn = (segment: string): Result.Result<string, string> => {
	let value: unknown = segment;
	if (segment.startsWith("~")) {
		try {
			value = JSON.parse(segment.slice(1));
		} catch {
			return Result.fail("Invalid route identity.");
		}
	}
	const parsed = OpaqueIdSchema.safeParse(value);
	return parsed.success ? Result.succeed(parsed.data) : Result.fail("Invalid route identity.");
};
