import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { stampRepositoryProjectsFx } from "~/serakki-utils/fx/stampRepositoryProjectsFx";

let repository = "";
const packageVersion = "0.9.0-dev.1";

const snapshotFn = (serakki: string, revision: number) => ({
	serakki,
	revision,
	version: {
		major: 1,
		minor: 0,
	},
	config: editorTestPayload.config,
	resources: [
		{
			uid: "hero",
			type: "image",
			title: "Hero",
		},
	],
	notes: {},
});

beforeEach(async () => {
	repository = await mkdtemp(join(tmpdir(), "serakki-repository-version-"));
	await writeFile(
		join(repository, "package.json"),
		JSON.stringify({
			version: packageVersion,
		}),
	);
	await writeFile(
		join(repository, "package-lock.json"),
		JSON.stringify({
			version: packageVersion,
			packages: {
				"": {
					version: packageVersion,
				},
			},
		}),
	);
});

afterEach(async () => {
	await rm(repository, {
		force: true,
		recursive: true,
	});
});

describe("repository project writer stamping", () => {
	it.each([
		"{malformed lock",
		JSON.stringify({
			version: "0.8.0",
			packages: {
				"": {
					version: packageVersion,
				},
			},
		}),
		JSON.stringify({
			version: packageVersion,
			packages: {
				"": {
					version: "0.8.0",
				},
			},
		}),
	])("rejects malformed or inconsistent lock data before modifying projects", async (lock) => {
		const original = JSON.stringify(snapshotFn("0.8.0", 17));
		await writeFile(join(repository, "project.json"), original);
		await writeFile(join(repository, "package-lock.json"), lock);

		await expect(
			Effect.runPromise(
				stampRepositoryProjectsFx({
					repository,
					projects: [
						"project.json",
					],
				}).pipe(Effect.provide(NodeServices.layer)),
			),
		).rejects.toThrow();

		expect(await readFile(join(repository, "project.json"), "utf8")).toBe(original);
		expect(await readdir(repository)).not.toContain("project.json.version.pending");
	});

	it.each([
		"{malformed project",
		"[]",
	])("preflights every selected manifest before changing any writer stamp", async (malformed) => {
		const original = JSON.stringify(snapshotFn("0.8.0", 17));
		await writeFile(join(repository, "first.json"), original);
		await writeFile(join(repository, "second.json"), malformed);

		await expect(
			Effect.runPromise(
				stampRepositoryProjectsFx({
					repository,
					projects: [
						"first.json",
						"second.json",
					],
				}).pipe(Effect.provide(NodeServices.layer)),
			),
		).rejects.toThrow();

		expect(await readFile(join(repository, "first.json"), "utf8")).toBe(original);
		expect(await readFile(join(repository, "second.json"), "utf8")).toBe(malformed);
		expect(await readdir(repository)).not.toContain("first.json.version.pending");
	});

	it("updates only writer provenance across the batch and preserves already stamped bytes", async () => {
		const original = snapshotFn("0.8.0", 17);
		const alreadyStamped = JSON.stringify(snapshotFn(packageVersion, 23), undefined, 2);

		await writeFile(join(repository, "first.json"), JSON.stringify(original));
		await writeFile(join(repository, "second.json"), alreadyStamped);

		const stamp = stampRepositoryProjectsFx({
			repository,
			projects: [
				"first.json",
				"second.json",
			],
		}).pipe(Effect.provide(NodeServices.layer));
		await Effect.runPromise(stamp);

		const firstStamped = await readFile(join(repository, "first.json"), "utf8");
		expect(JSON.parse(firstStamped)).toEqual({
			...original,
			serakki: packageVersion,
		});
		expect(await readFile(join(repository, "second.json"), "utf8")).toBe(alreadyStamped);

		await Effect.runPromise(stamp);
		expect(await readFile(join(repository, "first.json"), "utf8")).toBe(firstStamped);
		expect(await readFile(join(repository, "second.json"), "utf8")).toBe(alreadyStamped);
		expect((await readdir(repository)).filter((file) => file.endsWith(".pending"))).toEqual([]);
	});

	it("rejects an invalid application version even when the npm files agree", async () => {
		await writeFile(join(repository, "package.json"), '{"version":"invalid"}');
		await writeFile(
			join(repository, "package-lock.json"),
			'{"version":"invalid","packages":{"":{"version":"invalid"}}}',
		);

		await expect(
			Effect.runPromise(
				stampRepositoryProjectsFx({
					repository,
					projects: [],
				}).pipe(Effect.provide(NodeServices.layer)),
			),
		).rejects.toThrow();
	});
});
