import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { writeRepositoryVersionFx } from "~/serakki-utils/fx/writeRepositoryVersionFx";

let repository = "";
const packageVersion = "0.9.0-dev.1";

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

describe("repository version maintenance", () => {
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
	])("rejects malformed or inconsistent lock data before modifying the project", async (lock) => {
		const original = JSON.stringify({
			serakki: "0.8.0",
			revision: 17,
		});
		await writeFile(join(repository, "project.json"), original);
		await writeFile(join(repository, "package-lock.json"), lock);

		await expect(
			Effect.runPromise(
				writeRepositoryVersionFx({
					repository,
					project: "project.json",
				}).pipe(Effect.provide(NodeServices.layer)),
			),
		).rejects.toThrow();

		expect(await readFile(join(repository, "project.json"), "utf8")).toBe(original);
		expect(await readdir(repository)).not.toContain("project.json.version.pending");
	});

	it("updates only writer provenance while preserving revision and existing project fields", async () => {
		const original = {
			serakki: "0.8.0",
			revision: 17,
			authored: {
				retained: true,
			},
		};
		await writeFile(join(repository, "project.json"), JSON.stringify(original));

		await Effect.runPromise(
			writeRepositoryVersionFx({
				repository,
				project: "project.json",
			}).pipe(Effect.provide(NodeServices.layer)),
		);

		expect(JSON.parse(await readFile(join(repository, "project.json"), "utf8"))).toEqual({
			...original,
			serakki: packageVersion,
		});
		expect(await readdir(repository)).not.toContain("project.json.version.pending");
	});

	it("verifies sparse release checkouts without attempting to read a game project", async () => {
		await Effect.runPromise(
			writeRepositoryVersionFx({
				repository,
			}).pipe(Effect.provide(NodeServices.layer)),
		);

		expect((await readdir(repository)).sort()).toEqual([
			"package-lock.json",
			"package.json",
		]);
	});
});
