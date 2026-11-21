import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

/**
 * Compiles `licenses/THIRD-PARTY-NOTICES.txt`, the one notices file every Serakki distribution ships.
 * It lists every package locked for the shipping modules, build-time packages included, with the
 * license files its installed copy carries, then appends the hand-kept notices that
 * `licenses/licenses.txt` names, one path relative to `licenses/` per line. Listing more than a
 * distribution ships is deliberate; a package without license files keeps only its heading.
 * Every locked package must be installed at its locked version, so a missing or outdated install
 * fails instead of dropping texts. `--check` fails instead of writing when the committed file is stale.
 */

const repository = fileURLToPath(new URL("../../../", import.meta.url));
const modules = [
	"@game",
	"@studio",
	"@web",
	"@cli",
];
const licenses = join(repository, "licenses");
const output = join(licenses, "THIRD-PARTY-NOTICES.txt");
/** License, notice and patent texts, including a package's own report for the code it bundles (Nitro ships one gzipped). */
const noticeFileRe =
	/^(?:licen[cs]e|copying|notice|patents|third[-_]party[-_](?:licen[cs]es?|notices?))(?:[.\-_].*)?$/iu;
/** Source files that merely carry a notice name. */
const sourceFileRe = /\.(?:[cm]?[jt]sx?|json|map|wasm)$/iu;

interface LockedPackage {
	readonly key: string;
	readonly name: string;
	readonly version: string;
	readonly license: string | undefined;
	readonly module: string;
	readonly dir: string;
	readonly optional: boolean;
	readonly installedVersion: string | undefined;
}

const readTextFn = (path: string): string => {
	const content = readFileSync(path);
	return (path.endsWith(".gz") ? gunzipSync(content) : content)
		.toString("utf8")
		.replace(/^\uFEFF/u, "")
		.replace(/\r\n?/gu, "\n")
		.trim();
};

const readInstalledVersionFn = (dir: string): string | undefined => {
	const file = join(dir, "package.json");
	if (!existsSync(file)) return undefined;
	const data: unknown = JSON.parse(readFileSync(file, "utf8"));
	return typeof data === "object" &&
		data !== null &&
		"version" in data &&
		typeof data.version === "string"
		? data.version
		: undefined;
};

const readLockedPackagesFn = (module: string): LockedPackage[] => {
	const lock: unknown = JSON.parse(
		readFileSync(join(repository, module, "package-lock.json"), "utf8"),
	);
	if (typeof lock !== "object" || lock === null || !("packages" in lock)) {
		throw new Error(`${module}/package-lock.json has no packages`);
	}
	const packages: unknown = lock.packages;
	if (typeof packages !== "object" || packages === null) {
		throw new Error(`${module}/package-lock.json has no packages`);
	}
	return Object.entries(packages).flatMap(
		([path, entry]: [
			string,
			unknown,
		]): LockedPackage[] => {
			const at = path.lastIndexOf("node_modules/");
			if (at === -1 || typeof entry !== "object" || entry === null) return [];
			// Platform-bound packages install only on a matching host, which would make the file host-dependent;
			// they are native build-tool bindings that no distribution ships.
			if ("os" in entry || "cpu" in entry || ("link" in entry && entry.link === true)) return [];
			if (!("version" in entry) || typeof entry.version !== "string") return [];
			const name =
				"name" in entry && typeof entry.name === "string"
					? entry.name
					: path.slice(at + "node_modules/".length);
			const dir = join(repository, module, path);
			return [
				{
					key: `${name}@${entry.version}`,
					name,
					version: entry.version,
					license:
						"license" in entry && typeof entry.license === "string"
							? entry.license.trim()
							: undefined,
					module,
					dir,
					optional:
						("optional" in entry && entry.optional === true) ||
						("devOptional" in entry && entry.devOptional === true),
					installedVersion: readInstalledVersionFn(dir),
				},
			];
		},
	);
};

/** Notice files at the package root first, then nested codec and vendored notices; nested packages are their own entries. */
const readNoticeFilesFn = (dir: string): string[] =>
	readdirSync(dir, {
		recursive: true,
		encoding: "utf8",
	})
		.map((path) => path.replaceAll("\\", "/"))
		.filter((path) => !path.split("/").includes("node_modules"))
		.filter((path) => noticeFileRe.test(basename(path)) && !sourceFileRe.test(path))
		.filter((path) => statSync(join(dir, path)).isFile())
		.sort((a, b) => a.split("/").length - b.split("/").length || (a < b ? -1 : 1));

const renderPackageFn = (locked: LockedPackage): string => {
	const files = locked.installedVersion === undefined ? [] : readNoticeFilesFn(locked.dir);
	const license = locked.license === undefined ? "" : ` (${locked.license})`;
	return [
		`## ${locked.name} - ${locked.version}${license}\n`,
		...files.map((file) => {
			const text = readTextFn(join(locked.dir, file));
			return files.length === 1 ? `${text}\n` : `### ${file}\n\n${text}\n`;
		}),
	].join("\n");
};

const locked = modules.flatMap(readLockedPackagesFn);
// Only an optional package may be absent; any installed copy must match its locked version.
const missing = locked.filter((entry) =>
	entry.installedVersion === undefined ? !entry.optional : entry.installedVersion !== entry.version,
);
if (missing.length > 0) {
	const installs = [
		...new Set(missing.map((entry) => `mise -C ${entry.module} run install`)),
	];
	throw new Error(
		`Locked packages are missing or outdated (${missing
			.slice(0, 5)
			.map((entry) => `${entry.module}: ${entry.key}`)
			.join(", ")}); run ${installs.join(" and ")}.`,
	);
}

const packages = new Map<string, LockedPackage>();
for (const entry of locked) {
	const known = packages.get(entry.key);
	// The same package installs identically in every module; any installed copy carries its files.
	if (
		known === undefined ||
		(known.installedVersion === undefined && entry.installedVersion !== undefined)
	)
		packages.set(entry.key, entry);
}

const curated = readTextFn(join(licenses, "licenses.txt"))
	.split("\n")
	.map((line) => line.trim())
	.filter((line) => line !== "");

const notices = [
	"# Third-party notices\n\nThe packages below are every package locked for Serakki's Game, Studio, Web and CLI modules except platform-specific build bindings, so the list includes build-time packages and packages of other Serakki distributions. Each is followed by the license, notice and patent files of its installed package. Additional notices cover shipped code that no package carries.\n",
	...[
		...packages.values(),
	]
		.sort((a, b) => (a.key < b.key ? -1 : 1))
		.map(renderPackageFn),
	"# Additional notices\n",
	...curated.map((file) => `## ${file}\n\n${readTextFn(join(licenses, file))}\n`),
].join("\n");

if (!process.argv.includes("--check")) {
	writeFileSync(output, notices);
} else if (!existsSync(output) || readFileSync(output, "utf8") !== notices) {
	console.error(
		"licenses/THIRD-PARTY-NOTICES.txt is stale; run `mise -C tool/licenses run compile`.",
	);
	process.exitCode = 1;
}
