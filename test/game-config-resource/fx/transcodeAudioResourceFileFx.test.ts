import * as NodeServices from "@effect/platform-node/NodeServices";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Effect, Fiber } from "effect";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { transcodeAudioResourceFileFx } from "~/game-config-resource/fx/transcodeAudioResourceFileFx";
import { importEditorSelectedResourceFilesFx } from "~/resource-authoring/fx/importEditorSelectedResourceFilesFx";
import { createProjectTestHarness } from "~test/project-authoring/filesystem/support/createProjectTestHarness";

const script = fileURLToPath(
	new URL("./transcodeAudioResourceFileFx.test/process.mjs", import.meta.url),
);
let root: string;
let children: Array<ChildProcessSpawner.ChildProcessHandle>;
let commands: Array<ChildProcess.StandardCommand>;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-ffmpeg-test-"));
	children = [];
	commands = [];
});
afterEach(async () => {
	for (const child of children) {
		if (await Effect.runPromise(child.isRunning))
			await Effect.runPromise(
				child.kill({
					forceKillAfter: "500 millis",
				}),
			);
	}
	await rm(root, {
		recursive: true,
		force: true,
	});
});

const isAlive = (pid: number) => {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
};
const eventsPath = () => join(root, "events.jsonl");
const withNativeProcessFx = <Value, Error>(
	effect: Effect.Effect<Value, Error, ChildProcessSpawner.ChildProcessSpawner>,
	mode: string,
) =>
	Effect.gen(function* () {
		const native = yield* ChildProcessSpawner.ChildProcessSpawner;
		const probe = ChildProcessSpawner.make((command) => {
			if (command._tag !== "StandardCommand") throw new Error("Unexpected FFmpeg pipeline.");
			commands.push(command);
			return native
				.spawn(
					ChildProcess.make(
						mode === "unavailable"
							? join(root, "missing-executable")
							: process.execPath,
						[
							script,
							mode,
							eventsPath(),
							...command.args,
						],
						command.options,
					),
				)
				.pipe(
					Effect.tap((handle) =>
						Effect.sync(() => {
							children.push(handle);
						}),
					),
				);
		});
		return yield* effect.pipe(
			Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, probe),
		);
	}).pipe(Effect.provide(NodeServices.layer));

const transcodeFx = (skipWithoutEdgeTrim = false) =>
	transcodeAudioResourceFileFx({
		skipWithoutEdgeTrim,
		source: join(root, "source.wav"),
		target: join(root, "result.ogg"),
	});
const waitForPhase = async (phase: string) =>
	vi.waitFor(async () => {
		const text = await readFile(eventsPath(), "utf8");
		expect(text).toContain(`"phase":"${phase}"`);
	});

describe("FFmpeg operation lifetime", () => {
	it.each([
		"analysis",
		"conversion",
	])("joins interrupted %s before caller cleanup", async (phase) => {
		let cleanupObserved = false;
		const fiber = Effect.runFork(
			withNativeProcessFx(
				transcodeFx().pipe(
					Effect.ensuring(
						Effect.sync(() => {
							cleanupObserved = children.every((child) => !isAlive(child.pid));
						}),
					),
				),
				`wait-${phase}`,
			),
		);
		await waitForPhase(phase);
		await Effect.runPromise(Fiber.interrupt(fiber));
		expect(cleanupObserved).toBe(true);
		expect(children.every((child) => !isAlive(child.pid))).toBe(true);
		expect(commands).toHaveLength(phase === "analysis" ? 1 : 2);
		expect(existsSync(join(root, "result.ogg"))).toBe(false);
		expect(await readFile(eventsPath(), "utf8")).not.toContain('"late"');
	});

	it("settles an overflowing persistent child even inside an admitted GUI write", async () => {
		const failure = await Effect.runPromise(
			withNativeProcessFx(
				transcodeFx().pipe(Effect.uninterruptible, Effect.flip),
				"overflow",
			),
		);
		expect(failure.message).toBe("FFmpeg could not process this audio file.");
		expect(children.every((child) => !isAlive(child.pid))).toBe(true);
		expect(commands).toHaveLength(1);
	}, 10000);

	it("joins conversion before the production importer removes its temporary output", async () => {
		const harness = await createProjectTestHarness("serakki-ffmpeg-import-");
		try {
			const repository = await harness.openRepository();
			const project = await harness.createProject(repository);
			const source = join(root, "source.wav");
			await writeFile(source, "noncanonical audio");
			const fiber = Effect.runFork(
				withNativeProcessFx(
					importEditorSelectedResourceFilesFx({
						files: [
							{
								name: "source.wav",
								path: source,
							},
						],
						projectId: project.projectId,
						repository,
						type: "sfx",
					}),
					"wait-conversion",
				),
			);
			await waitForPhase("conversion");
			const target = commands.at(-1)?.args.at(-1);
			if (target === undefined) throw new Error("Missing conversion target.");
			expect(existsSync(dirname(target))).toBe(true);
			await Effect.runPromise(Fiber.interrupt(fiber));
			expect(children.every((child) => !isAlive(child.pid))).toBe(true);
			expect(existsSync(dirname(target))).toBe(false);
			if (process.platform !== "win32")
				expect(await readFile(eventsPath(), "utf8")).toContain('"temporaryExists":true');
			expect(
				(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision,
			).toBe(project.revision);
		} finally {
			await harness.close();
		}
	});

	it("retains edge trimming and the canonical conversion arguments", async () => {
		expect(await Effect.runPromise(withNativeProcessFx(transcodeFx(), "trim"))).toBe(true);
		expect(await readFile(join(root, "result.ogg"), "utf8")).toBe("converted audio");
		const conversion = commands[1];
		expect(conversion.args).toContain("atrim=start=0.380000:end=9.020000,asetpts=PTS-STARTPTS");
		expect(conversion.args.slice(-7)).toEqual([
			"-c:a",
			"libopus",
			"-ar",
			"48000",
			"-f",
			"ogg",
			join(root, "result.ogg"),
		]);
		expect(conversion.args).toContain("-map_metadata");
	});

	it("skips a canonical source with no silent edges without launching conversion", async () => {
		expect(await Effect.runPromise(withNativeProcessFx(transcodeFx(true), "no-silence"))).toBe(
			false,
		);
		expect(commands).toHaveLength(1);
		expect(existsSync(join(root, "result.ogg"))).toBe(false);
	});

	it.each([
		"analysis",
		"conversion",
	])("retains failed %s diagnostics", async (phase) => {
		const error = await Effect.runPromise(
			withNativeProcessFx(transcodeFx().pipe(Effect.flip), `fail-${phase}`),
		);
		expect(error.message).toBe("FFmpeg could not process this audio file.");
		expect(error.cause).toMatchObject({
			cause: {
				exitCode: 13,
				stderr: "synthetic processing failure\n",
			},
		});
	});

	it("distinguishes a missing executable from a processing failure", async () => {
		const error = await Effect.runPromise(
			withNativeProcessFx(transcodeFx().pipe(Effect.flip), "unavailable"),
		);
		expect(error.message).toBe("FFmpeg is unavailable in PATH.");
		expect(commands).toHaveLength(1);
	});
});
