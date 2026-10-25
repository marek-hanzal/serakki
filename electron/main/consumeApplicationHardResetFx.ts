import { rm } from "node:fs/promises";
import { Effect } from "effect";
import type { SerakkiUserDataPaths } from "~/application-data/type/SerakkiUserDataPaths";

export const applicationHardResetArgument = "--serakki-hard-reset";

/** Runs after single-instance admission, before any data writers are created. */
export const consumeApplicationHardResetFx = (paths: SerakkiUserDataPaths) =>
	Effect.gen(function* () {
		const argumentsToConsume = process.argv.filter((argument) =>
			argument.startsWith(`${applicationHardResetArgument}=`),
		);
		if (argumentsToConsume.length === 0) return;
		// Consume even on failure: a later ordinary relaunch must never repeat the deletion.
		process.argv = process.argv.filter(
			(argument) => !argument.startsWith(`${applicationHardResetArgument}=`),
		);
		if (
			argumentsToConsume.length !== 1 ||
			argumentsToConsume[0] !== `${applicationHardResetArgument}=${paths.root}`
		)
			return yield* Effect.fail(
				new Error(
					"The selected data directory changed; Serakki refused to reset another profile.",
				),
			);
		yield* Effect.tryPromise({
			try: () =>
				rm(paths.root, {
					recursive: true,
					force: true,
					maxRetries: 3,
				}),
			catch: (cause) => cause,
		});
	});
