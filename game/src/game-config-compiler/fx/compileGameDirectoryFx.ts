import { Effect } from "effect";

import { compileGameSourceFx } from "./compileGameSourceFx";
import { readGameSourceFilesFx } from "./readGameSourceFilesFx";

export namespace compileGameDirectoryFx {
	export interface Props {
		input: string;
		skipValidation?: boolean;
	}
}

/**
 * Reads one authoring directory and runs the canonical completed-game compiler.
 *
 * User-authored parse, schema, semantic, and resource problems accumulate
 * as provenance-aware diagnostics instead of failing fast. A parsed config may
 * therefore coexist with diagnostics; delivery callers own the explicit
 * `assertGameConfigValidFx` gate.
 */
export const compileGameDirectoryFx = Effect.fn("compileGameDirectoryFx")(function* ({
	input,
	skipValidation = false,
}: compileGameDirectoryFx.Props) {
	const sourceFiles = yield* readGameSourceFilesFx({
		input,
	});
	const resources = sourceFiles.resources;
	const compilation = yield* compileGameSourceFx(sourceFiles.source, skipValidation, resources);
	const diagnostics = [
		...sourceFiles.diagnostics,
		...compilation.diagnostics,
	];
	return {
		...compilation,
		projectIdentity: sourceFiles.projectIdentity,
		project: sourceFiles.project,
		diagnostics,
		resources,
		json: sourceFiles.source === undefined ? 0 : 1,
	};
});
