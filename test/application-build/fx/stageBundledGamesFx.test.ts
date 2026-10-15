import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { stageBundledGamesFx } from "~/application-build/fx/stageBundledGamesFx";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";

let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("bundled-games-");
});
afterEach(async () => harness.close());
const buildFn = (input: string) =>
	Effect.runPromise(
		buildGameDirectoryFx({
			input,
		}).pipe(Effect.provide(NodeServices.layer)),
	).then((result) => result.build);
const stageFn = (
	source: string,
	additional: ReadonlyArray<string> = [],
	runtime: "game" | "mini" = "game",
) =>
	Effect.runPromise(
		stageBundledGamesFx({
			source,
			additional,
			runtime,
			outputDirectory: join(harness.temporaryDirectory, "staging"),
		}).pipe(Effect.provide(NodeServices.layer)),
	);

describe("bundled game directory publication", () => {
	it("stages the default and exact additional identities independently of source folder names", async () => {
		const source = await buildFn(await harness.createExternalProject("default-game"));
		const additional = await buildFn(await harness.createExternalProject("Creative-Board"));
		const output = join(harness.temporaryDirectory, "staging");
		await mkdir(output);
		await writeFile(join(output, "stale.json"), "stale");
		expect(
			await stageFn(source, [
				additional,
			]),
		).toBe(join(output, "default"));
		expect((await readdir(output)).sort()).toEqual([
			"additional",
			"default",
		]);
		for (const [input, target] of [
			[
				source,
				"default",
			],
			[
				additional,
				`additional/${encodeGameProjectFileStemFn("Creative-Board")}`,
			],
		]) {
			expect(await readFile(join(output, target, "pack.json"))).toEqual(
				await readFile(join(input, "pack.json")),
			);
			expect(await readFile(join(output, target, "item-water.avif"))).toEqual(
				await readFile(join(input, "item-water.avif")),
			);
		}
	});
	it("clears the whole distribution when an additional game duplicates the default identity", async () => {
		const source = await buildFn(await harness.createExternalProject("same-id"));
		const additional = await buildFn(await harness.createExternalProject("same-id"));
		await expect(
			stageFn(source, [
				additional,
			]),
		).rejects.toThrow("Duplicate bundled package ID");
		expect(await readdir(join(harness.temporaryDirectory, "staging"))).toEqual([]);
	});
	it("rejects Game content from a Mini distribution and leaves no default or pending output", async () => {
		const source = await buildFn(await harness.createExternalProject("game-only"));
		const gamePath = join(source, "pack.json");
		const game = JSON.parse(await readFile(gamePath, "utf8"));
		game.config.meta.runtime = "game";
		await writeFile(gamePath, JSON.stringify(game));
		await expect(stageFn(source, [], "mini")).rejects.toBeDefined();
		expect(await readdir(join(harness.temporaryDirectory, "staging"))).toEqual([]);
	});
	it("clears a previously staged distribution when a source is missing", async () => {
		const source = await buildFn(await harness.createExternalProject("valid-game"));
		await stageFn(source);
		await expect(stageFn(join(harness.temporaryDirectory, "missing"))).rejects.toBeDefined();
		expect(await readdir(join(harness.temporaryDirectory, "staging"))).toEqual([]);
	});
});
