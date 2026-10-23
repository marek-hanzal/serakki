import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber, FileSystem, PlatformError } from "effect";
import { expect, it } from "vitest";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { writeHostedPackFx } from "~/hosted-publication/fx/writeHostedPackFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

for (const lateFailure of [
	false,
	true,
]) {
	it(`joins initial hosted mkdir before caller cleanup and rejects staging after cancellation${lateFailure ? " with complete late Cause" : " after success"}`, async () => {
		const fs = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const root = await Effect.runPromise(fs.makeTempDirectory());
		const input = join(root, "input");
		const outputDirectory = join(root, "public");
		await Effect.runPromise(
			writeTestGameDirectoryFx(input, testGameDirectoryConfig).pipe(
				Effect.provide(NodeServices.layer),
			),
		);
		const directory = await Effect.runPromise(
			readGameDirectoryFx({
				input,
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		const sourcePack = await Effect.runPromise(fs.readFile(join(input, "pack.json")));
		const entered = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const finished = Promise.withResolvers<void>();
		const failure = PlatformError.systemError({
			_tag: "Unknown",
			module: "FileSystem",
			method: "makeDirectory",
		});
		const defect = new Error("Late hosted root creation defect.");
		const events: string[] = [];
		const fiber = Effect.runFork(
			writeHostedPackFx({
				directory,
				outputDirectory,
				baseUrl: "https://packs.example.test",
			}).pipe(
				Effect.provideService(FileSystem.FileSystem, {
					...fs,
					makeDirectory: (target, options) =>
						Effect.callback<void, PlatformError.PlatformError>((resumeFn) => {
							events.push("mkdir accepted");
							entered.resolve();
							void release.promise
								.then(() =>
									Effect.runPromiseExit(fs.makeDirectory(target, options)),
								)
								.then((exit) => {
									events.push("mkdir settled");
									if (Exit.isFailure(exit))
										resumeFn(Effect.failCause(exit.cause));
									else if (lateFailure)
										resumeFn(
											Effect.failCause(
												Cause.combine(
													Cause.combine(
														Cause.fail(failure),
														Cause.die(defect),
													),
													Cause.interrupt(884),
												),
											),
										);
									else resumeFn(Effect.void);
								})
								.finally(() => finished.resolve());
						}),
					makeTempDirectory: (options) =>
						Effect.sync(() => events.push("staging admitted")).pipe(
							Effect.andThen(fs.makeTempDirectory(options)),
						),
				}),
				Effect.onExit(() =>
					Effect.sync(() => events.push("caller cleanup")).pipe(
						Effect.andThen(
							fs.remove(outputDirectory, {
								recursive: true,
								force: true,
							}),
						),
					),
				),
				Effect.provide(NodeServices.layer),
			),
		);
		try {
			await entered.promise;
			const cancellation = Effect.runPromise(Fiber.interruptAs(fiber, 885));
			await setImmediate();
			expect(fiber.pollUnsafe() === undefined).toBe(true);
			expect(events).toEqual([
				"mkdir accepted",
			]);
			release.resolve();
			await cancellation;
			const exit = await Effect.runPromise(Fiber.await(fiber));
			if (!Exit.isFailure(exit))
				throw new Error("Cancelled hosted initialization succeeded.");
			expect(
				exit.cause.reasons.some(
					(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 885,
				),
			).toBe(true);
			if (lateFailure) {
				const failures = exit.cause.reasons.filter(Cause.isFailReason);
				const defects = exit.cause.reasons.filter(Cause.isDieReason);
				expect(failures).toHaveLength(1);
				expect(failures[0]?.error).toBe(failure);
				expect(defects).toHaveLength(1);
				expect(defects[0]?.defect).toBe(defect);
				expect(
					exit.cause.reasons.some(
						(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 884,
					),
				).toBe(true);
			} else expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			expect(events).toEqual([
				"mkdir accepted",
				"mkdir settled",
				"caller cleanup",
			]);
			expect(await Effect.runPromise(fs.exists(outputDirectory))).toBe(false);
			expect(await Effect.runPromise(fs.readFile(join(input, "pack.json")))).toEqual(
				sourcePack,
			);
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
