import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { Effect } from "effect";
import { z } from "zod";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readApplicationLaunchFx } from "~electron/main/readApplicationLaunchFx";

export namespace readStudioLaunchFx {
	export interface Studio {
		readonly root: string;
		readonly space?: IdSchema.Type;
		readonly paused: boolean;
		readonly launch: string;
	}
	export interface Output extends readApplicationLaunchFx.Output {
		readonly studio?: Studio;
	}
}

/** Parse the shared data and control options plus one project launch before Chromium and project storage are initialized. */
export const readStudioLaunchFx = Effect.fn("readStudioLaunchFx")(
	(argv: readonly string[], directory: string) =>
		Effect.gen(function* () {
			const application = yield* readApplicationLaunchFx(argv, directory);
			const studio = yield* Effect.try((): readStudioLaunchFx.Studio | undefined => {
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
						launch: {
							type: "string",
							multiple: true,
						},
						paused: {
							type: "boolean",
						},
					},
				});
				const singles: Partial<Record<"studio" | "space" | "launch", string>> = {};
				for (const name of [
					"studio",
					"space",
					"launch",
				] as const) {
					const entries = values[name];
					if (entries === undefined) continue;
					const entry = entries[0];
					if (
						entries.length !== 1 ||
						typeof entry !== "string" ||
						entry.trim().length === 0
					)
						throw new Error(`--${name} requires exactly one non-empty value.`);
					singles[name] = entry;
				}
				const { studio: root, space, launch } = singles;
				if (
					// biome-ignore lint/plugin/review-long-condition: Space, pause and launch arguments modify one explicit project launch and require its root path.
					root === undefined &&
					(space !== undefined || values.paused || launch !== undefined)
				)
					throw new Error(
						"--space, --paused and --launch require --studio <project directory>.",
					);
				if (launch !== undefined && !z.uuid().safeParse(launch).success)
					throw new Error("--launch must be a UUID.");
				return root === undefined
					? undefined
					: {
							root: resolve(directory, root),
							space: space === undefined ? undefined : IdKeySchema.parse(space),
							paused: values.paused === true,
							launch: launch ?? randomUUID(),
						};
			});
			return {
				...application,
				studio,
			} satisfies readStudioLaunchFx.Output;
		}),
);
