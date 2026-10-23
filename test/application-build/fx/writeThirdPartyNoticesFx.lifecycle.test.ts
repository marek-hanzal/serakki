import { join, resolve } from "node:path";
import { setImmediate } from "node:timers/promises";
import { Cause, Effect, Exit, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import { writeThirdPartyNoticesFx } from "~/application-build/fx/writeThirdPartyNoticesFx";

const io = vi.hoisted(() => ({
	readFile: vi.fn(),
	readdir: vi.fn(),
	writeFile: vi.fn(),
}));
vi.mock("node:fs/promises", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("node:fs/promises")>()),
	...io,
}));
const entryFn = (name: string, directory = false) => ({
	name,
	isDirectory: () => directory,
	isFile: () => !directory,
});

for (const { phase, trigger, reject } of [
	{
		phase: "batch",
		trigger: "cancel",
		reject: false,
	},
	{
		phase: "batch",
		trigger: "failure",
		reject: true,
	},
	{
		phase: "canonical",
		trigger: "cancel",
		reject: false,
	},
	{
		phase: "directory",
		trigger: "cancel",
		reject: false,
	},
	{
		phase: "write",
		trigger: "cancel",
		reject: false,
	},
	{
		phase: "write",
		trigger: "cancel",
		reject: true,
	},
] as const) {
	it(`retires notices ${phase} work after ${trigger}${phase === "write" && reject ? " and late write failure" : ""}`, async () => {
		const name = phase === "canonical" ? "datascript" : "probe";
		const packagePath = `node_modules/${name}`;
		const packageRoot = resolve(packagePath);
		const publicRoot = "/notices-public";
		const files = new Map([
			[
				"package-lock.json",
				JSON.stringify({
					packages: {
						[packagePath]: {},
					},
				}),
			],
			[
				"package.json",
				JSON.stringify({
					dependencies: {
						[name]: "*",
					},
				}),
			],
			[
				join(packageRoot, "package.json"),
				JSON.stringify({
					name,
					version: phase === "canonical" ? "1.8.1" : "1.0.0",
					license: "MIT",
				}),
			],
			[
				join(packageRoot, "LICENSE"),
				"License text",
			],
			[
				join(packageRoot, "NOTICE"),
				"Notice text",
			],
			[
				join(publicRoot, "licenses/DataScript-NOTICE.txt"),
				"Canonical notice",
			],
			[
				join(publicRoot, "licenses/DataScript-EPL-1.0.txt"),
				"Canonical license",
			],
		]);
		const targets = new Set(
			phase === "canonical"
				? [
						join(publicRoot, "licenses/DataScript-NOTICE.txt"),
						join(publicRoot, "licenses/DataScript-EPL-1.0.txt"),
					]
				: [
						join(packageRoot, "LICENSE"),
						join(packageRoot, "NOTICE"),
					],
		);
		const entered = Promise.withResolvers<void>();
		const gates: {
			signal?: AbortSignal;
			releaseFn: () => void;
			done: Promise<void>;
		}[] = [];
		const nativeFailure = new Error("Native license operation failed.");
		const holdFn = async (signal?: AbortSignal) => {
			const index = gates.length;
			const release = Promise.withResolvers<void>();
			const done = Promise.withResolvers<void>();
			gates.push({
				signal,
				releaseFn: () => release.resolve(),
				done: done.promise,
			});
			signal?.addEventListener("abort", () => release.resolve(), {
				once: true,
			});
			if (gates.length === (phase === "batch" || phase === "canonical" ? 2 : 1))
				entered.resolve();
			try {
				await release.promise;
				if (reject && index === 0) throw nativeFailure;
				if (signal?.aborted) throw new DOMException("Read aborted.", "AbortError");
			} finally {
				done.resolve();
			}
		};
		io.readFile.mockImplementation(
			async (
				path: string,
				options?:
					| string
					| {
							signal?: AbortSignal;
					  },
			) => {
				if ((phase === "batch" || phase === "canonical") && targets.has(path))
					await holdFn(typeof options === "object" ? options.signal : undefined);
				const text = files.get(path);
				if (text === undefined)
					throw Object.assign(new Error("Missing fixture file."), {
						code: "ENOENT",
					});
				return text;
			},
		);
		io.readdir.mockImplementation(async (path: string) => {
			if (phase === "directory" && path === packageRoot) {
				await holdFn();
				return [
					entryFn("nested", true),
					entryFn("LICENSE"),
				];
			}
			return phase === "canonical"
				? []
				: [
						entryFn("LICENSE"),
						entryFn("NOTICE"),
					];
		});
		io.writeFile.mockImplementation(() => (phase === "write" ? holdFn() : Promise.resolve()));
		const fiber = Effect.runFork(writeThirdPartyNoticesFx(publicRoot));
		try {
			await entered.promise;
			if (trigger === "failure") {
				const first = gates[0];
				if (first === undefined) throw new Error("Missing first admitted read.");
				first.releaseFn();
			} else {
				const cancellation = Effect.runPromise(Fiber.interruptAs(fiber, 887));
				await setImmediate();
				if (phase === "write") expect(fiber.pollUnsafe()).toBeUndefined();
				if (phase === "batch" || phase === "canonical")
					for (const gate of gates) expect(gate.signal?.aborted).toBe(true);
				if (phase === "directory" || phase === "write")
					for (const gate of gates) gate.releaseFn();
				await cancellation;
			}
			const exit = await Effect.runPromise(Fiber.await(fiber));
			if (!Exit.isFailure(exit)) throw new Error("Rejected notices generation succeeded.");
			if (reject) {
				const failures = exit.cause.reasons.filter(Cause.isFailReason);
				expect(failures).toHaveLength(1);
				expect(failures[0]?.error).toBe(nativeFailure);
			} else expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			if (trigger === "cancel")
				expect(
					exit.cause.reasons.some(
						(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 887,
					),
				).toBe(true);
			if (trigger === "failure") expect(gates[1]?.signal?.aborted).toBe(true);
			await Promise.all(gates.map((gate) => gate.done));
			await setImmediate();
			if (phase === "directory") {
				expect(io.readdir).toHaveBeenCalledTimes(1);
				expect(io.readFile).toHaveBeenCalledTimes(3);
			}
			if (phase === "write")
				expect(io.writeFile).toHaveBeenCalledExactlyOnceWith(
					join(publicRoot, "licenses/THIRD-PARTY-NOTICES.txt"),
					expect.any(String),
				);
			else expect(io.writeFile).not.toHaveBeenCalled();
		} finally {
			for (const gate of gates) gate.releaseFn();
			await Effect.runPromise(Fiber.interrupt(fiber));
			await Promise.all(gates.map((gate) => gate.done));
			await setImmediate();
		}
	});
}
