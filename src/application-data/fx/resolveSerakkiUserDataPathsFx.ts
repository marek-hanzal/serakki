import { userInfo } from "node:os";
import { join, resolve } from "node:path";
import { Effect } from "effect";

import { createSerakkiUserDataPathsFn } from "~/application-data/fn/createSerakkiUserDataPathsFn";

/** Selects the process override or effective system user's default data root. */
export const resolveSerakkiUserDataPathsFx = Effect.try({
	try: () => {
		const override = process.env.SERAKKI_DATA_ROOT;
		if (override !== undefined && override.trim().length === 0) {
			throw new Error("SERAKKI_DATA_ROOT must name a non-empty data directory.");
		}
		const root =
			override === undefined ? join(userInfo().homedir, ".serakki") : resolve(override);
		return createSerakkiUserDataPathsFn(root);
	},
	catch: (cause) => cause,
});
