import { execFile } from "node:child_process";
import { copyFile, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const execFileFn = promisify(execFile);
let root: string;
const runFn = (command: string, env: NodeJS.ProcessEnv = {}, args: string[] = []) =>
	execFileFn(
		"bash",
		[
			"Argcfile.sh",
			command,
			...args,
		],
		{
			cwd: root,
			env: {
				...process.env,
				SERAKKI_MODE: "game",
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

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki directory build "));
	await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
	await writeFn("package.json", '{"version":"0.5.2-dev.1"}');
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
mkdir -p "$6"
cp -R "$4" "$6/default"
if [[ "\${7:-}" == --additional ]]; then
  mkdir -p "$6/additional"
  cp -R "$8" "$6/additional/serakki-mini"
fi
`,
		true,
	);
	await writeFn(
		"bin/vite",
		"#!/usr/bin/env bash\nmkdir -p .output/server .output/public\ntouch .output/server/index.mjs .output/public/_shell.html\n".replaceAll(
			"\\n",
			"\n",
		),
		true,
	);
	await writeFn(
		"bin/electron-vite",
		`#!/usr/bin/env bash
if [[ "$1" == build ]]; then
  echo "$SERAKKI_MODE" > compiled-mode
  mkdir -p .out/desktop/build/main/cli .out/desktop/build/preload
  cp bin/compiled-serakki.js .out/desktop/build/main/cli/serakki.js
  printf 'export const SerakkiBuild = { SERAKKI_MODE: "%s" };\\n' "$SERAKKI_MODE" > .out/desktop/build/main/build.js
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
case "$*" in
  *--linux*--arm64*) destination=.out/desktop/release/linux-arm64-unpacked/resources ;;
  *--linux*) destination=.out/desktop/release/linux-unpacked/resources ;;
  *--win*) destination=.out/desktop/release/win-unpacked/resources ;;
  *) destination=.out/desktop/release/mac-arm64/Serakki.app/Contents/Resources ;;
