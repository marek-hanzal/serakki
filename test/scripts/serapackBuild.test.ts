import { execFile } from "node:child_process";
import {
	mkdtemp,
	mkdir,
	readFile,
	rm,
	writeFile,
	appendFile,
	rename,
	copyFile,
	cp,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const execFileFn = promisify(execFile);
let root: string;
const artifact = "game/serakki/build/serakki.serapack";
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
				SERAKKI_PREBUILT_SERAPACK: "",
				SERAKKI_PREBUILT_MINI_SERAPACK: "",
				SERAKKI_MODE: "",
				SERAKKI_RELEASE_SIGN: "",
				SERAKKI_DEV_CONTROL: "",
				SERAKKI_EXPECTED_PROVENANCE: "community",
				...env,
				SERAKKI_MISE_ACTIVE: "1",
				PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
			},
		},
	);
const fingerprintFn = async () => (await runFn("serapack-fingerprint")).stdout.trim();
const countFn = async () => Number(await readFile(join(root, "pack-count"), "utf8"));

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-build-cache-"));
	for (const dir of [
		"src",
		"shared",
		"electron",
		"bin",
		"game/serakki/items",
		"game/serakki/artwork",
		"game/serakki/image",
		"game/serakki/music",
		"game/serakki/sfx",
		"game/serakki/notes",
		".out/desktop/build/main/cli",
		".out/desktop/build/renderer",
	]) {
		await mkdir(join(root, dir), {
			recursive: true,
		});
	}
	await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
	await writeFile(
		join(root, "bin/tsx"),
		`#!/usr/bin/env bash
if [[ "$1" == src/serakki-cli/serakki.ts ]]; then
	shift
	SERAKKI_TEST_CLI=source node bin/compiled-serakki.js "$@"
	exit $?
fi
[[ "$1" == src/serakki-utils/serakki-utils.ts && "$2" == serapack && "$3" == stage ]] || exit 1
[[ "$5" == --output && "$7" == --expected-provenance && "$8" == "$SERAKKI_EXPECTED_PROVENANCE" ]] || exit 1
[[ -z "\${FAIL_VERIFY:-}" ]] || exit 1
mkdir -p "$6"
cp "$4" "$6/game.serapack"
if [[ "$9" == --additional ]]; then
	cp "\${10}" "$6/$(basename -- "\${10}")"
fi
`,
		{
			mode: 0o755,
		},
	);
	for (const file of [
		"game/serakki/game.json",
		"game/serakki/project.json",
		"game/serakki/schema.json",
		"package.json",
		"package-lock.json",
		"tsconfig.json",
	]) {
		await writeFile(join(root, file), "{}");
	}
	await writeFile(join(root, "package.json"), '{"version":"0.5.2-dev.1"}');
	await writeFile(join(root, "EULA.md"), "# Synthetic license\n\nLicense bytes.\n");
	await writeFile(join(root, "PRIVACY.md"), "# Synthetic privacy\n\nPrivacy bytes.\n");
	await writeFile(join(root, "mise.toml"), "");
	await writeFile(join(root, "electron.vite.config.ts"), "export default {};");
	await writeFile(join(root, "vite.config.ts"), "export default {};");
	await writeFile(join(root, "src/builder.ts"), "export const builder = 1;");
	await writeFile(join(root, "game/serakki/artwork/a space.avif"), "image bytes");
	await writeFile(join(root, "game/serakki/music/theme.ogg"), "music bytes");
	await writeFile(join(root, "game/serakki/music/theme.json"), '{"name":"Theme"}');
	await writeFile(join(root, "game/serakki/sfx/click.ogg"), "sfx bytes");
	await writeFile(join(root, "game/serakki/sfx/click.json"), '{"name":"Click"}');
	await writeFile(
		join(root, "bin/electron-vite"),
		`#!/usr/bin/env bash
echo "$1" >> electron-vite-invocations
if [[ "$1" == build ]]; then
	echo "$SERAKKI_MODE" > compiled-mode
	mkdir -p .out/desktop/build/main/cli .out/desktop/build/renderer .out/desktop/build/preload
	cp bin/compiled-serakki.js .out/desktop/build/main/cli/serakki.js
	touch .out/desktop/build/main/index.js .out/desktop/build/renderer/electron-renderer.html .out/desktop/build/preload/index.cjs
elif [[ "$1" == dev ]]; then
	node -e 'const fs = require("node:fs"); const directory = ".out/desktop/game"; fs.writeFileSync("dev-launch.json", JSON.stringify({control: process.env.SERAKKI_DEV_CONTROL === "1", artifacts: fs.readdirSync(directory).map(name => ({name, bytes: fs.readFileSync(directory + "/" + name, "utf8")}))}));'
else
	exit 1
fi
`,
		{
			mode: 0o755,
		},
	);
	await writeFile(
		join(root, "bin/vite"),
		'#!/usr/bin/env bash\necho "$1" >> vite-invocations\nmkdir -p .output/server\ntouch .output/server/index.mjs\n',
		{
			mode: 0o755,
		},
	);
	await writeFile(
		join(root, "bin/electron-builder"),
		`#!/usr/bin/env bash
echo "$*" >> package-invocations
case "$*" in
	*--linux*) destination=.out/desktop/release/linux-unpacked/resources ;;
	*) destination=.out/desktop/release/mac-arm64/Serakki.app/Contents/Resources ;;
esac
mkdir -p "$destination"
cp -R .out/desktop/game "$destination/"
mkdir -p "$destination/licenses"
cp .out/desktop/legal/*.md "$destination/licenses/"
if [[ -n "\${TAMPER_MINI:-}" ]]; then
	printf changed >> "$destination/game/serakki-mini.serapack"
fi
if [[ -n "\${TAMPER_LEGAL:-}" ]]; then
	printf changed >> "$destination/licenses/EULA.md"
fi
`,
		{
			mode: 0o755,
		},
	);
	await writeFile(
		join(root, "bin/open"),
		'#!/usr/bin/env bash\nprintf "%s\\n" "$@" > preview-launch\n',
		{
			mode: 0o755,
		},
	);
	// Isolate expensive compilation while exercising the real Argcfile control flow and hasher.
	await writeFile(join(root, ".out/desktop/build/main/index.js"), "");
	await writeFile(join(root, ".out/desktop/build/renderer/electron-renderer.html"), "");
	await writeFile(
		join(root, "bin/compiled-serakki.js"),
		`
const fs = require("node:fs");
if (process.argv.includes("--version")) {
	console.log("serakki-cli v0.5.2-dev.1");
} else if (process.argv.includes("pack")) {
	const project = process.argv[process.argv.indexOf("pack") + 1];
	fs.appendFileSync("pack-invocations.jsonl", JSON.stringify({cli: process.env.SERAKKI_TEST_CLI ?? "compiled", project, signed: process.env.SERAKKI_RELEASE_SIGN === "1"}) + "\\n");
	const count = fs.existsSync("pack-count") ? Number(fs.readFileSync("pack-count", "utf8")) : 0;
	fs.writeFileSync("pack-count", String(count + 1));
	if (process.env.FAIL_PACK) process.exit(1);
	const id = JSON.parse(fs.readFileSync(project + "/game.json", "utf8")).meta?.id ?? "serakki";
	fs.mkdirSync(project + "/build", { recursive: true });
	fs.writeFileSync(project + "/build/" + encodeURIComponent(id) + ".serapack", "packed game " + count);
} else if (process.argv.includes("verify")) {
	if (process.env.FAIL_VERIFY) process.exit(1);
	console.log(JSON.stringify({ type: process.env.SERAKKI_EXPECTED_PROVENANCE }));
} else process.exit(1);
`,
	);
	await copyFile(
		join(root, "bin/compiled-serakki.js"),
		join(root, ".out/desktop/build/main/cli/serakki.js"),
	);
	await cp(join(root, "game/serakki"), join(root, "game/serakki-mini"), {
		recursive: true,
	});
	await writeFile(join(root, "game/serakki-mini/game.json"), '{"meta":{"id":"serakki-mini"}}');
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("repository Serapack build cache", () => {
	it("builds the selected Mini project, reuses its pack and launches a fresh process", async () => {
		const application = ".out/desktop/release/mac-arm64/Serakki.app";
		await mkdir(join(root, application), {
			recursive: true,
		});
		await cp(join(root, "game/serakki"), join(root, "game/demo location"), {
			recursive: true,
		});
		await writeFile(join(root, "game/demo location/game.json"), '{"meta":{"id":"mini-id"}}');
		await runFn("preview-macos", {}, [
			"--mini",
			"demo location",
			"--port",
			"32311",
		]);
		expect(await readFile(join(root, "compiled-mode"), "utf8")).toBe("mini\n");
		expect(
			await readFile(
				join(root, application, "Contents/Resources/game/game.serapack"),
				"utf8",
			),
		).toBe("packed game 0");
		expect(
			JSON.parse((await readFile(join(root, "pack-invocations.jsonl"), "utf8")).trim()),
		).toEqual({
			cli: "compiled",
			project: "game/demo location",
			signed: false,
		});
		expect(await readFile(join(root, "preview-launch"), "utf8")).toBe(
			`-n\n${application}\n--args\n--port\n32311\n--serakki-parallel-preview\n`,
		);
		const reused = await runFn("preview-macos", {}, [
			"--mini",
			"demo location",
		]);
		expect(reused.stdout).toContain("Serapack unchanged");
		expect(await countFn()).toBe(1);
		expect(await readFile(join(root, "electron-vite-invocations"), "utf8")).toBe(
			"build\nbuild\n",
		);
		expect(await readFile(join(root, "preview-launch"), "utf8")).toBe(
			`-n\n${application}\n--args\n--serakki-parallel-preview\n`,
		);
		await runFn("preview-macos", {}, [
			"--build",
		]);
		expect(await readFile(join(root, "compiled-mode"), "utf8")).toBe("game\n");
		expect(
			await readFile(
				join(root, application, "Contents/Resources/game/game.serapack"),
				"utf8",
			),
		).toBe("packed game 1");
	});

	it("skips Mini packing and cached bundle staging when requested", async () => {
		await runFn("build");
		await runFn(
			"preview-macos",
			{
				FAIL_PACK: "1",
				FAIL_VERIFY: "1",
			},
			[
				"--build",
				"--mini",
				"serakki",
				"--skip-serapack",
			],
		);
		expect(await countFn()).toBe(2);
		expect(await readFile(join(root, "compiled-mode"), "utf8")).toBe("mini\n");
		expect(await readFile(join(root, "preview-launch"), "utf8")).toContain(
			"--serakki-parallel-preview",
		);
		await expect(
			readFile(
				join(
					root,
					".out/desktop/release/mac-arm64/Serakki.app/Contents/Resources/game/game.serapack",
				),
			),
		).rejects.toThrow();
	});

	it.each([
		"build",
		"preview-macos",
	])("rejects a missing Mini project before %s changes output or compiles", async (command) => {
		await mkdir(join(root, ".out/desktop/game"));
		await writeFile(join(root, ".out/desktop/game/previous.serapack"), "previous bundle");
		await expect(
			runFn(command, {}, [
				"--mini",
				"missing-project",
			]),
		).rejects.toThrow("Mini project does not exist: game/missing-project");
		expect(await readFile(join(root, ".out/desktop/game/previous.serapack"), "utf8")).toBe(
			"previous bundle",
		);
		for (const file of [
			"electron-vite-invocations",
			"pack-invocations.jsonl",
			"preview-launch",
		]) {
			await expect(readFile(join(root, file))).rejects.toThrow();
		}
	});

	it.each([
		"dev",
		"dev-control",
	])(
		"prepares the selected game before %s launches from a clean root or after switching projects",
		async (command) => {
			await rm(join(root, ".out"), {
				recursive: true,
			});
			await runFn(command);
			await expect(
				readFile(join(root, ".out/desktop/build/main/cli/serakki.js")),
			).rejects.toThrow();
			expect(JSON.parse(await readFile(join(root, "dev-launch.json"), "utf8"))).toEqual({
				control: command === "dev-control",
				artifacts: [
					{
						name: "game.serapack",
						bytes: "packed game 0",
					},
					{
						name: "serakki-mini.serapack",
						bytes: "packed game 1",
					},
				],
			});
			await cp(join(root, "game/serakki"), join(root, "game/demo location"), {
				recursive: true,
			});
			await rm(join(root, "game/demo location/build"), {
				recursive: true,
			});
			await writeFile(
				join(root, "game/demo location/game.json"),
				JSON.stringify({
					meta: {
						id: "mini-id",
					},
				}),
			);
			await runFn(
				command,
				{
					SERAKKI_MODE: "mini",
				},
				[
					"--project",
					"game/demo location",
				],
			);
			expect(JSON.parse(await readFile(join(root, "dev-launch.json"), "utf8"))).toEqual({
				control: command === "dev-control",
				artifacts: [
					{
						name: "game.serapack",
						bytes: "packed game 2",
					},
				],
			});
			await runFn(
				command,
				{
					SERAKKI_MODE: "mini",
				},
				[
					"--project",
					"game/demo location",
				],
			);
			expect(await countFn()).toBe(3);
			expect(await readFile(join(root, "electron-vite-invocations"), "utf8")).toBe(
				"dev\ndev\ndev\n",
			);
			expect(await readFile(join(root, "vite-invocations"), "utf8")).toBe(
				"build\nbuild\nbuild\n",
			);
			expect(
				(await readFile(join(root, "pack-invocations.jsonl"), "utf8"))
					.trim()
					.split("\n")
					.map((line) => JSON.parse(line)),
			).toEqual([
				{
					cli: "source",
					project: "game/serakki",
					signed: false,
				},
				{
					cli: "source",
					project: "game/serakki-mini",
					signed: false,
				},
				{
					cli: "source",
					project: "game/demo location",
					signed: false,
				},
			]);
		},
	);

	it.each([
		"dev",
		"dev-control",
	])("rejects signing before %s changes staging or starts compilation", async (command) => {
		await mkdir(join(root, ".out/desktop/game"), {
			recursive: true,
		});
		await writeFile(join(root, ".out/desktop/game/previous.serapack"), "previous bundle");
		await expect(
			runFn(command, {
				SERAKKI_RELEASE_SIGN: "1",
			}),
		).rejects.toThrow("release signing requires a compiled build");
		expect(await readFile(join(root, ".out/desktop/game/previous.serapack"), "utf8")).toBe(
			"previous bundle",
		);
		for (const file of [
			"vite-invocations",
			"electron-vite-invocations",
			"pack-invocations.jsonl",
		]) {
			await expect(readFile(join(root, file))).rejects.toThrow();
		}
	});

	it.each([
		"dev",
		"dev-control",
		"preview-macos",
	])(
		"stops %s on pack or admission failure even when an older successful pack exists",
		async (command) => {
			await runFn("build");
			await appendFile(join(root, "game/serakki/project.json"), "changed");
			const args =
				command === "preview-macos"
					? [
							"--build",
						]
					: [];
			for (const failure of [
				"FAIL_PACK",
				"FAIL_VERIFY",
			]) {
				await expect(
					runFn(
						command,
						{
							[failure]: "1",
						},
						args,
					),
				).rejects.toThrow();
				await expect(
					readFile(join(root, ".out/desktop/game/game.serapack")),
				).rejects.toThrow();
			}
			await expect(
				runFn(command, {}, [
					...args,
					"--project",
					"game/missing-project",
				]),
			).rejects.toThrow();
			for (const file of [
				"dev-launch.json",
				"preview-launch",
				"package-invocations",
			]) {
				await expect(readFile(join(root, file))).rejects.toThrow();
			}
		},
	);

	it("switches source directories without assigning their names as gameplay identity or retaining old bundles", async () => {
		await runFn("build");
		await cp(join(root, "game/serakki"), join(root, "game/demo location"), {
			recursive: true,
		});
		await rm(join(root, "game/demo location/build"), {
			recursive: true,
		});
		await writeFile(
			join(root, "game/demo location/game.json"),
			JSON.stringify({
				meta: {
					id: "different-game-id",
				},
			}),
		);
		await runFn(
			"build",
			{
				SERAKKI_MODE: "game",
			},
			[
				"--mini",
				"demo location",
			],
		);
		expect(await readFile(join(root, "compiled-mode"), "utf8")).toBe("mini\n");
		expect(await readFile(join(root, ".out/desktop/game/game.serapack"))).toEqual(
			await readFile(join(root, "game/demo location/build/different-game-id.serapack")),
		);
		await appendFile(join(root, "game/demo location/project.json"), "changed");
		await expect(
			runFn(
				"build",
				{
					FAIL_PACK: "1",
				},
				[
					"--mini",
					"demo location",
				],
			),
		).rejects.toThrow();
		await expect(readFile(join(root, ".out/desktop/game/game.serapack"))).rejects.toThrow();
		await expect(
			runFn("build", {}, [
				"--project",
				"game/missing-project",
			]),
		).rejects.toThrow();
		await expect(readFile(join(root, ".out/desktop/game/game.serapack"))).rejects.toThrow();
	});

	it("prepares release packaging once from a prebuilt pack and stops before packaging if admission fails", async () => {
		const input = join(root, "cached.serapack");
		await writeFile(input, "prebuilt release bytes");
		await writeFile(join(root, ".out/desktop/stale-output"), "stale");
		await rm(join(root, "game"), {
			recursive: true,
		});
		const env = {
			SERAKKI_MODE: "mini",
			SERAKKI_PREBUILT_SERAPACK: input,
		};
		await runFn("package-linux", env);
		expect(await readFile(join(root, "compiled-mode"), "utf8")).toBe("mini\n");
		expect(await readFile(join(root, "electron-vite-invocations"), "utf8")).toBe("build\n");
		await expect(readFile(join(root, ".out/desktop/stale-output"))).rejects.toThrow();
		await expect(readFile(join(root, "pack-invocations.jsonl"))).rejects.toThrow();
		expect(
			await readFile(
				join(root, ".out/desktop/release/linux-unpacked/resources/game/game.serapack"),
				"utf8",
			),
		).toBe("prebuilt release bytes");
		for (const file of [
			"EULA.md",
			"PRIVACY.md",
		]) {
			expect(
				await readFile(
					join(root, ".out/desktop/release/linux-unpacked/resources/licenses", file),
				),
			).toEqual(await readFile(join(root, file)));
		}
		const invocation = await readFile(join(root, "package-invocations"), "utf8");
		expect(invocation).toBe(
			"--config electron-builder.yml --linux AppImage --x64 --publish never\n",
		);
		await expect(
			runFn("package-linux", {
				...env,
				FAIL_VERIFY: "1",
			}),
		).rejects.toThrow();
		expect(await readFile(join(root, "package-invocations"), "utf8")).toBe(invocation);
	});

	it("rejects a package whose legal bytes differ from the compiled handoff", async () => {
		const input = join(root, "cached.serapack");
		await writeFile(input, "prebuilt release bytes");
		await expect(
			runFn("package-linux", {
				SERAKKI_MODE: "mini",
				SERAKKI_PREBUILT_SERAPACK: input,
				TAMPER_LEGAL: "1",
			}),
		).rejects.toThrow();
		expect(
			await readFile(
				join(root, ".out/desktop/release/linux-unpacked/resources/licenses/EULA.md"),
				"utf8",
			),
		).toBe(`${await readFile(join(root, "EULA.md"), "utf8")}changed`);
	});

	it("reuses one compilation for different Serapacks and stops packaging on admission failure", async () => {
		await runFn("desktop:build", {
			SERAKKI_MODE: "mini",
		});
		await rm(join(root, "game"), {
			recursive: true,
		});
		const input = join(root, "arbitrary release filename.serapack");
		for (const bytes of [
			"first project signed bytes",
			"second project signed bytes",
		]) {
			await writeFile(input, bytes);
			await runFn(
				"package-linux",
				{
					SERAKKI_MODE: "mini",
					SERAKKI_PREBUILT_SERAPACK: input,
				},
				[
					"--reuse-desktop",
				],
			);
			expect(
				await readFile(
					join(root, ".out/desktop/release/linux-unpacked/resources/game/game.serapack"),
				),
			).toEqual(await readFile(input));
		}
		expect(await readFile(join(root, "electron-vite-invocations"), "utf8")).toBe("build\n");
		expect(await readFile(join(root, "vite-invocations"), "utf8")).toBe("build\n");
		await expect(readFile(join(root, "pack-invocations.jsonl"))).rejects.toThrow();
		const packaged = await readFile(join(root, "package-invocations"), "utf8");
		await expect(
			runFn(
				"package-linux",
				{
					SERAKKI_MODE: "mini",
					SERAKKI_PREBUILT_SERAPACK: input,
					FAIL_VERIFY: "1",
				},
				[
					"--reuse-desktop",
				],
			),
		).rejects.toThrow();
		expect(await readFile(join(root, "package-invocations"), "utf8")).toBe(packaged);
		await expect(readFile(join(root, ".out/desktop/game/game.serapack"))).rejects.toThrow();
	});

	it("rejects incomplete and wrong-version compiled output before reuse touches release staging", async () => {
		await runFn("desktop:build");
		const release = join(root, ".out/desktop/release/previous-release");
		await mkdir(join(root, ".out/desktop/release"), {
			recursive: true,
		});
		await writeFile(release, "previous release");
		const input = join(root, "cached.serapack");
		await writeFile(input, "prebuilt bytes");
		for (const file of [
			".out/desktop/build/main/index.js",
			".out/desktop/build/main/cli/serakki.js",
			".out/desktop/build/preload/index.cjs",
			".out/desktop/build/renderer/index.html",
			".out/desktop/legal/EULA.md",
			".out/desktop/legal/PRIVACY.md",
			".output/server/index.mjs",
		]) {
			const bytes = await readFile(join(root, file));
			await rm(join(root, file));
			await expect(
				runFn(
					"package-linux",
					{
						SERAKKI_PREBUILT_SERAPACK: input,
					},
					[
						"--reuse-desktop",
					],
				),
			).rejects.toThrow(`Missing compiled desktop file: ${file}`);
			await writeFile(join(root, file), bytes);
		}
		await writeFile(join(root, "package.json"), '{"version":"0.5.2-dev.2"}');
		await expect(
			runFn(
				"package-linux",
				{
					SERAKKI_PREBUILT_SERAPACK: input,
				},
				[
					"--reuse-desktop",
				],
			),
		).rejects.toThrow("does not match repository version");
		expect(await readFile(release, "utf8")).toBe("previous release");
		await expect(readFile(join(root, "package-invocations"))).rejects.toThrow();
		expect(await readFile(join(root, "electron-vite-invocations"), "utf8")).toBe("build\n");
	});

	it("packages both canonical packs in the full application without source files or repacking", async () => {
		await runFn("desktop:build");
		await rm(join(root, "game"), {
			recursive: true,
		});
		const primary = join(root, "main signed bytes.serapack");
		const mini = join(root, "serakki-mini.serapack");
		await writeFile(primary, "exact primary signed bytes");
		await writeFile(mini, "exact Mini signed bytes");
		const env = {
			SERAKKI_MODE: "game",
			SERAKKI_PREBUILT_SERAPACK: primary,
			SERAKKI_PREBUILT_MINI_SERAPACK: mini,
		};
		await runFn("package-linux", env, [
			"--reuse-desktop",
		]);
		const output = ".out/desktop/release/linux-unpacked/resources/game";
		expect(await readFile(join(root, output, "game.serapack"))).toEqual(
			await readFile(primary),
		);
		expect(await readFile(join(root, output, "serakki-mini.serapack"))).toEqual(
			await readFile(mini),
		);
		await expect(readFile(join(root, "pack-invocations.jsonl"))).rejects.toThrow();
		expect(await readFile(join(root, "electron-vite-invocations"), "utf8")).toBe("build\n");
		await expect(
			runFn(
				"package-linux",
				{
					...env,
					TAMPER_MINI: "1",
				},
				[
					"--reuse-desktop",
				],
			),
		).rejects.toThrow();
	});

	it("verifies a cached pack without checking out authored game files", async () => {
		const cached = join(root, ".ci-cache/serakki.serapack");
		await mkdir(join(root, ".ci-cache"));
		await writeFile(cached, "cached pack");
		await rm(join(root, "game/serakki"), {
			recursive: true,
		});
		await runFn("game:pack", {
			SERAKKI_PREBUILT_SERAPACK: cached,
		});
		expect(await readFile(join(root, ".out/desktop/game/game.serapack"), "utf8")).toBe(
			"cached pack",
		);
		await expect(
			runFn("game:pack", {
				SERAKKI_PREBUILT_SERAPACK: cached,
				FAIL_VERIFY: "1",
			}),
		).rejects.toThrow();
	});

	it("hashes content and membership, excluding Notes and build output", async () => {
		const initial = await fingerprintFn();
		expect(initial).toMatch(/^[a-f0-9]{64}$/);
		await writeFile(join(root, "game/serakki/notes/note.json"), "note");
		await mkdir(join(root, "game/serakki/build"));
		await writeFile(join(root, artifact), "old build");
		expect(await fingerprintFn()).toBe(initial);
		let previous = initial;
		for (const file of [
			"src/builder.ts",
			"game/serakki/game.json",
			"package-lock.json",
			"game/serakki/artwork/a space.avif",
			"game/serakki/music/theme.ogg",
			"game/serakki/music/theme.json",
			"game/serakki/sfx/click.ogg",
			"game/serakki/sfx/click.json",
		]) {
			await appendFile(join(root, file), "changed");
			const current = await fingerprintFn();
			expect(current).not.toBe(previous);
			previous = current;
		}
		await rename(
			join(root, "game/serakki/artwork/a space.avif"),
			join(root, "game/serakki/artwork/renamed.avif"),
		);
		const renamed = await fingerprintFn();
		expect(renamed).not.toBe(previous);
		await rm(join(root, "game/serakki/artwork/renamed.avif"));
		expect(await fingerprintFn()).not.toBe(renamed);
		// Each fingerprint launches the real Bash pipeline; Windows process startup needs headroom.
	}, 30_000);

	it("builds without empty libraries and invalidates reuse when a library gains resources", async () => {
		for (const directory of [
			"items",
			"artwork",
			"image",
			"music",
			"sfx",
		]) {
			await rm(join(root, "game/serakki", directory), {
				recursive: true,
			});
		}
		await runFn("game:pack");
		expect((await runFn("game:pack")).stdout).toContain("Serapack unchanged");
		expect(await countFn()).toBe(1);

		await mkdir(join(root, "game/serakki/music"));
		await writeFile(join(root, "game/serakki/music/theme.ogg"), "music bytes");
		await writeFile(join(root, "game/serakki/music/theme.json"), '{"title":"Theme"}');
		await runFn("game:pack");
		expect(await countFn()).toBe(2);
	});

	it("rejects a non-directory library instead of reusing a valid cached package", async () => {
		await rm(join(root, "game/serakki/music"), {
			recursive: true,
		});
		await runFn("game:pack");
		await writeFile(join(root, "game/serakki/music"), "invalid library root");

		await expect(runFn("game:pack")).rejects.toThrow("Expected source directory");
		expect(await countFn()).toBe(1);
	});

	it("skips only intact builds and rebuilds after source changes or damaged cache", async () => {
		await runFn("game:pack");
		expect((await runFn("game:pack")).stdout).toContain("Serapack unchanged");
		expect(await countFn()).toBe(1);
		await writeFile(join(root, "game/serakki/project.json"), '{"revision":1}');
		await runFn("game:pack");
		expect(await countFn()).toBe(2);
		await appendFile(join(root, "src/builder.ts"), "changed");
		await runFn("game:pack");
		expect(await countFn()).toBe(3);
		await writeFile(join(root, artifact), "damaged");
		await runFn("game:pack");
		expect(await countFn()).toBe(4);
		await writeFile(join(root, `${artifact}.cache`), "malformed");
		await runFn("game:pack");
		expect(await countFn()).toBe(5);
		await rm(join(root, artifact));
		await runFn("game:pack");
		expect(await countFn()).toBe(6);
	});

	it("revalidates audio sidecar removal and corruption instead of reusing a valid build", async () => {
		await runFn("game:pack");
		const previousArtifact = await readFile(join(root, artifact), "utf8");
		const previousCache = await readFile(join(root, `${artifact}.cache`), "utf8");
		await rm(join(root, "game/serakki/music/theme.json"));
		// The compiler owns pair validation; this boundary must reach it despite a cached pack.
		await expect(
			runFn("game:pack", {
				FAIL_PACK: "1",
			}),
		).rejects.toThrow();
		expect(await countFn()).toBe(2);
		expect(await readFile(join(root, artifact), "utf8")).toBe(previousArtifact);
		expect(await readFile(join(root, `${artifact}.cache`), "utf8")).toBe(previousCache);

		await writeFile(join(root, "game/serakki/music/theme.json"), '{"name":"Theme"}');
		await writeFile(join(root, "game/serakki/sfx/click.json"), "{invalid");
		await expect(
			runFn("game:pack", {
				FAIL_PACK: "1",
			}),
		).rejects.toThrow();
		expect(await countFn()).toBe(3);
		expect(await readFile(join(root, artifact), "utf8")).toBe(previousArtifact);
		expect(await readFile(join(root, `${artifact}.cache`), "utf8")).toBe(previousCache);
	});

	it("does not publish a reuse record after a failed build or verification", async () => {
		await expect(
			runFn("game:pack", {
				FAIL_PACK: "1",
			}),
		).rejects.toThrow();
		await expect(readFile(join(root, `${artifact}.cache`))).rejects.toThrow();
		await expect(
			runFn("game:pack", {
				FAIL_VERIFY: "1",
			}),
		).rejects.toThrow();
		await expect(readFile(join(root, `${artifact}.cache`))).rejects.toThrow();
	});

	it("keeps verification on hits and bypasses reuse for an active writer and release signing", async () => {
		await runFn("game:pack");
		await expect(
			runFn("game:pack", {
				FAIL_VERIFY: "1",
			}),
		).rejects.toThrow();
		expect(await countFn()).toBe(1);
		for (const marker of [
			"editor.lock",
		]) {
			await mkdir(join(root, "game/serakki", marker));
			await runFn("game:pack");
			await rm(join(root, "game/serakki", marker), {
				recursive: true,
			});
		}
		expect(await countFn()).toBe(2);
		await runFn("game:pack", {
			SERAKKI_RELEASE_SIGN: "1",
			SERAKKI_EXPECTED_PROVENANCE: "official",
		});
		await runFn("game:pack", {
			SERAKKI_RELEASE_SIGN: "1",
			SERAKKI_EXPECTED_PROVENANCE: "official",
		});
		expect(await countFn()).toBe(4);
		expect(
			(await readFile(join(root, "pack-invocations.jsonl"), "utf8"))
				.trim()
				.split("\n")
				.map((line) => JSON.parse(line))
				.slice(-2),
		).toEqual([
			{
				cli: "compiled",
				project: "game/serakki",
				signed: true,
			},
			{
				cli: "compiled",
				project: "game/serakki",
				signed: true,
			},
		]);
	});
});
