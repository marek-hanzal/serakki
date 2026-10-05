import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const manifest = JSON.parse(await readFile("package.json", "utf8"));
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));

// Release stamping changes the application version, not installed dependencies.
delete manifest.version;
delete lock.version;
delete lock.packages[""].version;

const fingerprint = createHash("sha256")
	// Include the dependency setup and normalization owners instead of a manual generation.
	.update(await readFile(new URL("action.yml", import.meta.url)))
	.update(await readFile(new URL(import.meta.url)))
	.update(JSON.stringify(manifest))
	.update("\0")
	.update(JSON.stringify(lock))
	.update("\0")
	.update(await readFile("mise.toml"))
	.digest("hex");

console.log(fingerprint);
