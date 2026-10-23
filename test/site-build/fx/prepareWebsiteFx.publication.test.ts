import { join, resolve } from "node:path";
import { setImmediate } from "node:timers/promises";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber, FileSystem } from "effect";
import { expect, it, vi } from "vitest";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { prepareWebsiteFx } from "~/site-build/fx/prepareWebsiteFx";
import { WebsiteImagesSchema } from "~/site-playground/schema/WebsiteImagesSchema";
import { WebsitePlaygroundSchema } from "~/site-playground/schema/WebsitePlaygroundSchema";
import { testGameDirectoryConfig } from "~test/game-directory-support/fx/testGameDirectoryConfig";
import { writeTestGameDirectoryFx } from "~test/game-directory-support/fx/writeTestGameDirectoryFx";

const io = vi.hoisted(() => ({
	cp: vi.fn(),
	writeFile: vi.fn(),
	readFx: vi.fn(),
	hostedFx: vi.fn(),
}));
vi.mock("node:fs/promises", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("node:fs/promises")>()),
	rm: async () => undefined,
	mkdir: async () => undefined,
	copyFile: async () => undefined,
	cp: io.cp,
	writeFile: io.writeFile,
}));
vi.mock("~/game-directory/fx/readGameDirectoryFx", () => ({
	readGameDirectoryFx: io.readFx,
}));
vi.mock("~/hosted-publication/fx/writeHostedPackFx", () => ({
	writeHostedPackFx: io.hostedFx,
}));
vi.mock("~/application-build/fx/writeThirdPartyNoticesFx", () => ({
	writeThirdPartyNoticesFx: () => Effect.void,
}));
vi.mock("~/site-build/fx/writeWebsiteAgentDocumentsFx", () => ({
	writeWebsiteAgentDocumentsFx: () => Effect.void,
}));
vi.mock("~/site-build/fx/writeWebsiteMediaFx", () => ({
	writeWebsiteMediaFx: () => Effect.void,
}));

for (const { phase, reject } of [
	{
		phase: "pack copy",
		reject: false,
	},
	{
		phase: "pack copy",
		reject: true,
	},
	{
		phase: "metadata",
		reject: false,
	},
	{
		phase: "metadata",
		reject: true,
	},
] as const) {
	it(`joins accepted website ${phase}${reject ? " failure" : ""} before releasing a cancelled publication`, async () => {
		vi.stubEnv("SERAKKI_HOST", "cloud");
		vi.stubEnv("SERAKKI_PUBLIC_ORIGIN", undefined);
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
		const manifest = join(input, "pack.json");
		const pack = GamePackSchema.parse(
			JSON.parse(await Effect.runPromise(fs.readFileString(manifest))),
		);
		const sample = pack.resources[0];
		if (sample === undefined) throw new Error("Missing fixture media.");
		for (const role of WebsiteImagesSchema.keyType.options) {
			if (pack.resources.some((resource) => resource.title === role)) continue;
			const resource = {
				...sample,
				uid: role,
				title: role,
			};
			pack.resources.push(resource);
			await Effect.runPromise(
				fs.writeFileString(join(input, readGameResourcePathFn(resource)), "opaque media"),
			);
		}
		const source = JSON.stringify(pack);
		await Effect.runPromise(fs.writeFileString(manifest, source));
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
		const packUrl = "http://127.0.0.1:4173/__packs/site/test/pack.json";
		io.hostedFx.mockReturnValue(
			Effect.succeed({
				pack,
				hash: directory.contentHash,
				url: packUrl,
			}),
		);
		const entered = Promise.withResolvers<void>();
		const release = Promise.withResolvers<void>();
		const finished = Promise.withResolvers<void>();
		const nativeFailure = new Error("Accepted website publication failed late.");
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
		const outputRoot = resolve(".out/website-playground");
		io.cp.mockImplementation((_from, to) =>
			operationFn(to === join(outputRoot, "public/__packs") ? "pack copy" : "public copy"),
		);
		io.writeFile.mockImplementation(() => operationFn("metadata"));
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
			if (!Exit.isFailure(exit)) throw new Error("Cancelled publication succeeded.");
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
			expect(events).toEqual(
				phase === "pack copy"
					? [
							"public copy",
							"pack copy",
							"native settled",
						]
					: [
							"public copy",
							"pack copy",
							"metadata",
							"native settled",
						],
			);
			expect(io.cp).toHaveBeenLastCalledWith(
				join(outputRoot, "pack"),
				join(outputRoot, "public/__packs"),
				{
					recursive: true,
				},
			);
			if (phase === "pack copy") expect(io.writeFile).not.toHaveBeenCalled();
			else {
				const [target, body] = io.writeFile.mock.calls[0] ?? [];
				expect(target).toBe(join(outputRoot, "data.json"));
				const data = WebsitePlaygroundSchema.parse(JSON.parse(body));
				expect(data.packHash).toBe(directory.contentHash);
				expect(data.packUrl).toBe(packUrl);
			}
			expect(io.readFx).toHaveBeenCalledExactlyOnceWith({
				input: prepared,
			});
			expect(await Effect.runPromise(fs.readFileString(manifest))).toBe(source);
		} finally {
			release.resolve();
			await Effect.runPromise(Fiber.interrupt(fiber));
			await finished.promise;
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
