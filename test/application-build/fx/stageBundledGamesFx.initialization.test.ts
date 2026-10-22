import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber, FileSystem, PlatformError } from "effect";
import { expect, it } from "vitest";
import { stageBundledGamesFx } from "~/application-build/fx/stageBundledGamesFx";

for (const phase of [
	"remove",
	"makeDirectory",
] as const) {
	it(`joins accepted initial ${phase} before cancellation settles and admits no following work`, async () => {
		const fs = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const root = await Effect.runPromise(fs.makeTempDirectory());
		const outputDirectory = `${root}/distribution`;
		const source = `${root}/source`;
		await Effect.runPromise(
			fs
				.makeDirectory(source)
				.pipe(
					Effect.andThen(fs.writeFileString(`${source}/untouched`, "source bytes")),
					Effect.andThen(fs.makeDirectory(outputDirectory)),
					Effect.andThen(fs.writeFileString(`${outputDirectory}/old`, "old bytes")),
				),
		);
		const entered = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const finished = Promise.withResolvers<void>();
		const lateError = PlatformError.systemError({
			_tag: "Unknown",
			module: "FileSystem",
			method: phase,
		});
		const defect = new Error("Late initialization defect.");
		const events: string[] = [];
		const holdFx = (operation: Effect.Effect<void, PlatformError.PlatformError>) =>
			Effect.callback<void, PlatformError.PlatformError>((resumeFn) => {
				entered.resolve();
				void release.promise
					.then(() => Effect.runPromiseExit(operation))
					.then((exit) => {
						events.push("settled");
						if (Exit.isFailure(exit)) resumeFn(Effect.failCause(exit.cause));
						else if (phase === "makeDirectory")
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
				outputDirectory,
			}).pipe(
				Effect.provideService(FileSystem.FileSystem, {
					...fs,
					remove: (target, options) =>
						Effect.suspend(() => {
							events.push("remove");
							const operation = fs.remove(target, options);
							return phase === "remove" ? holdFx(operation) : operation;
						}),
					makeDirectory: (target, options) =>
						Effect.suspend(() => {
							events.push("makeDirectory");
							return holdFx(fs.makeDirectory(target, options));
						}),
					readFile: (target) =>
						Effect.sync(() => events.push("read source")).pipe(
							Effect.andThen(fs.readFile(target)),
						),
				}),
				Effect.provide(NodeServices.layer),
			),
		);
		try {
			await entered.promise;
			const cancellation = Effect.runPromise(Fiber.interruptAs(fiber, 874));
			await setImmediate();
			expect(fiber.pollUnsafe() === undefined).toBe(true);
			expect(events).not.toContain("settled");
			release.resolve();
			await cancellation;
			const exit = await Effect.runPromise(Fiber.await(fiber));
			if (!Exit.isFailure(exit)) throw new Error("Cancelled initialization succeeded.");
			expect(
				exit.cause.reasons.some(
					(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 874,
				),
			).toBe(true);
			if (phase === "makeDirectory") {
				const failures = exit.cause.reasons.filter(Cause.isFailReason);
				const defects = exit.cause.reasons.filter(Cause.isDieReason);
				expect(failures).toHaveLength(1);
				expect(failures[0]?.error).toBe(lateError);
				expect(defects).toHaveLength(1);
				expect(defects[0]?.defect).toBe(defect);
				expect(await Effect.runPromise(fs.readDirectory(outputDirectory))).toEqual([]);
			} else {
				expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
				expect(await Effect.runPromise(fs.exists(outputDirectory))).toBe(false);
			}
			expect(events).toEqual(
				phase === "remove"
					? [
							"remove",
							"settled",
						]
					: [
							"remove",
							"makeDirectory",
							"settled",
						],
			);
			expect(await Effect.runPromise(fs.readFileString(`${source}/untouched`))).toBe(
				"source bytes",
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
