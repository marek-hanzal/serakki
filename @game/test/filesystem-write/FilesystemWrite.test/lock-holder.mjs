import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { lock } from "proper-lockfile";

const root = process.argv[2];
if (root === undefined) throw new Error("Expected a lock root.");

const path = join(root, ".write.lock");
const releaseFn = await lock(path, {
	lockfilePath: path,
	realpath: false,
});
try {
	process.stdout.write("locked\n");
	await setTimeout(2_000);
} finally {
	await releaseFn();
}
