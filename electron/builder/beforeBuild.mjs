import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

// Explicit file sets skip dependency traversal; Koffi's target binary is admitted from the exact lock.
/** @param {import("electron-builder").BeforeBuildContext} context */
export const beforeBuild = async ({ appDir, platform, arch }) => {
	const target = `${platform.nodeName}_${arch}`;
	if (target !== "darwin_arm64" && target !== "win32_x64")
		throw new Error(`Unsupported native packaging target: ${target}.`);
	execFileSync(
		"bash",
		[
			"-c",
			'source "$1"; verify_desktop_engine "$2" "$3" "$4"',
			"serakki-before-pack",
			join(appDir, "Argcfile.sh"),
			join(appDir, ".out/desktop/engine", target),
			platform.nodeName,
			arch,
		],
		{
			cwd: appDir,
			stdio: "inherit",
		},
	);
	const metadata = z
		.object({
			version: z.string(),
			optionalDependencies: z.record(z.string(), z.string()),
		})
		.parse(JSON.parse(readFileSync(join(appDir, "node_modules/koffi/package.json"), "utf8")));
	const lock = z
		.object({
			packages: z.record(z.string(), z.unknown()),
		})
		.parse(JSON.parse(readFileSync(join(appDir, "package-lock.json"), "utf8")));
	z.object({
		version: z.literal(metadata.version),
	}).parse(lock.packages["node_modules/koffi"]);
	const name = `@koromix/koffi-${platform.nodeName}-${arch}`;
	const entry = z
		.object({
			version: z.literal(metadata.version),
			resolved: z.url(),
			integrity: z.string().startsWith("sha512-"),
		})
		.parse(lock.packages[`node_modules/${name}`]);
	if (metadata.optionalDependencies[name] !== entry.version)
		throw new Error(`Koffi target version does not match its installed owner: ${name}.`);
	const response = await fetch(entry.resolved, {
		signal: AbortSignal.timeout(60_000),
	});
	if (!response.ok) throw new Error(`Could not download ${name}: HTTP ${response.status}.`);
	const bytes = Buffer.from(await response.arrayBuffer());
	if (`sha512-${createHash("sha512").update(bytes).digest("base64")}` !== entry.integrity)
		throw new Error(`Koffi target archive integrity mismatch: ${name}.`);
	const directory = join(appDir, ".out/desktop/koffi", target);
	rmSync(directory, {
		recursive: true,
		force: true,
	});
	mkdirSync(directory, {
		recursive: true,
	});
	const archive = join(directory, "native.tgz");
	writeFileSync(archive, bytes);
	try {
		execFileSync("tar", [
			"-xzf",
			archive,
			"--strip-components=2",
			"-C",
			directory,
			`package/${target}/koffi.node`,
		]);
		if (statSync(join(directory, "koffi.node")).size === 0)
			throw new Error(`Koffi target binary is empty: ${name}.`);
	} finally {
		rmSync(archive, {
			force: true,
		});
	}
	return false;
};
