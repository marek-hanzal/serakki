import { Effect, FileSystem } from "effect";

import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import type { ProjectPaths } from "../ProjectPaths";
import { addGitignoreRulesFn } from "../fn/addGitignoreRulesFn";
import { assertProjectFileFx } from "./assertProjectFileFx";

const encoder = new TextEncoder();

/** Preserves the user file while excluding disposable builds, media cache and the project lock. */
export const ensureProjectGitignoreFx = Effect.fn("ensureProjectGitignoreFx")(function* (
	paths: ProjectPaths,
) {
	const fileSystem = yield* FileSystem.FileSystem;
	const filesystemWrite = yield* createFilesystemWriteFx();
	yield* filesystemWrite.withLockFx(
		paths.lockFile,
		Effect.gen(function* () {
			const exists = yield* assertProjectFileFx(fileSystem, paths.gitignoreFile);
			const source = exists ? yield* fileSystem.readFileString(paths.gitignoreFile) : "";
			const next = addGitignoreRulesFn(source);
			if (next === source) return;
			yield* filesystemWrite.replaceFileFx({
				lock: paths.lockFile,
				target: paths.gitignoreFile,
				bytes: encoder.encode(next),
			});
		}),
	);
});
