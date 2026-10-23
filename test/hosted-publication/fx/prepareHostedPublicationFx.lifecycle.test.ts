import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber, FileSystem, PlatformError } from "effect";
import { match } from "ts-pattern";
import { expect, it } from "vitest";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { prepareHostedPublicationFx } from "~/hosted-publication/fx/prepareHostedPublicationFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

for (const phase of [
	"reset",
	"initialize",
	"replace",
	"rename",
] as const) {
	it(`joins accepted hosted ${phase} and settles output replacement before cancellation`, async () => {
		const fs = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const root = await Effect.runPromise(fs.makeTempDirectory());
		const input = join(root, "input");
		const outputDirectory = join(root, "publication");
		const pending = `${outputDirectory}.pending`;
		const manifest = join(
			outputDirectory,
			"public",
			encodeGameProjectFileStemFn(testGameDirectoryConfig.meta.id),
			"pack.json",
		);
		const props = {
			sources: [
				{
					input,
					channel: "public" as const,
				},
			],
			prepared: {
				[input]: input,
			},
			origins: {
				public: "https://public.example.test",
				premium: "https://premium.example.test",
				community: "https://community.example.test",
			},
			outputDirectory,
		};
		await Effect.runPromise(
			writeTestGameDirectoryFx(input, testGameDirectoryConfig).pipe(
				Effect.provide(NodeServices.layer),
			),
		);
		await Effect.runPromise(
			prepareHostedPublicationFx(props).pipe(Effect.provide(NodeServices.layer)),
		);
		const oldPack = await Effect.runPromise(fs.readFile(manifest));
		await Effect.runPromise(
			writeTestGameDirectoryFx(
				input,
				testGameDirectoryConfig,
				testGameDirectoryConfig.meta.id,
				"2.0",
			).pipe(Effect.provide(NodeServices.layer)),
		);
		const newPack = await Effect.runPromise(fs.readFile(join(input, "pack.json")));
		await Effect.runPromise(
			fs
				.makeDirectory(pending)
				.pipe(Effect.andThen(fs.writeFileString(join(pending, "stale"), "old pending"))),
		);
		const entered = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const finished = Promise.withResolvers<void>();
		const failure = PlatformError.systemError({
			_tag: "Unknown",
			module: "FileSystem",
			method: "rename",
		});
		const defect = new Error("Late output replacement defect.");
		const events: string[] = [];
		let initialized = false;
		const holdFx = (operation: Effect.Effect<void, PlatformError.PlatformError>) =>
			Effect.callback<void, PlatformError.PlatformError>((resumeFn) => {
				entered.resolve();
				void release.promise
					.then(() => Effect.runPromiseExit(operation))
					.then((exit) => {
						events.push("native settled");
						if (Exit.isFailure(exit)) resumeFn(Effect.failCause(exit.cause));
						else if (phase === "rename")
							resumeFn(
								Effect.failCause(
									Cause.combine(
										Cause.combine(Cause.fail(failure), Cause.die(defect)),
										Cause.interrupt(887),
									),
								),
							);
						else resumeFn(Effect.void);
					})
					.finally(() => finished.resolve());
			});
		const fiber = Effect.runFork(
			prepareHostedPublicationFx(props).pipe(
				Effect.provideService(FileSystem.FileSystem, {
					...fs,
					remove: (target, options) =>
						Effect.suspend(() => {
							const operation = fs.remove(target, options);
							if (target !== pending && target !== outputDirectory) return operation;
							const step = target === pending ? "reset" : "replace";
							events.push(step);
							return step === phase ? holdFx(operation) : operation;
						}),
					makeDirectory: (target, options) =>
						Effect.suspend(() => {
							const operation = fs.makeDirectory(target, options);
							if (target !== join(pending, "public") || initialized) return operation;
							initialized = true;
							events.push("initialize");
							return phase === "initialize" ? holdFx(operation) : operation;
						}),
					rename: (from, to) =>
						Effect.suspend(() => {
							const operation = fs.rename(from, to);
							if (from !== pending || to !== outputDirectory) return operation;
							events.push("rename");
							return phase === "rename" ? holdFx(operation) : operation;
						}),
				}),
				Effect.provide(NodeServices.layer),
			),
		);
		try {
			await entered.promise;
			const cancellation = Effect.runPromise(Fiber.interruptAs(fiber, 888));
			await setImmediate();
			expect(fiber.pollUnsafe() === undefined).toBe(true);
			expect(events).not.toContain("native settled");
			if (phase !== "rename")
				expect(await Effect.runPromise(fs.readFile(manifest))).toEqual(oldPack);
			release.resolve();
			await cancellation;
			const exit = await Effect.runPromise(Fiber.await(fiber));
			if (!Exit.isFailure(exit))
				throw new Error("Cancelled publication preparation succeeded.");
			expect(
				exit.cause.reasons.some(
					(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 888,
				),
			).toBe(true);
			if (phase === "rename") {
				const failures = exit.cause.reasons.filter(Cause.isFailReason);
				const defects = exit.cause.reasons.filter(Cause.isDieReason);
				expect(failures).toHaveLength(1);
				expect(failures[0]?.error).toBe(failure);
				expect(defects).toHaveLength(1);
				expect(defects[0]?.defect).toBe(defect);
				expect(
					exit.cause.reasons.some(
						(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 887,
					),
				).toBe(true);
			} else expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			const expected = match(phase)
				.with("reset", () => ({
					events: [
						"reset",
						"native settled",
					],
					pack: oldPack,
					pending: false,
				}))
				.with("initialize", () => ({
					events: [
						"reset",
						"initialize",
						"native settled",
					],
					pack: oldPack,
					pending: true,
				}))
				.with("replace", () => ({
					events: [
						"reset",
						"initialize",
						"replace",
						"native settled",
						"rename",
					],
					pack: newPack,
					pending: false,
				}))
				.with("rename", () => ({
					events: [
						"reset",
						"initialize",
						"replace",
						"rename",
						"native settled",
					],
					pack: newPack,
					pending: false,
				}))
				.exhaustive();
			expect(events).toEqual(expected.events);
			expect(await Effect.runPromise(fs.readFile(manifest))).toEqual(expected.pack);
			expect(await Effect.runPromise(fs.exists(pending))).toBe(expected.pending);
			if (phase === "initialize")
				expect(await Effect.runPromise(fs.readDirectory(pending))).toEqual([
					"public",
				]);
			expect(await Effect.runPromise(fs.readFile(join(input, "pack.json")))).toEqual(newPack);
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
