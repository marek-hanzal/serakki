import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber, FileSystem, PlatformError } from "effect";
import { expect, it } from "vitest";
import { stageBundledGamesFx } from "~/application-build/fx/stageBundledGamesFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

for (const phase of [
	"default",
	"directory",
	"additional",
] as const) {
	it(`joins accepted bundle publication at ${phase} before cleanup and admits no following work`, async () => {
		const fs = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const root = await Effect.runPromise(fs.makeTempDirectory());
		const source = join(root, "source");
		const first = join(root, "first");
		const second = join(root, "second");
		const outputDirectory = join(root, "distribution");
		await Effect.runPromise(
			Effect.gen(function* () {
				yield* writeTestGameDirectoryFx(source, testGameDirectoryConfig);
				yield* writeTestGameDirectoryFx(first, testGameDirectoryConfig, "first");
				yield* writeTestGameDirectoryFx(second, testGameDirectoryConfig, "second");
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		const packs = await Effect.runPromise(
			Effect.all(
				[
					source,
					first,
					second,
				].map((input) => fs.readFile(join(input, "pack.json"))),
			),
		);
		const entered = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const finished = Promise.withResolvers<void>();
		const lateError = PlatformError.systemError({
			_tag: "Unknown",
			module: "FileSystem",
			method: "rename",
		});
		const defect = new Error("Late native publication defect.");
		const events: string[] = [];
		let publishing = false;
		const holdFx = (operation: Effect.Effect<void, PlatformError.PlatformError>) =>
			Effect.callback<void, PlatformError.PlatformError>((resumeFn) => {
				publishing = true;
				entered.resolve();
				void release.promise
					.then(() => Effect.runPromiseExit(operation))
					.then((exit) => {
						events.push("publication settled");
						if (Exit.isFailure(exit)) resumeFn(Effect.failCause(exit.cause));
						else if (phase === "additional")
							resumeFn(
								Effect.failCause(
									Cause.combine(Cause.fail(lateError), Cause.die(defect)),
								),
							);
						else resumeFn(Effect.void);
					})
					.finally(() => finished.resolve());
			});
		const fiber = Effect.runFork(
			stageBundledGamesFx({
				source,
				additional: [
					first,
					second,
				],
				outputDirectory,
			}).pipe(
				Effect.provideService(FileSystem.FileSystem, {
					...fs,
					rename: (from, to) =>
						Effect.suspend(() => {
							const slot =
								to === join(outputDirectory, "default") ? "default" : "additional";
							events.push(slot);
							const operation = fs.rename(from, to);
							return slot === phase ? holdFx(operation) : operation;
						}),
					makeDirectory: (target, options) =>
						Effect.suspend(() => {
							const operation = fs.makeDirectory(target, options);
							if (target !== join(outputDirectory, "additional")) return operation;
							events.push("directory");
							return phase === "directory" ? holdFx(operation) : operation;
						}),
					remove: (target, options) =>
						Effect.suspend(() => {
							if (publishing) events.push("cleanup");
							return fs.remove(target, options);
						}),
				}),
				Effect.provide(NodeServices.layer),
			),
		);
		try {
			await entered.promise;
			const cancellation = Effect.runPromise(Fiber.interruptAs(fiber, 875));
			await setImmediate();
			expect(fiber.pollUnsafe() === undefined).toBe(true);
			expect(events).not.toContain("cleanup");
			expect(events).not.toContain("publication settled");
			const pending = phase === "additional" ? ".bundle-0.pending" : ".bundle.pending";
			if (phase !== "directory")
				expect(await Effect.runPromise(fs.exists(join(outputDirectory, pending)))).toBe(
					true,
				);
			release.resolve();
			await cancellation;
			const exit = await Effect.runPromise(Fiber.await(fiber));
			if (!Exit.isFailure(exit)) throw new Error("Cancelled bundle publication succeeded.");
			expect(
				exit.cause.reasons.some(
					(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 875,
				),
			).toBe(true);
			if (phase === "additional") {
				const failures = exit.cause.reasons.filter(Cause.isFailReason);
				const defects = exit.cause.reasons.filter(Cause.isDieReason);
				expect(failures).toHaveLength(1);
				expect(failures[0]?.error).toBe(lateError);
				expect(defects).toHaveLength(1);
				expect(defects[0]?.defect).toBe(defect);
			} else expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			const phases = [
				"default",
				"directory",
				"additional",
			];
			expect(events).toEqual([
				...phases.slice(0, phases.indexOf(phase) + 1),
				"publication settled",
				"cleanup",
			]);
			expect(await Effect.runPromise(fs.readDirectory(outputDirectory))).toEqual([]);
			for (const [index, input] of [
				source,
				first,
				second,
			].entries())
				expect(await Effect.runPromise(fs.readFile(join(input, "pack.json")))).toEqual(
					packs[index],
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
