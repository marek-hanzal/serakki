// Stands in for the Node-API addon while an engine test suite runs: every
// constructor input is kept under SERAKKI_PARITY_HARVEST as a parity world,
// then the real addon (SERAKKI_PARITY_TARGET) constructs the engine unchanged.
const { createHash } = require("node:crypto");
const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const target = require(process.env.SERAKKI_PARITY_TARGET);
const directory = process.env.SERAKKI_PARITY_HARVEST;
mkdirSync(directory, {
	recursive: true,
});

function NativeEngine(input) {
	if (input instanceof Uint8Array)
		writeFileSync(
			join(directory, `${createHash("sha256").update(input).digest("hex")}.bin`),
			input,
		);
	return new target.NativeEngine(input);
}

module.exports = {
	NativeEngine,
	wireFormat: target.wireFormat,
};
