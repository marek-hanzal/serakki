import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber, FileSystem, PlatformError } from "effect";
import { expect, it } from "vitest";
import { match } from "ts-pattern";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { writeHostedPackFx } from "~/hosted-publication/fx/writeHostedPackFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

for (const phase of [
	"directory",
	"media",
	"manifest",
] as const) {
	it(`joins accepted hosted ${phase} before staging cleanup and preserves the publication boundary`, async () => {
		const fs = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const root = await Effect.runPromise(fs.makeTempDirectory());
		const input = join(root, "input");
		const outputDirectory = join(root, "public");
		const prefix = encodeGameProjectFileStemFn(testGameDirectoryConfig.meta.id);
		const manifest = join(outputDirectory, prefix, "pack.json");
		const assets = join(outputDirectory, prefix, "assets");
		const baseUrl = "https://packs.example.test";
		const oldPack = await Effect.runPromise(
			Effect.gen(function* () {
				yield* writeTestGameDirectoryFx(input, testGameDirectoryConfig);
				if (phase !== "directory")
					yield* writeHostedPackFx({
						directory: yield* readGameDirectoryFx({
							input,
						}),
						outputDirectory,
						baseUrl,
					});
				return yield* fs.readFile(join(input, "pack.json"));
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		await Effect.runPromise(
			writeTestGameDirectoryFx(
				input,
				testGameDirectoryConfig,
				testGameDirectoryConfig.meta.id,
				"2.0",
			).pipe(Effect.provide(NodeServices.layer)),
		);
		const directory = await Effect.runPromise(
			readGameDirectoryFx({
				input,
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		const newPack = await Effect.runPromise(fs.readFile(join(input, "pack.json")));
		const bodies = await Effect.runPromise(
			Effect.all(directory.resources.map(({ path }) => fs.readFile(path))),
		);
		const entered = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const finished = Promise.withResolvers<void>();
		const failure = PlatformError.systemError({
			_tag: "Unknown",
			module: "FileSystem",
			method: "rename",
		});
		const defect = new Error("Late hosted publication defect.");
		const events: string[] = [];
		let held = false;
		const holdFx = (operation: Effect.Effect<void, PlatformError.PlatformError>) =>
			Effect.callback<void, PlatformError.PlatformError>((resumeFn) => {
				held = true;
				entered.resolve();
				void release.promise
					.then(() => Effect.runPromiseExit(operation))
					.then((exit) => {
						events.push("publication settled");
						if (Exit.isFailure(exit)) resumeFn(Effect.failCause(exit.cause));
						else if (phase === "manifest")
							resumeFn(
								Effect.failCause(
									Cause.combine(
										Cause.combine(Cause.fail(failure), Cause.die(defect)),
										Cause.interrupt(881),
									),
								),
							);
						else resumeFn(Effect.void);
					})
					.finally(() => finished.resolve());
			});
		const fiber = Effect.runFork(
			writeHostedPackFx({
				directory,
				outputDirectory,
				baseUrl,
			}).pipe(
				Effect.provideService(FileSystem.FileSystem, {
					...fs,
					makeDirectory: (target, options) =>
						Effect.suspend(() => {
							const operation = fs.makeDirectory(target, options);
							if (target !== assets) return operation;
							events.push("directory");
							return phase === "directory" ? holdFx(operation) : operation;
						}),
					rename: (from, to) =>
						Effect.suspend(() => {
							const step = to === manifest ? "manifest" : "media";
							events.push(step);
							const operation = fs.rename(from, to);
							return !held && step === phase ? holdFx(operation) : operation;
						}),
					remove: (target, options) =>
						Effect.sync(() => events.push("cleanup")).pipe(
							Effect.andThen(fs.remove(target, options)),
						),
				}),
				Effect.provide(NodeServices.layer),
			),
		);
		try {
			await entered.promise;
			const cancellation = Effect.runPromise(Fiber.interruptAs(fiber, 882));
			await setImmediate();
			expect(fiber.pollUnsafe() === undefined).toBe(true);
			expect(events).not.toContain("cleanup");
			expect(events).not.toContain("publication settled");
			if (phase !== "directory")
				expect(await Effect.runPromise(fs.readFile(manifest))).toEqual(oldPack);
			release.resolve();
			await cancellation;
			const exit = await Effect.runPromise(Fiber.await(fiber));
			if (!Exit.isFailure(exit)) throw new Error("Cancelled hosted publication succeeded.");
			expect(
				exit.cause.reasons.some(
					(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 882,
				),
			).toBe(true);
			if (phase === "manifest") {
				const failures = exit.cause.reasons.filter(Cause.isFailReason);
				const defects = exit.cause.reasons.filter(Cause.isDieReason);
				expect(failures).toHaveLength(1);
				expect(failures[0]?.error).toBe(failure);
				expect(defects).toHaveLength(1);
				expect(defects[0]?.defect).toBe(defect);
				expect(
					exit.cause.reasons.some(
						(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 881,
					),
				).toBe(true);
			} else expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			const expected = match(phase)
				.with("directory", () => [
					"directory",
				])
				.with("media", () => [
					"directory",
					"media",
				])
				.with("manifest", () => [
					"directory",
					...directory.resources.map(() => "media"),
					"manifest",
				])
				.exhaustive();
			expect(events).toEqual([
				...expected,
				"publication settled",
				"cleanup",
			]);
			expect(await Effect.runPromise(fs.readDirectory(outputDirectory))).toEqual([
				prefix,
			]);
			if (phase === "directory")
				expect(await Effect.runPromise(fs.exists(manifest))).toBe(false);
			else
				expect(await Effect.runPromise(fs.readFile(manifest))).toEqual(
					phase === "manifest" ? newPack : oldPack,
				);
			expect(await Effect.runPromise(fs.readFile(join(input, "pack.json")))).toEqual(newPack);
			for (const [index, resource] of directory.resources.entries())
				expect(await Effect.runPromise(fs.readFile(resource.path))).toEqual(bodies[index]);
		} finally {
			release.resolve();
			await Effect.runPromise(Fiber.interrupt(fiber));
			await finished.promise;
			await Effect.runPromise(
				fs.remove(root, {
					recursive: true,
					force: true,
				}),
			);
		}
	});
}
