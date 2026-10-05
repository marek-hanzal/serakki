import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect } from "effect";
import { readVisualResourcePolicyFingerprintFx } from "./readVisualResourcePolicyFingerprintFx";
import type { prepareCachedVisualResourceFx } from "./prepareCachedVisualResourceFx";

declare const __SERAKKI_VISUAL_CACHE_POLICY__: string;

/** Native bundles embed the policy identity; source CLI/tests read their exact conversion owners. */
export const createSerapackVisualCacheFx = Effect.fn("createSerapackVisualCacheFx")(function* (
	projectRoot: string,
) {
	const version =
		typeof __SERAKKI_VISUAL_CACHE_POLICY__ !== "undefined"
			? __SERAKKI_VISUAL_CACHE_POLICY__
			: yield* readVisualResourcePolicyFingerprintFx(
					fileURLToPath(new URL("../", import.meta.url)),
				).pipe(Effect.catch(() => Effect.succeed(undefined)));
	return version === undefined
		? undefined
		: ({
				directory: join(projectRoot, ".serakki-cache", "artwork"),
				version,
			} satisfies prepareCachedVisualResourceFx.Cache);
});
