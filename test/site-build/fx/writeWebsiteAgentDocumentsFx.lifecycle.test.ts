import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { Cause, Effect, Exit, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import { writeWebsiteAgentDocumentsFx } from "~/site-build/fx/writeWebsiteAgentDocumentsFx";

const io = vi.hoisted(() => ({
	mkdir: vi.fn(),
	writeFile: vi.fn(),
}));
vi.mock("node:fs/promises", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("node:fs/promises")>()),
	mkdir: io.mkdir,
	writeFile: io.writeFile,
}));

for (const { phase, trigger } of [
	{
		phase: "mkdir",
		trigger: "cancel",
	},
	{
		phase: "write",
		trigger: "failure",
	},
	{
		phase: "write",
		trigger: "cancel",
	},
] as const) {
	it(`joins accepted document ${phase} work and retains late failures after ${trigger}`, async () => {
		const root = "/website-documents";
		const errors = [
			new Error("First native operation failed."),
			new Error("Last native write failed."),
		];
		const entered = Promise.withResolvers<void>();
		const gates: {
			releaseFn: () => void;
			done: Promise<void>;
		}[] = [];
		const count = phase === "mkdir" ? 1 : 3;
		const accepted: string[] = [];
		const settled: string[] = [];
		const operationFn = async (step: string, target: string) => {
			accepted.push(step);
			if (step !== phase) return;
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
				settled.push(target);
				if (index === 0) throw errors[0];
				if (phase === "write" && index === count - 1) throw errors[1];
			} finally {
				done.resolve();
			}
		};
		io.mkdir.mockImplementation((target) => operationFn("mkdir", target));
		io.writeFile.mockImplementation((target) => operationFn("write", target));
		const fiber = Effect.runFork(writeWebsiteAgentDocumentsFx(root));
		try {
			await entered.promise;
			let cancellation: Promise<void> | undefined;
			if (trigger === "cancel")
				cancellation = Effect.runPromise(Fiber.interruptAs(fiber, 887));
			else {
				const first = gates[0];
				if (first === undefined) throw new Error("Missing first admitted document write.");
				first.releaseFn();
				await first.done;
			}
			await setImmediate();
			expect(fiber.pollUnsafe()).toBeUndefined();
			expect(settled).toHaveLength(trigger === "failure" ? 1 : 0);
			for (const gate of gates) gate.releaseFn();
			await cancellation;
			const exit = await Effect.runPromise(Fiber.await(fiber));
			if (!Exit.isFailure(exit)) throw new Error("Rejected document generation succeeded.");
			const failures = exit.cause.reasons
				.filter(Cause.isFailReason)
				.map(({ error }) => error);
			expect(failures).toHaveLength(phase === "mkdir" ? 1 : 2);
			expect(failures).toContain(errors[0]);
			if (phase === "write") expect(failures).toContain(errors[1]);
			if (trigger === "cancel")
				expect(
					exit.cause.reasons.some(
						(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 887,
					),
				).toBe(true);
			expect(settled).toHaveLength(count);
			expect(io.mkdir).toHaveBeenCalledExactlyOnceWith(root, {
				recursive: true,
			});
			if (phase === "mkdir") {
				expect(io.writeFile).not.toHaveBeenCalled();
				expect(accepted).toEqual([
					"mkdir",
				]);
			} else {
				expect(accepted).toEqual([
					"mkdir",
					"write",
					"write",
					"write",
				]);
				expect(new Set(settled)).toEqual(
					new Set(
						[
							"llms.txt",
							"index.md",
							"llms-full.txt",
						].map((name) => join(root, name)),
					),
				);
			}
		} finally {
			for (const gate of gates) gate.releaseFn();
			await Effect.runPromise(Fiber.interrupt(fiber));
			await Promise.all(gates.map((gate) => gate.done));
			await setImmediate();
		}
	});
}
