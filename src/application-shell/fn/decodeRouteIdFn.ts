import { Result } from "effect";
import { IdSchema } from "~/game-value/schema/IdSchema";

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
	const parsed = IdSchema.safeParse(value);
	return parsed.success ? Result.succeed(parsed.data) : Result.fail("Invalid route identity.");
};
