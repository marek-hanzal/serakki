import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem } from "effect";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { readSerapackFileFx } from "~electron/main/serapack/readSerapackFileFx";
import {
	createTestSerapack,
	testSerapackConfig,
} from "~test/serapack-support/fx/createTestSerapack";
import {
	createCatalog,
	readRoots,
	writePackage,
} from "./createFilesystemSerapackCatalogFx.test/fixture";

let root = "";
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-catalog-preview-"));
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("Serapack catalog preview admission", () => {
	it("projects the assigned Artwork icon without installing a game or changing metadata-only reads", async () => {
		const config = {
			...testSerapackConfig,
			resources: {
				...testSerapackConfig.resources,
				icon: "asset-water",
			},
		};
		const serapackPath = await writePackage({
			root: readRoots(root).user,
			packageId: config.meta.id,
			bytes: createTestSerapack(config),
		});
		const fileSystem = await Effect.runPromise(
			FileSystem.FileSystem.pipe(Effect.provide(NodeServices.layer)),
		);
		const metadata = await Effect.runPromise(
			readSerapackFileFx({
				serapackPath,
				fileSystem,
				source: "user",
			}),
		);
		expect(metadata?.iconUrl).toBeUndefined();
		const catalog = await createCatalog(root);
		const listed = await Effect.runPromise(catalog.listFx);
		expect(listed[0]?.packageId).toBe(config.meta.id);
		expect(listed[0]?.iconUrl).toMatch(/^data:image\/png;base64,/);
		await Effect.runPromise(catalog.closeFx);
	});
});
