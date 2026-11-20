import { app } from "electron";
import { Effect } from "effect";
import { applicationHardResetArgument } from "./consumeApplicationHardResetFx";

/**
 * Trusted, path-free hard reset: relaunch with a one-shot flag bound to the selected root and exit
 * without renderer save-on-close; only the next, exclusive process removes data, before
 * initializing anything, never while this process can still write.
 */
export const requestApplicationHardResetFx = (data: string) =>
	Effect.try({
		try: () => {
			app.relaunch({
				args: [
					...process.argv
						.slice(1)
						.filter(
							(argument) => !argument.startsWith(`${applicationHardResetArgument}=`),
						),
					`${applicationHardResetArgument}=${data}`,
				],
			});
			app.exit(0);
		},
		catch: (cause) => cause,
	});
