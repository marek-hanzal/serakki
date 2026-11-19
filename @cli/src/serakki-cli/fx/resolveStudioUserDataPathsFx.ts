import { userInfo } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { Effect } from "effect";

import { createStudioUserDataPathsFn } from "~studio/application-data/fn/createStudioUserDataPathsFn";

/** Selects one complete storage tree before any application data is opened. */
export const resolveStudioUserDataPathsFx = Effect.fn("resolveStudioUserDataPathsFx")(() =>
	Effect.try({
		try: () => {
			const { values } = parseArgs({
				args: process.argv.slice(1),
				options: {
					data: {
						type: "string",
						multiple: true,
					},
				},
				strict: false,
				allowPositionals: true,
			});
			if (values.data !== undefined) {
				const [data] = values.data;
				if (
					values.data.length !== 1 ||
					typeof data !== "string" ||
					data.trim().length === 0
				)
					throw new Error("Supply --data once with a non-empty user data directory.");
				return createStudioUserDataPathsFn(resolve(data));
			}
			return createStudioUserDataPathsFn(join(userInfo().homedir, ".serakki-studio"));
		},
		catch: (cause) => cause,
	}),
);
