import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
const image = await readFile(process.argv[2]);
assert(
	image.length >= 32 &&
		image.readUInt32LE(0) === 0xfeedfacf &&
		image.readUInt32LE(4) === 0x0100000c,
	"Expected one arm64 Mach-O engine image",
);
assert(
	[
		2,
		8,
	].includes(image.readUInt32LE(12)),
	"Expected one engine executable or bundle",
);
const end = 32 + image.readUInt32LE(20);
assert(end <= image.length, "Invalid Mach-O load-command table");
let offset = 32,
	minimumCount = 0;
for (let index = 0; index < image.readUInt32LE(16); index += 1) {
	assert(offset + 8 <= end, "Truncated Mach-O load command");
	const command = image.readUInt32LE(offset),
		size = image.readUInt32LE(offset + 4);
	assert(size >= 8 && offset + size <= end, "Invalid Mach-O load-command size");
	if (command === 0x32) {
		assert(
			size >= 24 && image.readUInt32LE(offset + 8) === 1,
			"Expected macOS LC_BUILD_VERSION",
		);
		const minimum = image.readUInt32LE(offset + 12);
		assert.equal(minimum, 0x000e0000, "Engine LC_BUILD_VERSION must declare macOS 14.0");
		minimumCount += 1;
	}
	offset += size;
}
assert.equal(offset, end, "Mach-O load-command count differs");
assert.equal(minimumCount, 1, "Expected one macOS LC_BUILD_VERSION");
console.log(
	JSON.stringify({
		minimumMacosVersion: "14.0",
		sha256: createHash("sha256").update(image).digest("hex"),
	}),
);
