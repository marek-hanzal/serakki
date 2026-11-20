import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { Effect } from "effect";
import { z } from "zod";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace readApplicationLaunchFx {
	export interface Studio {
		readonly root: string;
		readonly space?: IdSchema.Type;
		readonly paused: boolean;
		readonly mcp: boolean;
		readonly launch: string;
	}
	export interface Output {
		readonly studio?: Studio;
		readonly data?: string;
		readonly controlPort?: number;
	}
}

/** Parse native launch intent before Chromium and project storage are initialized. */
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
					studio: {
						type: "string",
						multiple: true,
					},
					space: {
						type: "string",
						multiple: true,
					},
					data: {
						type: "string",
						multiple: true,
					},
					launch: {
						type: "string",
						multiple: true,
					},
					mcp: {
						type: "boolean",
					},
					paused: {
						type: "boolean",
					},
					control: {
						type: "string",
						multiple: true,
					},
				},
			});
			const singles: Partial<
				Record<"studio" | "space" | "control" | "launch" | "data", string>
			> = {};
			for (const name of [
				"studio",
				"space",
				"control",
				"launch",
				"data",
			] as const) {
				const entries = values[name];
				if (entries === undefined) continue;
				const entry = entries[0];
				if (entries.length !== 1 || typeof entry !== "string" || entry.trim().length === 0)
					throw new Error(`--${name} requires exactly one non-empty value.`);
				singles[name] = entry;
			}
			const { studio: root, space, control: rawControl, launch, data } = singles;
			if (
				// biome-ignore lint/plugin/review-long-condition: Space, pause, MCP and launch arguments modify one explicit project launch and require its root path.
				root === undefined &&
				(space !== undefined || values.paused || values.mcp || launch !== undefined)
			)
				throw new Error(
					"--space, --paused, --mcp and --launch require --studio <project directory>.",
				);
			if (launch !== undefined && !z.uuid().safeParse(launch).success)
				throw new Error("--launch must be a UUID.");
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
				controlPort,
				data: data === undefined ? undefined : resolve(directory, data),
				studio:
					root === undefined
						? undefined
						: {
								root: resolve(directory, root),
								space: space === undefined ? undefined : IdKeySchema.parse(space),
								paused: values.paused === true,
								mcp: values.mcp === true,
								launch: launch ?? randomUUID(),
							},
			};
		}),
);
