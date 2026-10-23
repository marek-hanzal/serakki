import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber, FileSystem, PlatformError } from "effect";
import { expect, it } from "vitest";
import { copyGameDirectoryFx } from "~/game-directory/fx/copyGameDirectoryFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

for (const lateFailure of [
	false,
	true,
]) {
	it(`joins initial copy mkdir before cleanup and retains cancellation${lateFailure ? " with its complete late Cause" : " after success"}`, async () => {
		const fs = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const root = await Effect.runPromise(fs.makeTempDirectory());
		const input = join(root, "input");
		const output = join(root, "output");
		await Effect.runPromise(
			writeTestGameDirectoryFx(input, testGameDirectoryConfig).pipe(
				Effect.provide(NodeServices.layer),
			),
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
		const defect = new Error("Late directory creation defect.");
		const events: string[] = [];
		const fiber = Effect.runFork(
			copyGameDirectoryFx({
				input,
				output,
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
													Cause.interrupt(878),
												),
											),
										);
									else resumeFn(Effect.void);
								})
								.finally(() => finished.resolve());
						}),
					copyFile: (source, target) =>
						Effect.sync(() => events.push("copy admitted")).pipe(
							Effect.andThen(fs.copyFile(source, target)),
						),
				}),
				Effect.onExit(() =>
					Effect.sync(() => events.push("cleanup")).pipe(
						Effect.andThen(
							fs.remove(output, {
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
			const cancellation = Effect.runPromise(Fiber.interruptAs(fiber, 879));
			await setImmediate();
			expect(fiber.pollUnsafe() === undefined).toBe(true);
			expect(events).toEqual([
				"mkdir accepted",
			]);
			release.resolve();
			await cancellation;
			const exit = await Effect.runPromise(Fiber.await(fiber));
			if (!Exit.isFailure(exit)) throw new Error("Cancelled copy initialization succeeded.");
			expect(
				exit.cause.reasons.some(
					(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 879,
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
						(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 878,
					),
				).toBe(true);
			} else expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			expect(events).toEqual([
				"mkdir accepted",
				"mkdir settled",
				"cleanup",
			]);
			expect(await Effect.runPromise(fs.exists(output))).toBe(false);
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
