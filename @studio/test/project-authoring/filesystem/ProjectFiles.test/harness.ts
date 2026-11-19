import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";

import { readProjectFilesFx } from "~studio/project-authoring/fx/readProjectFilesFx";
import { persistProjectFixtureFx } from "../support/persistProjectFixtureFx";

export const createProjectFilesHarness = async () => {
	const parent = await mkdtemp(join(tmpdir(), "serakki-studio-files-"));
	const root = join(parent, "project");

	return {
		root,
		read: () =>
			Effect.runPromise(readProjectFilesFx(root).pipe(Effect.provide(TestNodeServicesLayer))),
		write: (next: persistProjectFixtureFx.Files, previous?: persistProjectFixtureFx.Files) =>
			Effect.runPromise(
				persistProjectFixtureFx({
					root,
					previous,
					next,
				}).pipe(Effect.provide(TestNodeServicesLayer)),
			),
		close: () =>
			rm(parent, {
				force: true,
				recursive: true,
			}),
	};
};
