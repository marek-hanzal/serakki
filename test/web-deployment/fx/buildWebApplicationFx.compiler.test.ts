import { resolve } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Deferred, Effect, Exit, Fiber, PlatformError, Sink, Stream } from "effect";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";
import type * as ChildProcess from "effect/process/ChildProcess";
import { expect, it, vi } from "vitest";
import { buildWebApplicationFx } from "~/web-deployment/fx/buildWebApplicationFx";

const io = vi.hoisted(() => ({
	appendFile: vi.fn(),
}));
vi.mock("node:fs/promises", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("node:fs/promises")>()),
	mkdir: async () => undefined,
	writeFile: async () => undefined,
	rm: async () => undefined,
	appendFile: io.appendFile,
}));
vi.mock("~/hosted-publication/fx/prepareHostedPublicationFx", async () => {
	const { Effect } = await import("effect");
	return {
		prepareHostedPublicationFx: () => Effect.void,
	};
});
vi.mock("~/site-build/fx/prepareWebsiteFx", async () => {
	const { Effect } = await import("effect");
	return {
		prepareWebsiteFx: () => Effect.void,
	};
});

for (const mode of [
	"cancel",
	"process failure",
] as const) {
	it(`joins compiler log writes and child cleanup on ${mode}, retaining all failure reasons`, async () => {
		const entered = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const finished = Promise.withResolvers<void>();
		const events: string[] = [];
		const appendFailure = new Error("Late compiler log failure.");
		const processFailure = PlatformError.systemError({
			_tag: "Unknown",
			module: "ChildProcess",
			method: "exitCode",
		});
		const defect = new Error("Compiler exit defect.");
		const childExit = Effect.runSync(
			Deferred.make<ChildProcessSpawner.ExitCode, PlatformError.PlatformError>(),
		);
		io.appendFile.mockImplementation(async () => {
			events.push("append accepted");
			entered.resolve();
			try {
				await release.promise;
				events.push("append settled");
				if (mode === "process failure") throw appendFailure;
			} finally {
				finished.resolve();
			}
		});
		const handle = ChildProcessSpawner.makeHandle({
			pid: ChildProcessSpawner.ProcessId(100),
			exitCode: Deferred.await(childExit),
			isRunning: Effect.succeed(true),
			kill: () => Effect.void,
			stdin: Sink.drain,
			stdout: Stream.empty,
			stderr: Stream.empty,
			all: Stream.make(
				new TextEncoder().encode("first output\n"),
				new TextEncoder().encode("later output\n"),
			),
			getInputFd: () => Sink.drain,
			getOutputFd: () => Stream.empty,
			unref: Effect.succeed(Effect.void),
		});
		const commands: ChildProcess.Command[] = [];
		const spawner = ChildProcessSpawner.make((command) =>
			Effect.acquireRelease(
				Effect.sync(() => {
					commands.push(command);
					events.push("child acquired");
					return handle;
				}),
				() =>
					Effect.sync(() => {
						events.push("child released");
					}),
			),
		);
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
			}).pipe(
				Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
				Effect.provide(NodeServices.layer),
			),
		);
		try {
			await entered.promise;
			const cancellation =
				mode === "cancel"
					? Effect.runPromise(Fiber.interruptAs(fiber, 887))
					: Effect.runPromise(
							Deferred.failCause(
								childExit,
								Cause.combine(
									Cause.fail(processFailure),
									Cause.combine(Cause.die(defect), Cause.interrupt(886)),
								),
							),
						);
			await setImmediate();
			expect(fiber.pollUnsafe()).toBeUndefined();
			expect(events).not.toContain("child released");
			release.resolve();
			await cancellation;
			const exit = await Effect.runPromise(Fiber.await(fiber));
			if (!Exit.isFailure(exit)) throw new Error("Interrupted compiler succeeded.");
			if (mode === "process failure") {
				const failures = exit.cause.reasons.filter(Cause.isFailReason);
				expect(failures).toHaveLength(2);
				expect(failures.some(({ error }) => error === processFailure)).toBe(true);
				const append = failures.find(({ error }) => Cause.isUnknownError(error))?.error;
				if (!Cause.isUnknownError(append)) throw new Error("Missing native log failure.");
				expect(append.cause).toBe(appendFailure);
				expect(
					exit.cause.reasons.filter(Cause.isDieReason).map(({ defect }) => defect),
				).toEqual([
					defect,
				]);
			} else expect(Cause.hasInterruptsOnly(exit.cause)).toBe(true);
			expect(
				exit.cause.reasons.some(
					(reason) =>
						Cause.isInterruptReason(reason) &&
						reason.fiberId === (mode === "cancel" ? 887 : 886),
				),
			).toBe(true);
			expect(events).toEqual([
				"child acquired",
				"append accepted",
				"append settled",
				"child released",
			]);
			expect(commands).toHaveLength(1);
			expect(commands[0]).toMatchObject({
				options: {
					detached: false,
					stdin: "ignore",
					forceKillAfter: "2 seconds",
				},
			});
			expect(io.appendFile).toHaveBeenCalledExactlyOnceWith(
				resolve(".out/web/dev/build.log"),
				"first output\n",
			);
		} finally {
			release.resolve();
			await Effect.runPromise(Fiber.interrupt(fiber));
			await finished.promise;
		}
	});
}
