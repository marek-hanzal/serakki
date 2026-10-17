import * as NodeServices from "@effect/platform-node/NodeServices";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";

import { readProjectFilesFx } from "~/project-authoring/filesystem/fx/readProjectFilesFx";
import { persistProjectFixtureFx } from "../support/persistProjectFixtureFx";

export const createProjectFilesHarness = async () => {
	const parent = await mkdtemp(join(tmpdir(), "serakki-editor-files-"));
	const root = join(parent, "project");

	return {
		root,
		read: () =>
			Effect.runPromise(readProjectFilesFx(root).pipe(Effect.provide(NodeServices.layer))),
		write: (next: persistProjectFixtureFx.Files, previous?: persistProjectFixtureFx.Files) =>
			Effect.runPromise(
				persistProjectFixtureFx({
					root,
					previous,
					next,
				}).pipe(Effect.provide(NodeServices.layer)),
			),
		close: () =>
			rm(parent, {
				force: true,
				recursive: true,
			}),
	};
};
