import { dirname, join, resolve } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber, FileSystem } from "effect";
import { expect, it, vi } from "vitest";
import { match } from "ts-pattern";
import { prepareWebsiteFx } from "~/site-build/fx/prepareWebsiteFx";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

const io = vi.hoisted(() => ({
	mkdir: vi.fn(),
	copyFile: vi.fn(),
	readFx: vi.fn(),
	noticesFx: vi.fn(),
}));
vi.mock("node:fs/promises", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("node:fs/promises")>()),
	rm: async () => undefined,
	cp: async () => undefined,
	mkdir: io.mkdir,
	copyFile: io.copyFile,
}));
vi.mock("~/game-directory/fx/readGameDirectoryFx", () => ({
	readGameDirectoryFx: io.readFx,
}));
vi.mock("~/application-build/fx/writeThirdPartyNoticesFx", () => ({
	writeThirdPartyNoticesFx: io.noticesFx,
}));

for (const { phase, trigger } of [
	{
		phase: "desktop",
		trigger: "failure",
	},
	{
		phase: "desktop",
		trigger: "cancel",
	},
	{
		phase: "legal",
		trigger: "failure",
	},
	{
		phase: "legal",
		trigger: "cancel",
	},
	{
		phase: "legal mkdir",
		trigger: "cancel",
	},
] as const) {
	it(`settles every accepted ${phase} operation and retains late failures after ${trigger}`, async () => {
		vi.stubEnv("SERAKKI_HOST", "local");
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
		io.noticesFx.mockReturnValue(Effect.die("Unexpected post-copy admission."));
		const entered = Promise.withResolvers<void>();
		const gates: {
			releaseFn: () => void;
			done: Promise<void>;
		}[] = [];
		const errors = [
			new Error("First native copy failed."),
			new Error("Last native copy failed."),
		];
		const accepted: string[] = [];
		const settled: string[] = [];
		const count = {
			desktop: 3,
			legal: 4,
			"legal mkdir": 1,
		}[phase];
		const holdFn = async (group: string, identity: string) => {
			accepted.push(group);
			if (group !== phase) return;
			const index = gates.length;
			const release = Promise.withResolvers<void>();
			const done = Promise.withResolvers<void>();
			gates.push({
				releaseFn: () => release.resolve(),
				done: done.promise,
			});
			if (gates.length === count) entered.resolve();
			try {
				await release.promise;
				settled.push(identity);
				if (phase !== "legal mkdir" && index === 0) throw errors[0];
				if (phase !== "legal mkdir" && index === count - 1) throw errors[1];
			} finally {
				done.resolve();
			}
		};
		const legalRoot = resolve(".out/website-playground/public/legal");
		io.mkdir.mockImplementation((target) =>
			target === legalRoot ? holdFn("legal mkdir", target) : Promise.resolve(),
		);
		io.copyFile.mockImplementation((from, to) =>
			holdFn(dirname(to) === legalRoot ? "legal" : "desktop", from),
		);
		const prepared = resolve("game/serakki-web/build");
		const fiber = Effect.runFork(
			prepareWebsiteFx(prepared).pipe(Effect.provide(NodeServices.layer)),
		);
		try {
			await entered.promise;
			let cancellation: Promise<void> | undefined;
			if (trigger === "cancel")
				cancellation = Effect.runPromise(Fiber.interruptAs(fiber, 887));
			else {
				const first = gates[0];
				if (first === undefined) throw new Error("Missing admitted first copy.");
				first.releaseFn();
				await first.done;
			}
			await setImmediate();
			expect(fiber.pollUnsafe()).toBeUndefined();
			expect(settled).toHaveLength(trigger === "failure" ? 1 : 0);
			for (const gate of gates) gate.releaseFn();
			await cancellation;
			const exit = await Effect.runPromise(Fiber.await(fiber));
			if (!Exit.isFailure(exit)) throw new Error("Rejected website copies succeeded.");
			if (phase === "legal mkdir") expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			else {
				const failures = exit.cause.reasons
					.filter(Cause.isFailReason)
					.map(({ error }) => error);
				expect(failures).toHaveLength(2);
				for (const error of errors) expect(failures).toContain(error);
			}
			if (trigger === "cancel")
				expect(
					exit.cause.reasons.some(
						(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 887,
					),
				).toBe(true);
			expect(settled).toHaveLength(count);
			expect(accepted).toEqual(
				match(phase)
					.with("desktop", () => [
						"desktop",
						"desktop",
						"desktop",
					])
					.with("legal mkdir", () => [
						"desktop",
						"desktop",
						"desktop",
						"legal mkdir",
					])
					.with("legal", () => [
						"desktop",
						"desktop",
						"desktop",
						"legal mkdir",
						"legal",
						"legal",
						"legal",
						"legal",
					])
					.exhaustive(),
			);
			expect(io.noticesFx).not.toHaveBeenCalled();
			expect(io.readFx).toHaveBeenCalledExactlyOnceWith({
				input: prepared,
			});
		} finally {
			for (const gate of gates) gate.releaseFn();
			await Effect.runPromise(Fiber.interrupt(fiber));
			await Promise.all(gates.map((gate) => gate.done));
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
