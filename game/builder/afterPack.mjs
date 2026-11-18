import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { Arch } from "electron-builder";

// Signing changes native binaries. Admit their exact source bytes before that boundary.
/** @param {import("electron-builder").AfterPackContext} context */
export const afterPack = (context) => {
	const { appOutDir, electronPlatformName, arch, packager } = context;
	const resources =
		electronPlatformName === "darwin"
			? join(appOutDir, `${packager.appInfo.productFilename}.app`, "Contents", "Resources")
			: join(appOutDir, "resources");
	execFileSync(
		"bash",
		[
			"-c",
			'source "$1"; verify_packaged_native "$2" "$3" "$4"',
			"serakki-after-pack",
			join(packager.projectDir, "Argcfile.sh"),
			resources,
			electronPlatformName,
			Arch[arch],
		],
		{
			cwd: packager.projectDir,
			stdio: "inherit",
		},
	);
};
