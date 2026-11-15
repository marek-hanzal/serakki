import { Effect } from "effect";
import type { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { RuntimeIdentityExhaustedError } from "~/runtime-identity/error/RuntimeIdentityExhaustedError";

/** Failed attempts burn identities; restore supplies the saved last-issued cursor. */
export const makeRuntimeIdAllocatorFx = (initialCursor = 0) =>
	Effect.sync(() => {
		let cursor = initialCursor;
		return {
			issue: Effect.suspend(() =>
				cursor < Number.MAX_SAFE_INTEGER
					? Effect.succeed(++cursor)
					: Effect.fail(
							new RuntimeIdentityExhaustedError({
								cursor,
							}),
						),
			),
			readCursor: Effect.sync(() => cursor),
		} satisfies RuntimeIdAllocatorFx.Service;
	});
