import { appendFile, mkdir, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Console, Effect, Pull, Stream } from "effect";
import * as ChildProcess from "effect/process/ChildProcess";
import { prepareHostedPublicationFx } from "~/hosted-publication/fx/prepareHostedPublicationFx";
import { prepareWebsiteFx } from "~/site-build/fx/prepareWebsiteFx";
import { WebDeploymentError } from "../error/WebDeploymentError";
import type { WebBuildInputSchema } from "../schema/WebBuildInputSchema";
import { prepareWebDeploymentFx } from "./prepareWebDeploymentFx";

const compileFx = (command: string, arguments_: readonly string[], logFile: string) =>
	Effect.scoped(
		Effect.gen(function* () {
			const child = yield* ChildProcess.make(command, arguments_, {
				detached: false,
				stdin: "ignore",
				forceKillAfter: "2 seconds",
			});
			const pull = yield* Stream.toPull(child.all.pipe(Stream.decodeText));
			const [, exitCode] = yield* Effect.all(
				[
					// Keep append failures outside the stream's interruption-time recovery boundary.
					Effect.uninterruptibleMask((restoreFx) =>
						Effect.gen(function* () {
							while (true) {
								const texts = yield* Pull.catchDone(restoreFx(pull), () =>
									Effect.succeed(undefined),
								);
								if (texts === undefined) return;
								for (const text of texts) {
									// Buffered text still needs admission before another append starts.
									yield* restoreFx(Effect.void);
									yield* Effect.tryPromise(() => appendFile(logFile, text));
									yield* restoreFx(Console.error(text));
								}
							}
						}),
					),
					child.exitCode,
				],
				{
					concurrency: "unbounded",
				},
			);
			if (exitCode !== 0)
				return yield* Effect.fail(
					new WebDeploymentError({
						message: `Web compiler exited with code ${exitCode}; see ${logFile}.`,
					}),
				);
		}),
	);

/** One disposable compiler process prepares products; HCL owns placement and publication. */
export const buildWebApplicationFx = Effect.fn("buildWebApplicationFx")(function* (
	props: WebBuildInputSchema.Type,
) {
	const publicationDirectory = resolve(`.out/web-data/${props.environment}`);
	const applicationDirectory = resolve(".out/web-build");
	const outputDirectory = resolve(`.out/web/${props.environment}`);
	const logFile = `${outputDirectory}/build.log`;
	// Join each accepted native mutation; cancellation still gates the next one.
	yield* Effect.tryPromise(() =>
		mkdir(outputDirectory, {
			recursive: true,
		}),
	).pipe(Effect.uninterruptible);
	yield* Effect.tryPromise(() => writeFile(logFile, "")).pipe(Effect.uninterruptible);
	// Local and Terraform builds deliberately overwrite the same application output.
	yield* Effect.tryPromise(() =>
		rm(applicationDirectory, {
			recursive: true,
			force: true,
		}),
	).pipe(Effect.uninterruptible);
	yield* prepareHostedPublicationFx({
		sources: props.sources,
		prepared: props.prepared,
		origins: {
			public: props.origins.public,
			premium: props.origins.premium,
			community: props.origins.community,
		},
		outputDirectory: publicationDirectory,
	});
	yield* prepareWebsiteFx({
		prepared: props.prepared?.[resolve("game/serakki-web")],
	});
	yield* compileFx(
		"tsx",
		[
			"src/application-build/script/build.ts",
			"start",
			props.mode,
		],
		logFile,
	);
	const migration = `${outputDirectory}/migration/migrate.mjs`;
	yield* compileFx(
		"vite",
		[
			"build",
			"--config",
			"src/application-build/config/MigrationViteConfig.ts",
			"--outDir",
			`${outputDirectory}/migration`,
			"--emptyOutDir",
		],
		logFile,
	);
	return yield* prepareWebDeploymentFx({
		environment: props.environment,
		sourceDirectory: resolve("."),
		directories: {
			application: `${applicationDirectory}/client`,
			website: resolve(".out/website-playground/pack"),
			public: `${publicationDirectory}/public`,
			premium: `${publicationDirectory}/premium`,
			community: `${publicationDirectory}/community`,
		},
		programs: {
			api: `${applicationDirectory}/server/index.mjs`,
			migration,
		},
	});
});
