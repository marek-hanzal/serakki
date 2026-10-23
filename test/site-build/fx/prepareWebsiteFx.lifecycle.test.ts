import { join, resolve } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber, FileSystem } from "effect";
import { expect, it, vi } from "vitest";
import { prepareWebsiteFx } from "~/site-build/fx/prepareWebsiteFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

const io = vi.hoisted(() => ({
	rm: vi.fn(),
	mkdir: vi.fn(),
	cp: vi.fn(),
	copyFile: vi.fn(),
	readFx: vi.fn(),
}));
vi.mock("node:fs/promises", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("node:fs/promises")>()),
	rm: io.rm,
	mkdir: io.mkdir,
	cp: io.cp,
	copyFile: io.copyFile,
}));
vi.mock("~/game-directory/fx/readGameDirectoryFx", () => ({
	readGameDirectoryFx: io.readFx,
}));

for (const { phase, reject } of [
	{
		phase: "reset",
		reject: false,
	},
	{
		phase: "mkdir",
		reject: false,
	},
	{
		phase: "copy",
		reject: false,
	},
	{
		phase: "copy",
		reject: true,
	},
] as const) {
	it(`joins accepted website ${phase}${reject ? " failure" : ""} and denies later mutations after interruption`, async () => {
		vi.stubEnv("SERAKKI_HOST", "cloud");
		const fs = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const root = await Effect.runPromise(fs.makeTempDirectory());
		const input = join(root, "compiled");
		await Effect.runPromise(
			writeTestGameDirectoryFx(input, testGameDirectoryConfig).pipe(
				Effect.provide(NodeServices.layer),
			),
		);
		const actual = await vi.importActual<
			typeof import("~/game-directory/fx/readGameDirectoryFx")
		>("~/game-directory/fx/readGameDirectoryFx");
		const directory = await Effect.runPromise(
			actual
				.readGameDirectoryFx({
					input,
				})
				.pipe(Effect.provide(NodeServices.layer)),
		);
		io.readFx.mockReturnValue(Effect.succeed(directory));
		const source = await Effect.runPromise(fs.readFile(join(input, "pack.json")));
		const entered = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const finished = Promise.withResolvers<void>();
		const nativeFailure = new Error("Late public directory copy failure.");
		const events: string[] = [];
		const operationFn = async (step: string) => {
			events.push(step);
			if (step !== phase) return;
			entered.resolve();
			try {
				await release.promise;
				events.push("native settled");
				if (reject) throw nativeFailure;
			} finally {
				finished.resolve();
			}
		};
		io.rm.mockImplementation(() => operationFn("reset"));
		io.mkdir.mockImplementation((target) =>
			operationFn(target === resolve(".out/website-playground") ? "mkdir" : "later mkdir"),
		);
		io.cp.mockImplementation(() => operationFn("copy"));
		io.copyFile.mockImplementation(() => operationFn("later copy"));
		const prepared = resolve("game/serakki-web/build");
		const fiber = Effect.runFork(
			prepareWebsiteFx(prepared).pipe(Effect.provide(NodeServices.layer)),
		);
		try {
			await entered.promise;
			const cancellation = Effect.runPromise(Fiber.interruptAs(fiber, 887));
			await setImmediate();
			expect(fiber.pollUnsafe()).toBeUndefined();
			expect(events).not.toContain("native settled");
			release.resolve();
			await cancellation;
			const exit = await Effect.runPromise(Fiber.await(fiber));
			if (!Exit.isFailure(exit))
				throw new Error("Interrupted website preparation succeeded.");
			expect(
				exit.cause.reasons.some(
					(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 887,
				),
			).toBe(true);
			if (reject) {
				const failures = exit.cause.reasons.filter(Cause.isFailReason);
				expect(failures).toHaveLength(1);
				expect(failures[0]?.error).toBe(nativeFailure);
			} else expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			const steps = [
				"reset",
				"mkdir",
				"copy",
			];
			expect(events).toEqual([
				...steps.slice(0, steps.indexOf(phase) + 1),
				"native settled",
			]);
			expect(io.rm).toHaveBeenCalledExactlyOnceWith(resolve(".out/website-playground"), {
				recursive: true,
				force: true,
			});
			if (phase !== "reset")
				expect(io.mkdir).toHaveBeenCalledExactlyOnceWith(
					resolve(".out/website-playground"),
					{
						recursive: true,
					},
				);
			if (phase === "copy")
				expect(io.cp).toHaveBeenCalledExactlyOnceWith(
					resolve("public"),
					resolve(".out/website-playground/public"),
					{
						recursive: true,
					},
				);
			expect(io.readFx).toHaveBeenCalledExactlyOnceWith({
				input: prepared,
			});
			expect(io.copyFile).not.toHaveBeenCalled();
			expect(await Effect.runPromise(fs.readFile(join(input, "pack.json")))).toEqual(source);
		} finally {
			release.resolve();
			await Effect.runPromise(Fiber.interrupt(fiber));
			await finished.promise;
			// Join any accepted Promise continuation before another scenario replaces the mocks.
			await setImmediate();
			await Effect.runPromise(
				fs.remove(root, {
					recursive: true,
					force: true,
				}),
			);
		}
	});
}
