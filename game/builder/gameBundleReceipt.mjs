import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";

const [mode, operation] = process.argv.slice(2);
assert(mode === "game" || mode === "mini", "Expected the admitted desktop mode");
assert(operation === "snapshot" || operation === "verify", "Expected a bundle receipt operation");
const root = ".out/desktop/game";

/** @param {string} directory @returns {Promise<ReadonlyArray<{path: string, sha256: string}>>} */
async function readFilesFn(directory) {
	const entries = await readdir(join(root, directory), {
		withFileTypes: true,
	});
	const files = [];
	for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name, "en"))) {
		const path = directory === "" ? entry.name : `${directory}/${entry.name}`;
		if (entry.isDirectory()) files.push(...(await readFilesFn(path)));
		else {
			assert(entry.isFile(), `Unsupported bundled game file: ${path}`);
			const hash = createHash("sha256");
			for await (const chunk of createReadStream(join(root, path))) hash.update(chunk);
			files.push({
				path,
				sha256: hash.digest("hex"),
			});
		}
	}
	return files;
}

const { version } = JSON.parse(await readFile("package.json", "utf8"));
const receipt = JSON.stringify({
	mode,
	version,
	files: await readFilesFn(""),
});
if (operation === "snapshot") process.stdout.write(receipt);
else
	assert.equal(
		await readFile(".out/desktop/game-inputs.json", "utf8"),
		`${receipt}\n`,
		"The Windows packaging snapshot differs from the host-admitted game bundle",
	);