esac
mkdir -p "$destination/licenses"
cp -R .out/desktop/game "$destination/"
cp .out/desktop/legal/*.md "$destination/licenses/"
if [[ "$*" == *--mac* ]]; then
  mkdir -p "$destination/../MacOS"
  printf '#!/usr/bin/env node\\n' > "$destination/../MacOS/serakki-cli"
  cat bin/compiled-serakki.js >> "$destination/../MacOS/serakki-cli"
  chmod +x "$destination/../MacOS/serakki-cli"
  touch "$destination/app.asar"
fi
if [[ -n "\${TAMPER_GAME:-}" ]]; then printf changed >> "$destination/game/additional/serakki-mini/a.avif"; fi
if [[ -n "\${EXTRA_GAME:-}" ]]; then printf stale > "$destination/game/stale.json"; fi
if [[ -n "\${TAMPER_LEGAL:-}" ]]; then printf changed >> "$destination/licenses/EULA.md"; fi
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
		'export const SerakkiBuild = { SERAKKI_MODE: "game" };',
	);
	await writeFn(".out/desktop/build/preload/index.cjs", "");
	await writeFn(".output/public/_shell.html", "");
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
});
afterEach(async () =>
	rm(root, {
		recursive: true,
		force: true,
	}),
);
const callsFn = async () =>
	(await readFile(join(root, "build-invocations.jsonl"), "utf8"))
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));

describe("repository game directory preparation", () => {
	it("compiles fresh config on every invocation and stages an optimized directory", async () => {
		await runFn("game-build");
		await writeFn("game/serakki/game.json", '{"meta":{"id":"serakki","title":"Fresh"}}');
		await runFn("game-build");
		expect(await callsFn()).toHaveLength(2);
		expect(
			JSON.parse(await readFile(join(root, ".out/desktop/game/default/pack.json"), "utf8"))
				.meta.title,
		).toBe("Fresh");
		expect(await readFile(join(root, ".out/desktop/game/default/a.avif"), "utf8")).toBe(
			"prepared bytes",
		);
	});
	it("prepares full development using the source CLI and both games", async () => {
		await runFn("dev", {}, [
			"--control",
		]);
		expect(await callsFn()).toEqual([
			{
				cli: "source",
				project: "game/serakki",
			},
			{
				cli: "source",
				project: "game/serakki-mini",
			},
		]);
		expect(await readFile(join(root, "dev-control"), "utf8")).toBe("1");
		expect((await readdir(join(root, ".out/desktop/game"))).sort()).toEqual([
			"additional",
			"default",
		]);
	});
	it("rebuilds a selected Mini preview and retains its default in a folder containing spaces", async () => {
		await cp(join(root, "game/serakki-mini"), join(root, "game/tiny world"), {
			recursive: true,
		});
		await runFn("preview-macos", {}, [
			"--mini",
			"tiny world",
			"--port",
			"32311",
		]);
		expect(await callsFn()).toEqual([
			{
				cli: "compiled",
				project: "game/tiny world",
			},
		]);
		expect(await readFile(join(root, "compiled-mode"), "utf8")).toBe("mini\n");
		expect(await readdir(join(root, ".out/desktop/game"))).toEqual([
			"default",
		]);
		expect(await readFile(join(root, "preview-launch"), "utf8")).toContain("32311");
	});
	it("prepares no game when preview explicitly skips it", async () => {
		await runFn("preview-macos", {}, [
			"--build",
			"--skip-game",
		]);
		expect(await readdir(join(root, ".out/desktop/game"))).toEqual([]);
		await expect(readFile(join(root, "build-invocations.jsonl"))).rejects.toThrow();
	});
	it("clears stale staging on a build or admission failure", async () => {
		for (const env of [
			{
				FAIL_BUILD: "1",
			},
			{
				FAIL_STAGE: "1",
			},
		]) {
			await writeFn(".out/desktop/game/stale.json", "previous game");
			await expect(runFn("game-build", env)).rejects.toThrow();
			await expect(readFile(join(root, ".out/desktop/game/stale.json"))).rejects.toThrow();
		}
	});
	it.each([
		[
			"package-macos",
			"mac-arm64/Serakki.app/Contents/Resources",
		],
		[
			"package-windows",
			"win-unpacked/resources",
		],
		[
			"package-linux",
			"linux-unpacked/resources",
		],
	])(
		"%s packages prepared trees without authored projects or invoking a build",
		async (command, output) => {
			await writeFn(".out/desktop/game/default/pack.json", '{"meta":{"id":"main"}}');
			await writeFn(".out/desktop/game/default/a.avif", "exact source bytes");
			await writeFn(
				".out/desktop/game/additional/serakki-mini/pack.json",
				'{"meta":{"id":"serakki-mini"}}',
			);
			await writeFn(".out/desktop/game/additional/serakki-mini/a.avif", "exact mini bytes");
			await rm(join(root, "game"), {
				recursive: true,
			});
			await runFn(command);
			expect(
				await readFile(
					join(root, ".out/desktop/release", output, "game/default/a.avif"),
					"utf8",
				),
			).toBe("exact source bytes");
			await expect(readFile(join(root, "build-invocations.jsonl"))).rejects.toThrow();
			await expect(readFile(join(root, "compiled-mode"))).rejects.toThrow();
		},
	);
	it("packages Linux arm64 in its exact artifact directory without rebuilding", async () => {
		await runFn("build");
		await runFn("package-linux", {}, [
			"--arch",
			"arm64",
		]);
		expect(await readFile(join(root, "package-arguments"), "utf8")).toContain("--arm64");
		expect(
			await readFile(
				join(
					root,
					".out/desktop/release/linux-arm64-unpacked/resources/game/default/a.avif",
				),
				"utf8",
			),
		).toBe("prepared bytes");
		expect(await callsFn()).toHaveLength(2);
	});
	it("rejects an unsupported Linux architecture before changing the compiled output", async () => {
		await expect(
			runFn("package-linux", {}, [
				"--arch",
				"invalid",
			]),
		).rejects.toThrow("Expected Linux architecture");
		expect(await readFile(join(root, ".out/desktop/build/main/index.js"), "utf8")).toBe("");
		await expect(readFile(join(root, "package-arguments"))).rejects.toThrow();
	});
	it.each([
		"TAMPER_GAME",
		"EXTRA_GAME",
		"TAMPER_LEGAL",
	])("rejects changed or extra packaged content: %s", async (flag) => {
		await runFn("build");
		await expect(
			runFn("package-linux", {
				[flag]: "1",
			}),
		).rejects.toThrow();
	});
	it.each([
		"missing desktop",
		"missing mode",
		"invalid mode",
		"wrong version",
		"missing game",
		"invalid game",
	])(
		"rejects %s before invoking the packager or removing previous installers",
		async (failure) => {
			await runFn("build");
			await writeFn(".out/desktop/release/previous.bin", "previous installer");
			if (failure === "missing desktop")
				await rm(join(root, ".out/desktop/build/preload/index.cjs"));
			if (failure === "missing mode")
				await rm(join(root, ".out/desktop/build/main/build.js"));
			if (failure === "invalid mode")
				await writeFn(
					".out/desktop/build/main/build.js",
					'export const SerakkiBuild = { SERAKKI_MODE: "invalid" };',
				);
			if (failure === "wrong version") await writeFn("package.json", '{"version":"9.9.9"}');
			if (failure === "missing game")
				await rm(join(root, ".out/desktop/game/default/pack.json"));
			await expect(
				runFn(
					"package-linux",
					failure === "invalid game"
						? {
								FAIL_VERIFY: "1",
							}
						: {},
				),
			).rejects.toThrow();
			await expect(readFile(join(root, "package-arguments"))).rejects.toThrow();
			expect(await readFile(join(root, ".out/desktop/release/previous.bin"), "utf8")).toBe(
				"previous installer",
			);
		},
	);
	it.each([
		[
			"mini",
			"game",
		],
		[
			"game",
			"mini",
		],
		[
			"mini",
			"invalid",
		],
	])(
		"verifies compiled %s mode independently of inherited %s mode",
		async (compiled, inherited) => {
			await runFn("build", {
				SERAKKI_MODE: compiled,
			});
			const built = await callsFn();
			await runFn("package-linux", {
				SERAKKI_MODE: inherited,
			});
			expect(await readFile(join(root, "verified-mode"), "utf8")).toBe(`${compiled}\n`);
			expect(await callsFn()).toEqual(built);
		},
	);
	it("packages a Mini selected by build without repeating its mode or building its content again", async () => {
		await runFn("build", {}, [
			"--mini",
			"serakki-mini",
		]);
		const built = await callsFn();
		expect(built).toHaveLength(1);
		await runFn("package-linux");
		expect(await readFile(join(root, "verified-mode"), "utf8")).toBe("mini\n");
		expect(await callsFn()).toEqual(built);
	});
	it("builds each game once and reuses the prepared bundle across packaging targets", async () => {
		await runFn("build");
		const built = await callsFn();
		expect(built.map((call) => call.project)).toEqual([
			"game/serakki",
			"game/serakki-mini",
		]);
		await runFn("package-linux");
		await runFn("package-windows");
		expect(await callsFn()).toEqual(built);
	});
});
