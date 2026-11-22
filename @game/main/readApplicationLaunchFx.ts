import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { Effect } from "effect";

export namespace readApplicationLaunchFx {
	export interface Output {
		readonly data?: string;
		readonly controlPort?: number;
	}
}
/** Parse the data-root and control-port options every desktop app shares, before Chromium initializes. */
export const readApplicationLaunchFx = Effect.fn("readApplicationLaunchFx")(
	(argv: readonly string[], directory: string) =>
		Effect.try((): readApplicationLaunchFx.Output => {
			const { values } = parseArgs({
				args: [
					...argv,
				],
				strict: false,
				allowPositionals: true,
				options: {
					data: {
						type: "string",
						multiple: true,
					},
					control: {
						type: "string",
						multiple: true,
					},
				},
			});
			const singles: Partial<Record<"data" | "control", string>> = {};
			for (const name of [
				"data",
				"control",
			] as const) {
				const entries = values[name];
				if (entries === undefined) continue;
				const entry = entries[0];
				if (entries.length !== 1 || typeof entry !== "string" || entry.trim().length === 0)
					throw new Error(`--${name} requires exactly one non-empty value.`);
				singles[name] = entry;
			}
			const { data, control: rawControl } = singles;
			const controlPort = rawControl === undefined ? undefined : Number(rawControl);
			if (
				// biome-ignore lint/plugin/review-long-condition: An optional control port must pass decimal spelling, integer and range checks together.
				controlPort !== undefined &&
				(!/^\d+$/u.test(rawControl ?? "") ||
					!Number.isInteger(controlPort) ||
					controlPort < 1 ||
					controlPort > 65535)
			)
				throw new Error("--control must be an integer between 1 and 65535.");
			return {
				data: data === undefined ? undefined : resolve(directory, data),
				controlPort,
			};
		}),
);
