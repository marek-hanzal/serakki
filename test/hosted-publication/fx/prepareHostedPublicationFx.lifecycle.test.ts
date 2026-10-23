import { dirname, join } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber, FileSystem, PlatformError } from "effect";
import { expect, it } from "vitest";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { prepareHostedPublicationFx } from "~/hosted-publication/fx/prepareHostedPublicationFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

for (const phase of [
	"reset",
	"initialize",
	"cover directory",
	"cover copy",
	"catalog directory",
	"catalog write",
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
			method: phase === "catalog write" ? "writeFileString" : "rename",
		});
		const defect = new Error("Late hosted preparation defect.");
		const events: string[] = [];
		const steps = [
			"reset",
			"initialize",
			"cover directory",
			"cover copy",
			"catalog directory",
			"catalog write",
			"public catalog write",
			"community catalog write",
			"replace",
			"rename",
		];
		let initialized = false;
		const holdFx = (operation: Effect.Effect<void, PlatformError.PlatformError>) =>
			Effect.callback<void, PlatformError.PlatformError>((resumeFn) => {
				entered.resolve();
				void release.promise
					.then(() => Effect.runPromiseExit(operation))
					.then((exit) => {
						events.push("native settled");
						if (Exit.isFailure(exit)) resumeFn(Effect.failCause(exit.cause));
						else if (phase === "rename" || phase === "catalog write")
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
		const stepFx = (
			step: string,
			operation: Effect.Effect<void, PlatformError.PlatformError>,
		) =>
			Effect.suspend(() => {
				events.push(step);
				return step === phase ? holdFx(operation) : operation;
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
							return stepFx(step, operation);
						}),
					makeDirectory: (target, options) =>
						Effect.suspend(() => {
							const operation = fs.makeDirectory(target, options);
							if (target === join(pending, "public", "catalog"))
								return stepFx("cover directory", operation);
							if (target === join(pending, "premium"))
								return stepFx("catalog directory", operation);
							if (target !== join(pending, "public") || initialized) return operation;
							initialized = true;
							return stepFx("initialize", operation);
						}),
					copyFile: (from, to) => {
						const operation = fs.copyFile(from, to);
						return dirname(to) === join(pending, "public", "catalog")
							? stepFx("cover copy", operation)
							: operation;
					},
					writeFileString: (target, data, options) => {
						const operation = fs.writeFileString(target, data, options);
						for (const channel of [
							"premium",
							"public",
							"community",
						])
							if (target === join(pending, channel, "catalog.json"))
								return stepFx(
									channel === "premium"
										? "catalog write"
										: `${channel} catalog write`,
									operation,
								);
						return operation;
					},
					rename: (from, to) =>
						Effect.suspend(() => {
							const operation = fs.rename(from, to);
							if (from !== pending || to !== outputDirectory) return operation;
							return stepFx("rename", operation);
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
			if (phase === "rename" || phase === "catalog write") {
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
			const replaced = phase === "replace" || phase === "rename";
			expect(events).toEqual([
				...steps.slice(0, steps.indexOf(phase) + 1),
				"native settled",
				...(phase === "replace"
					? [
							"rename",
						]
					: []),
			]);
			expect(await Effect.runPromise(fs.readFile(manifest))).toEqual(
				replaced ? newPack : oldPack,
			);
			expect(await Effect.runPromise(fs.exists(pending))).toBe(
				phase !== "reset" && !replaced,
			);
			if (phase === "initialize")
				expect(await Effect.runPromise(fs.readDirectory(pending))).toEqual([
					"public",
				]);
			if (phase === "cover directory")
				expect(
					await Effect.runPromise(fs.readDirectory(join(pending, "public", "catalog"))),
				).toEqual([]);
			if (phase === "cover copy") {
				const directory = join(pending, "public", "catalog");
				const files = await Effect.runPromise(fs.readDirectory(directory));
				expect(files).toHaveLength(1);
				const cover = files[0];
				if (cover === undefined) throw new Error("Missing accepted cover copy.");
				expect(await Effect.runPromise(fs.readFileString(join(directory, cover)))).toBe(
					"opaque media",
				);
			}
			if (phase === "catalog directory")
				expect(await Effect.runPromise(fs.readDirectory(join(pending, "premium")))).toEqual(
					[],
				);
			if (phase === "catalog write") {
				const metadata = await Effect.runPromise(
					fs.readFileString(join(pending, "premium", "catalog.json")),
				);
				expect(JSON.parse(metadata)).toMatchObject({
					channel: "premium",
				});
				expect(
					await Effect.runPromise(fs.exists(join(pending, "public", "catalog.json"))),
				).toBe(false);
			}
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
