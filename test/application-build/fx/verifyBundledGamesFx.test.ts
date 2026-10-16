import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { cp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stageBundledGamesFx } from "~/application-build/fx/stageBundledGamesFx";
import { verifyBundledGamesFx } from "~/application-build/fx/verifyBundledGamesFx";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";

let harness: ProjectTestHarness;
let output: string;
beforeEach(async () => {
	harness = await createProjectTestHarness("packaging-admission-");
	output = join(harness.temporaryDirectory, "bundle");
});
afterEach(async () => harness.close());

const prepareFn = async (withAdditional = false) => {
	const sources = [];
	for (const id of withAdditional
		? [
				"default-game",
				"extra",
			]
		: [
				"default-game",
			]) {
		const input = await harness.createExternalProject(id);
		const built = await Effect.runPromise(
			buildGameDirectoryFx({
				input,
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		sources.push(built.build);
	}
	await Effect.runPromise(
		stageBundledGamesFx({
			source: sources[0]!,
			additional: sources.slice(1),
			runtime: "game",
			outputDirectory: output,
		}).pipe(Effect.provide(NodeServices.layer)),
	);
};
const verifyFn = (runtime: "game" | "mini" = "game") =>
	Effect.runPromise(
		verifyBundledGamesFx({
			input: output,
			runtime,
		}).pipe(Effect.provide(NodeServices.layer)),
	);

describe("prepared game bundle admission before packaging", () => {
	it("verifies a default and additional game without changing their exact bytes", async () => {
		await prepareFn(true);
		const files = [
			"default/pack.json",
			"default/item-water.avif",
			"additional/extra/pack.json",
		];
		const before = await Promise.all(files.map((file) => readFile(join(output, file))));
		await verifyFn();
		expect(await Promise.all(files.map((file) => readFile(join(output, file))))).toEqual(
			before,
		);
	});
	it("rejects media changed after staging and preserves the prepared input for diagnosis", async () => {
		await prepareFn();
		const source = join(output, "default/item-water.avif");
		await writeFile(source, "changed after staging");
		await expect(verifyFn()).rejects.toThrow("differs from its pack");
		expect(await readFile(source, "utf8")).toBe("changed after staging");
	});
	it("rejects duplicate package identities already present in the prepared tree", async () => {
		await prepareFn(true);
		await rm(join(output, "additional/extra"), {
			recursive: true,
		});
		await cp(join(output, "default"), join(output, "additional/default-game"), {
			recursive: true,
		});
		await expect(verifyFn()).rejects.toThrow("Duplicate bundled package ID");
	});
	it("rejects an additional slot whose name no longer identifies its pack", async () => {
		await prepareFn(true);
		await rename(join(output, "additional/extra"), join(output, "additional/wrong-slot"));
		await expect(verifyFn()).rejects.toThrow("does not match package ID");
	});
	it("rejects Game runtime content when packaging Mini", async () => {
		await prepareFn();
		const file = join(output, "default/pack.json");
		const pack = JSON.parse(await readFile(file, "utf8"));
		pack.config.meta.runtime = "game";
		await writeFile(file, JSON.stringify(pack));
		await expect(verifyFn("mini")).rejects.toThrow();
	});
	it("rejects additional games in a Mini distribution", async () => {
		await prepareFn(true);
		await expect(verifyFn("mini")).rejects.toThrow("only its default game");
	});
	it.each([
		"stale.json",
		"default/stale.json",
	])("rejects unexpected prepared files at %s", async (file) => {
		await prepareFn();
		await writeFile(join(output, file), "unadmitted bytes");
		await expect(verifyFn()).rejects.toThrow();
	});
	it("rejects a bundle without a default slot without repairing or deleting it", async () => {
		await prepareFn();
		await rename(join(output, "default"), join(output, "orphan"));
		await expect(verifyFn()).rejects.toThrow("Expected a default game");
		expect(await readdir(output)).toEqual([
			"orphan",
		]);
	});
});
