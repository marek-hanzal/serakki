import { execFile } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

const execFileFn = promisify(execFile);

export const createBuildHarnessFn = async () => {
	const root = await mkdtemp(join(tmpdir(), "serakki directory build "));
	const runFn = (command: string, env: NodeJS.ProcessEnv = {}, args: string[] = []) =>
		execFileFn(
			"bash",
			command.endsWith("_artifacts") || command === "package_desktop"
				? [
						"-c",
						command === "package_desktop"
							? 'source ./Argcfile.sh; "$@"'
							: 'source ./Argcfile.sh; prepare_package; "$@"',
						"--",
						command,
						...(args.length ||
						command === "package_macos_artifacts" ||
						command === "package_desktop"
							? args
							: [
									"x64",
								]),
					]
				: [
						"Argcfile.sh",
						command,
						// This fixture does not simulate Docker's separate image filesystem.
						...(command === "build-desktop"
							? [
									"--platform",
									"macos",
								]
							: []),
						...args,
					],
			{
				cwd: root,
				env: {
					...process.env,
					SERAKKI_DEV_CONTROL: "",
					...env,
					SERAKKI_MISE_ACTIVE: "1",
					PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
				},
			},
		);
	const writeFn = async (path: string, text: string, executable = false) => {
		await mkdir(dirname(join(root, path)), {
			recursive: true,
		});
		await writeFile(
			join(root, path),
			text,
			executable
				? {
						mode: 0o755,
					}
				: {},
		);
	};

	await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
	await writeFn(
		"bin/uname",
		'#!/bin/sh\ncase "$1" in -s) echo Darwin ;; -m) echo arm64 ;; *) exit 1 ;; esac\n',
		true,
	);
	await writeFn(
		"bin/docker",
		`#!/usr/bin/env bash
case "$1" in
  info) exit 0 ;;
  build) echo fixture-image ;;
  run)
    while [[ "$1" != fixture-image ]]; do shift; done
    shift
    "$@"
    ;;
  *) exit 1 ;;
esac
`,
		true,
	);
	await writeFn("package.json", '{"version":"0.5.2-dev.1"}');
	await writeFn(
		"bin/security",
		"#!/bin/sh\necho '1) 0000 \"Developer ID Application: Marek Hanzal (4PC33M37YA)\"'\n",
		true,
	);
	await writeFn(
		"bin/codesign",
		`#!/bin/sh
case "$*" in
  *--display*) printf 'TeamIdentifier=4PC33M37YA\\nTimestamp=fixture\\nflags=0x10000(runtime)\\n' >&2 ;;
esac
`,
		true,
	);
	await writeFn("bin/spctl", "#!/bin/sh\nexit 0\n", true);
	await writeFn(
		"bin/xcrun",
		`#!/usr/bin/env bash
if [[ "$1" == clang ]]; then printf 'overlay surface fixture' > "\${!#}"; exit 0; fi
case "$1 $2" in
  'notarytool history'|'stapler validate') exit 0 ;;
  'stapler staple')
    if [[ "$3" == *.app ]]; then
      if [[ -n "\${FAIL_APP_STAPLE:-}" ]]; then echo 'App ticket attachment failed' >&2; exit 9; fi
      printf ticket > "$3/Contents/fixture-notary-ticket"
    fi ;;
  'notarytool submit') printf '{"id":"fixture-submission","status":"%s"}\\n' "\${NOTARY_STATUS:-Accepted}" ;;
  'notarytool log') printf '{"issues":null}\\n' > "\${!#}" ;;
  *) exit 1 ;;
esac
`,
		true,
	);
	for (const target of [
		"darwin_arm64",
		"win32_x64",
		"linux_x64",
	])
		await writeFn(
			`node_modules/koffi/build/koffi/${target}/koffi.node`,
			`native fixture ${target}`,
		);
	for (const library of [
		"osx/libsteam_api.dylib",
		"win64/steam_api64.dll",
		"linux64/libsteam_api.so",
	]) {
		await writeFn(`.steam/sdk/redistributable_bin/${library}`, "Steam SDK fixture");
		await writeFn(`.out/desktop/steam/${library}`, "Steam SDK fixture");
	}
	await writeFn(".out/desktop/steam/osx/libserakki_overlay.dylib", "overlay surface fixture");
	await writeFn("EULA.md", "license bytes");
	await writeFn("PRIVACY.md", "privacy bytes");
	await writeFn("game/serakki/game.json", '{"meta":{"id":"serakki"}}');
	await writeFn("game/serakki-mini/game.json", '{"meta":{"id":"serakki-mini"}}');
	await writeFn(
		"bin/compiled-serakki.js",
		`
const fs = require("node:fs");
if (process.argv.includes("--version")) {
  console.log("serakki-cli v0.5.2-dev.1");
} else if (process.argv[2] === "game" && process.argv[3] === "build") {
  const project = process.argv[4];
  fs.appendFileSync("build-invocations.jsonl", JSON.stringify({cli: process.env.SERAKKI_TEST_CLI ?? "compiled", project}) + "\\n");
  if (process.env.FAIL_BUILD) process.exit(1);
  fs.mkdirSync(project + "/build", { recursive: true });
  fs.copyFileSync(project + "/game.json", project + "/build/pack.json");
  fs.writeFileSync(project + "/build/a.avif", "prepared bytes");
} else process.exit(1);
`,
	);
	await writeFn(
		"bin/tsx",
		`#!/usr/bin/env bash
if [[ "$1" == src/site-build/main.ts ]]; then exit 0; fi
if [[ "$1" == src/application-build/script/build.ts ]]; then
  case "$2" in
    start) vite build "$3" ;;
    desktop) electron-vite build "$3" ;;
    dev) electron-vite dev "$3" ;;
    *) exit 1 ;;
  esac
  exit $?
fi
if [[ "$1" == src/serakki-cli/serakki.ts ]]; then
  shift
  SERAKKI_TEST_CLI=source node bin/compiled-serakki.js "$@"
  exit $?
fi
[[ "$1" == src/serakki-utils/serakki-utils.ts && "$2" == game-directory ]] || exit 1
if [[ "$3" == verify ]]; then
  [[ -z "\${FAIL_VERIFY:-}" && -f "$4/default/pack.json" ]] || exit 1
  [[ "$5" == --runtime ]] || exit 1
  printf '%s\\n' "$6" > verified-mode
  exit 0
fi
[[ "$3" == stage ]] || exit 1
[[ "$5" == --output ]] || exit 1
[[ -z "\${FAIL_STAGE:-}" ]] || exit 1
source="$4"
output="$6"
mkdir -p "$output"
cp -R "$source" "$output/default"
shift 6
while [[ $# -gt 0 ]]; do
  [[ "$1" == --additional ]] || exit 1
  id=$(node -e 'console.log(JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).meta.id)' "$2/pack.json")
  mkdir -p "$output/additional"
  cp -R "$2" "$output/additional/$id"
  shift 2
done
`,
		true,
	);
	await writeFn(
		"bin/vite",
		`#!/usr/bin/env bash
printf '%s\\n' "$*" >> vite-invocations
if [[ "\${3:-}" == src/application-build/config/CliViteConfig.ts ]]; then
  mkdir -p .out/cli
  sed 's/const fs = require("node:fs");/import fs from "node:fs";/' bin/compiled-serakki.js > .out/cli/serakki.mjs
  exit 0
fi
mkdir -p .output/server .output/public
touch .output/server/index.mjs .output/public/_shell.html
`,
		true,
	);
	await writeFn(
		"bin/electron-vite",
		`#!/usr/bin/env bash
if [[ "$1" == build ]]; then
  echo "$2" > compiled-mode
  mkdir -p .out/desktop/build/main/cli .out/desktop/build/preload
  cp bin/compiled-serakki.js .out/desktop/build/main/cli/serakki.js
  printf 'export const SerakkiBuild = { mode: "%s" };\\n' "$2" > .out/desktop/build/main/build.js
  touch .out/desktop/build/main/index.js .out/desktop/build/preload/index.cjs
elif [[ "$1" == dev ]]; then
  printf '%s' "$SERAKKI_DEV_CONTROL" > dev-control
else exit 1; fi
`,
		true,
	);
	await writeFn(
		"bin/electron-builder",
		`#!/usr/bin/env bash
printf '%s\\n' "$@" > package-arguments
output=.out/desktop/release
product_name=Serakki
linux_executable=serakki
for argument in "$@"; do
  case "$argument" in
    --config.directories.output=*) output="\${argument#--config.directories.output=}" ;;
    --config.productName=*) product_name="\${argument#--config.productName=}" ;;
    --config.linux.executableName=*) linux_executable="\${argument#--config.linux.executableName=}" ;;
  esac
done
case "$*" in
  *--linux*--arm64*) destination="$output/linux-arm64-unpacked/resources" ;;
  *--linux*) destination="$output/linux-unpacked/resources" ;;
  *--win*) destination="$output/win-unpacked/resources" ;;
  *) destination="$output/mac-arm64/$product_name.app/Contents/Resources" ;;
esac
mkdir -p "$destination/licenses"
if [[ -d .out/desktop/steam ]]; then cp -R .out/desktop/steam "$destination/steam"; fi
native="node_modules/koffi/build/koffi/\${SERAKKI_PACKAGE_PLATFORM}_x64/koffi.node"
if [[ "$*" == *--mac* ]]; then native=node_modules/koffi/build/koffi/darwin_arm64/koffi.node; fi
mkdir -p "$destination/app.asar.unpacked/$(dirname "$native")"
cp "$native" "$destination/app.asar.unpacked/$native"
case "$*" in
  *--dir*) ;;
  *--linux*)
    printf artifact > "$output/fixture.AppImage"
    printf executable > "$destination/../$linux_executable"
    chmod +x "$destination/../$linux_executable" ;;
  *--win*)
    printf artifact > "$output/fixture.exe"
    printf executable > "$destination/../$product_name.exe" ;;
  *) printf artifact > "$output/fixture.dmg" ;;
esac
if [[ -f .out/desktop/game/default/pack.json ]]; then cp -R .out/desktop/game "$destination/"; fi
cp .out/desktop/legal/*.md "$destination/licenses/"
cp -R .output/public/licenses/. "$destination/licenses/"
cp -R .output "$destination/start"
if [[ "$*" == *--mac* ]]; then
  mkdir -p "$destination/../MacOS"
  printf '#!/usr/bin/env node\\n' > "$destination/serakki-cli"
  cat bin/compiled-serakki.js >> "$destination/serakki-cli"
  chmod +x "$destination/serakki-cli"
  printf executable > "$destination/../MacOS/$product_name"
  chmod +x "$destination/../MacOS/$product_name"
  touch "$destination/app.asar"
  mkdir -p "$destination/../_CodeSignature"
  printf 'signed resource seal' > "$destination/../_CodeSignature/CodeResources"
fi
if [[ -n "\${TAMPER_GAME:-}" ]]; then printf changed >> "$destination/game/additional/serakki-mini/a.avif"; fi
if [[ -n "\${EXTRA_GAME:-}" ]]; then printf stale > "$destination/game/stale.json"; fi
if [[ -n "\${TAMPER_LEGAL:-}" ]]; then printf changed >> "$destination/licenses/EULA.md"; fi
# Model afterPack admission before codesigning changes the native payload.
source ./Argcfile.sh
native_target="\${native%/koffi.node}"
verify_packaged_steam "$destination" "$SERAKKI_PACKAGE_PLATFORM" "\${native_target##*_}"
if [[ "$*" == *--mac* && "$*" != *--dir* ]]; then printf 'signature' >> "$destination/app.asar.unpacked/$native"; fi
`,
		true,
	);
	await writeFn(
		"bin/open",
		'#!/usr/bin/env bash\nprintf "%s\\n" "$@" > preview-launch\n'.replaceAll("\\n", "\n"),
		true,
	);
	await writeFn(".out/desktop/build/main/index.js", "");
	await writeFn(
		".out/desktop/build/main/build.js",
		'export const SerakkiBuild = { mode: "game" };',
	);
	await writeFn(".out/desktop/build/preload/index.cjs", "");
	await writeFn(".output/public/_shell.html", "");
	await writeFn(".output/public/licenses/THIRD-PARTY-NOTICES.txt", "compiled dependency notices");
	await writeFn(".out/desktop/legal/EULA.md", "license bytes");
	await writeFn(".out/desktop/legal/PRIVACY.md", "privacy bytes");
	await writeFn(".output/server/index.mjs", "");
	await mkdir(join(root, ".out/desktop/build/main/cli"), {
		recursive: true,
	});
	await copyFile(
		join(root, "bin/compiled-serakki.js"),
		join(root, ".out/desktop/build/main/cli/serakki.js"),
	);
	const callsFn = async () =>
		(await readFile(join(root, "build-invocations.jsonl"), "utf8"))
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
	return {
		root,
		runFn,
		writeFn,
		callsFn,
		closeFn: () =>
			rm(root, {
				recursive: true,
				force: true,
			}),
	};
};

export type BuildHarness = Awaited<ReturnType<typeof createBuildHarnessFn>>;
