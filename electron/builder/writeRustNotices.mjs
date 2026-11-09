import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { packages } = JSON.parse(readFileSync(0, "utf8"));
const sections = new Map();
for (const { name, version, source, manifest_path, license, license_file } of packages) {
	if (source === null) continue;
	const root = dirname(manifest_path);
	const files = new Set(
		readdirSync(root, {
			withFileTypes: true,
		})
			.filter(
				(file) =>
					file.isFile() &&
					/^(license|copying|unlicense|notice|copyright)([._-]|$)/i.test(file.name),
			)
			.map((file) => join(root, file.name)),
	);
	if (license_file) files.add(join(root, license_file));
	// These five crate archives omit the shared upstream MIT license.
	if (files.size === 0 && /^napi(?:-build|-derive|-derive-backend|-sys)?$/.test(name)) {
		files.add(fileURLToPath(new URL("../resources/NAPI-RS-LICENSE.txt", import.meta.url)));
	}
	if (files.size === 0) throw new Error(`Missing Cargo license text for ${name}@${version}.`);
	for (const file of files) {
		const text = readFileSync(file, "utf8").trim();
		const label = `${name}@${version} (${license})`;
		const labels = sections.get(text) ?? new Set();
		labels.add(label);
		sections.set(text, labels);
	}
}
for (const [text, labels] of sections) {
	process.stdout.write(
		`${[
			...labels,
		]
			.sort()
			.join(", ")}\n\n${text}\n\n`,
	);
}
