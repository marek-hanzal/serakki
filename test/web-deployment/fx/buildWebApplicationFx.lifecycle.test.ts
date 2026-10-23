import { resolve } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber } from "effect";
import { expect, it, vi } from "vitest";
import { buildWebApplicationFx } from "~/web-deployment/fx/buildWebApplicationFx";

const io = vi.hoisted(() => ({
	mkdir: vi.fn(),
	writeFile: vi.fn(),
	rm: vi.fn(),
	prepareFx: vi.fn(),
}));
vi.mock("node:fs/promises", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("node:fs/promises")>()),
	mkdir: io.mkdir,
	writeFile: io.writeFile,
	rm: io.rm,
}));
vi.mock("~/hosted-publication/fx/prepareHostedPublicationFx", () => ({
	prepareHostedPublicationFx: io.prepareFx,
}));

for (const { phase, reject } of [
	{
		phase: "mkdir",
		reject: false,
	},
	{
		phase: "log",
		reject: false,
	},
	{
		phase: "reset",
		reject: false,
	},
	{
		phase: "reset",
		reject: true,
	},
] as const) {
	it(`joins accepted web build ${phase}${reject ? " failure" : ""} without admitting later mutations after cancellation`, async () => {
		const entered = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const finished = Promise.withResolvers<void>();
		const nativeFailure = new Error("Late application output reset failure.");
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
		io.mkdir.mockImplementation(() => operationFn("mkdir"));
		io.writeFile.mockImplementation(() => operationFn("log"));
		io.rm.mockImplementation(() => operationFn("reset"));
		io.prepareFx.mockReturnValue(Effect.die("Unexpected publication admission."));
		const fiber = Effect.runFork(
			buildWebApplicationFx({
				environment: "dev",
				mode: "game",
				sources: [
					{
						input: "synthetic-project",
						channel: "public",
					},
				],
				origins: {
					site: "https://site.example.test",
					cdn: "https://cdn.example.test",
					public: "https://public.example.test",
					premium: "https://premium.example.test",
					community: "https://community.example.test",
				},
			}).pipe(Effect.provide(NodeServices.layer)),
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
			if (!Exit.isFailure(exit)) throw new Error("Interrupted build succeeded.");
			expect(
				exit.cause.reasons.some(
					(reason) => Cause.isInterruptReason(reason) && reason.fiberId === 887,
				),
			).toBe(true);
			if (reject) {
				const failures = exit.cause.reasons.filter(Cause.isFailReason);
				expect(failures).toHaveLength(1);
				const failure = failures[0]?.error;
				if (!Cause.isUnknownError(failure))
					throw new Error("Missing native promise failure.");
				expect(failure.cause).toBe(nativeFailure);
			} else expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			const steps = [
				"mkdir",
				"log",
				"reset",
			];
			expect(events).toEqual([
				...steps.slice(0, steps.indexOf(phase) + 1),
				"native settled",
			]);
			expect(io.mkdir).toHaveBeenCalledWith(resolve(".out/web/dev"), {
				recursive: true,
			});
			if (phase !== "mkdir")
				expect(io.writeFile).toHaveBeenCalledWith(resolve(".out/web/dev/build.log"), "");
			if (phase === "reset")
				expect(io.rm).toHaveBeenCalledWith(resolve(".out/web-build"), {
					recursive: true,
					force: true,
				});
			expect(io.prepareFx).not.toHaveBeenCalled();
		} finally {
			release.resolve();
			await Effect.runPromise(Fiber.interrupt(fiber));
			await finished.promise;
			// Drain accepted Promise continuations before the next scenario replaces the mocks.
			await setImmediate();
		}
	});
}
