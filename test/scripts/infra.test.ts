import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { backend, prepareDeployFn, prepareFixtureFn } from "./infra.test/prepareFixture";

const execFileFn = promisify(execFile);
let root: string;
const CallSchema = z.object({
	args: z.array(z.string()),
	env: z.record(z.string(), z.string()),
});
const runFn = (command: string, args: string[] = [], env: NodeJS.ProcessEnv = {}) => {
	const child = execFileFn(
		process.platform === "darwin" ? "/bin/bash" : "bash",
		[
			"Argcfile.sh",
			command,
			...args,
		],
		{
			cwd: root,
			env: {
				...process.env,
				...env,
				SERAKKI_MISE_ACTIVE: "1",
				SERAKKI_INFRA_FIXTURE: root,
				PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
			},
		},
	);
	child.child.stdin?.end();
	return child;
};
const callsFn = async () =>
	(await readFile(join(root, "calls.jsonl"), "utf8"))
		.split("\n")
		.filter(Boolean)
		.map((line) => CallSchema.parse(JSON.parse(line)));

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-infra-"));
	await prepareFixtureFn(root);
});

afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("Bunny infrastructure command admission", () => {
	it("checks every public HTTPS target with the platform's Bash", async () => {
		await prepareDeployFn(root);
		await runFn("web-smoke", [
			"dev",
		]);
		const requests = (await callsFn()).filter((call) => call.args[0] === "curl");
		expect(requests.map((call) => call.args.at(-1))).toEqual([
			"https://dev.example.test/",
			"https://my.dev.example.test/",
			"https://studio.dev.example.test/",
			"https://game.dev.example.test/",
			"https://api.dev.example.test/health",
		]);
	});
	it("pins the requested workspace and removes inherited debug/auto-approve/credential overrides", async () => {
		await runFn(
			"infra-apply",
			[
				"prod",
			],
			{
				TF_WORKSPACE: "dev",
				TF_LOG: "TRACE",
				TF_CLI_ARGS_apply: "-auto-approve",
				TF_DATA_DIR: "/wrong/backend",
				AWS_PROFILE: "wrong-account",
				AWS_ENDPOINT_URL: "https://wrong.example",
				AWS_ACCESS_KEY_ID: "wrong-key",
				BUNNYNET_API_KEY: "wrong-provider",
			},
		);
		expect(await callsFn()).toEqual([
			{
				args: [
					"-chdir=infra/app",
					"workspace",
					"select",
					"prod",
				],
				env: {
					AWS_ACCESS_KEY_ID: "fixture-state",
					BUNNYNET_API_KEY: "fixture-provider-key",
				},
			},
			{
				args: [
					"-chdir=infra/app",
					"apply",
				],
				env: {
					TF_WORKSPACE: "prod",
					AWS_ACCESS_KEY_ID: "fixture-state",
					BUNNYNET_API_KEY: "fixture-provider-key",
				},
			},
		]);
	});

	it("rejects a backend with the right bucket/key but another S3 endpoint before Terraform runs", async () => {
		await writeFile(
			join(root, "infra/app/.terraform/terraform.tfstate"),
			JSON.stringify({
				backend: {
					...backend,
					config: {
						...backend.config,
						endpoints: {
							s3: "https://wrong.example",
						},
					},
				},
			}),
		);
		await expect(
			runFn("infra-plan", [
				"dev",
			]),
		).rejects.toThrow("Backend missing or mismatched");
		expect(await callsFn()).toEqual([]);
	});

	it("rejects an unsupported workspace and keeps mutating-command help read-only", async () => {
		await expect(
			runFn("infra-apply", [
				"default",
			]),
		).rejects.toThrow("<dev|prod>");
		await runFn("infra-bootstrap-create", [
			"--help",
		]);
		await runFn("infra-apply", [
			"--help",
		]);
		expect(await callsFn()).toEqual([]);
	});

	it("refuses to overwrite encrypted credentials before prompting or importing", async () => {
		const existing = await readFile(join(root, "infra/secrets.enc.json"), "utf8");
		await expect(runFn("infra-secrets-init")).rejects.toThrow("Secrets already exist");
		expect(await readFile(join(root, "infra/secrets.enc.json"), "utf8")).toBe(existing);
		expect(await callsFn()).toEqual([]);
	});

	it("refuses the coordinated deploy before cloud access when a hosted entry is missing", async () => {
		await expect(
			runFn("deploy", [
				"dev",
			]),
		).rejects.toThrow("Web deployment is not ready");
		expect(await callsFn()).toEqual([]);
	});

	it("refuses cloud publication when the pinned provider binary was modified", async () => {
		await prepareDeployFn(root);
		await writeFile(
			join(
				root,
				"provider/build/mirror/registry.terraform.io/marek-hanzal/neon/1.0.0/linux_amd64/terraform-provider-neon_v1.0.0",
			),
			"modified-provider",
		);
		await expect(
			runFn("deploy", [
				"dev",
			]),
		).rejects.toThrow("Neon provider binary missing or changed");
		expect(
			(await callsFn()).some(
				(call) => call.args[0] === "bunny" || call.args[0] === "-chdir=infra/app",
			),
		).toBe(false);
	});

	it("propagates provider admission failure through API smoke command substitution", async () => {
		await writeFile(
			join(
				root,
				"provider/build/mirror/registry.terraform.io/marek-hanzal/neon/1.0.0/linux_amd64/terraform-provider-neon_v1.0.0",
			),
			"modified-provider",
		);
		await expect(
			runFn("api-smoke", [
				"dev",
			]),
		).rejects.toThrow("Neon provider binary missing or changed");
		expect(await callsFn()).toEqual([]);
	});

	it("restores missing pinned script source without replacing the existing Neon checkout", async () => {
		await rename(join(root, "script-provider"), join(root, "script-provider-origin"));
		const configPath = join(root, "infra/script-provider.json");
		const config = JSON.parse(await readFile(configPath, "utf8"));
		await writeFile(
			configPath,
			JSON.stringify({
				...config,
				repository: "script-provider-origin",
			}),
		);
		await runFn("infra-provider-install");
		const restored = await readFile(
			join(
				root,
				"script-provider/build/mirror/registry.terraform.io/marek-hanzal/script/1.0.0/linux_amd64/terraform-provider-script_v1.0.0",
			),
			"utf8",
		);
		expect(restored).toBe("fixture-provider");
		const configText = await readFile(join(root, ".out/terraform/provider.tfrc"), "utf8");
		expect(configText).toContain("registry.terraform.io/marek-hanzal/script");
		expect(
			(await callsFn()).filter(
				(call) => call.args[0] === "mise" && call.args.includes("crossbuild"),
			),
		).toHaveLength(2);
	});

	it("clones the maintained Neon branch and builds its exact pin instead of branch HEAD", async () => {
		await rename(join(root, "provider"), join(root, "provider-origin"));
		const configPath = join(root, "infra/provider.json");
		const config = JSON.parse(await readFile(configPath, "utf8"));
		await writeFile(
			configPath,
			JSON.stringify({
				...config,
				repository: "provider-origin",
			}),
		);
		await runFn("infra-provider-install");
		const providerCheckout = await realpath(join(root, "provider"));
		const gitCalls = (await readFile(join(root, "git-calls.jsonl"), "utf8"))
			.split("\n")
			.filter(Boolean)
			.map((line) => z.array(z.string()).parse(JSON.parse(line)));
		expect(gitCalls).toEqual([
			[
				"clone",
				"--no-checkout",
				"--branch",
				"codex/serakki",
				"provider-origin",
				"provider",
			],
			[
				"-C",
				"provider",
				"checkout",
				"--detach",
				"fixture-commit",
			],
			[
				"-C",
				providerCheckout,
				"fetch",
				"--no-tags",
				"origin",
				"codex/serakki",
			],
			[
				"-C",
				providerCheckout,
				"merge-base",
				"--is-ancestor",
				"fixture-commit",
				"FETCH_HEAD",
			],
		]);
		expect((await callsFn()).filter((call) => call.args.includes("crossbuild"))).toHaveLength(
			2,
		);
	});

	it("rejects a pin outside the maintained branch before building either provider", async () => {
		await expect(
			runFn("infra-provider-install", [], {
				FAIL_PROVIDER_BRANCH_CONTAINS_PIN: "1",
			}),
		).rejects.toThrow("The pinned Neon provider commit is not on codex/serakki");
		expect(await callsFn()).toEqual([]);
	});

	it("rejects a changed standalone provider before cloud access", async () => {
		await prepareDeployFn(root);
		await writeFile(
			join(
				root,
				"script-provider/build/mirror/registry.terraform.io/marek-hanzal/script/1.0.0/linux_amd64/terraform-provider-script_v1.0.0",
			),
			"changed",
		);
		await expect(
			runFn("deploy", [
				"dev",
			]),
		).rejects.toThrow("Script provider binary missing or changed");
		expect(
			(await callsFn()).some(
				(call) => call.args[0] === "bunny" || call.args[0] === "-chdir=infra/app",
			),
		).toBe(false);
	});

	it("keeps static publication behind a successful Terraform apply", async () => {
		await prepareDeployFn(root);
		await expect(
			runFn(
				"deploy",
				[
					"dev",
				],
				{
					FAIL_TERRAFORM_APPLY: "1",
				},
			),
		).rejects.toThrow();
		const calls = await callsFn();
		expect(calls.some((call) => call.args.includes("apply"))).toBe(true);
		expect(calls.some((call) => call.args[0] === "bunny" || call.args[0] === "curl")).toBe(
			false,
		);
	});

	it("keeps the local listener behind successful migration execution", async () => {
		await expect(
			runFn("web-api-preview", [], {
				DATABASE_URL: "postgres://fixture",
				FAIL_LOCAL_MIGRATION: "1",
			}),
		).rejects.toThrow();
		const builds = (await callsFn()).filter((call) => call.args[0] === "vite");
		expect(builds).toHaveLength(1);
		expect(builds[0]?.args).toContain("src/application-build/config/MigrationViteConfig.ts");
	});

	it.each([
		"api",
		"migration",
	])("keeps failed %s builds ahead of every upload", async (target) => {
		await prepareDeployFn(root);
		await expect(
			runFn(
				"deploy",
				[
					"dev",
				],
				{
					FAIL_WEB_BUILD: target,
				},
			),
		).rejects.toThrow();
		expect((await callsFn()).some((call) => call.args[0] === "bunny")).toBe(false);
	});

	it("stops before HTML and cache purge when a background asset upload fails", async () => {
		await prepareDeployFn(root);
		await expect(
			runFn(
				"deploy",
				[
					"dev",
				],
				{
					FAIL_WEB_UPLOAD: "asset.js",
					MULTI_WEB_UPLOAD: "1",
				},
			),
		).rejects.toThrow();
		const calls = await callsFn();
		expect(
			(await readFile(join(root, "settled-uploads.txt"), "utf8")).trim().split("\n"),
		).toHaveLength(3);
		expect(calls.some((call) => call.args[0] === "bunny" && call.args.includes("upload"))).toBe(
			true,
		);
		expect(
			calls.some(
				(call) =>
					call.args[0] === "bunny" &&
					(call.args.includes("index.html") || call.args[1] === "api"),
			),
		).toBe(false);
		expect(
			calls.some(
				(call) =>
					call.args[0] === "curl" && call.args.at(-1)?.endsWith("/publication/activate"),
			),
		).toBe(false);
	});

	it("keeps HTML unpublished when API publication activation fails after complete media upload", async () => {
		await prepareDeployFn(root);
		await expect(
			runFn(
				"deploy",
				[
					"dev",
				],
				{
					FAIL_WEB_ACTIVATION: "1",
				},
			),
		).rejects.toThrow();
		const calls = await callsFn();
		expect(
			calls.some(
				(call) =>
					call.args[0] === "curl" && call.args.at(-1)?.endsWith("/publication/activate"),
			),
		).toBe(true);
		expect(
			calls.some(
				(call) =>
					call.args[0] === "bunny" &&
					(call.args.includes("index.html") || call.args[1] === "api"),
			),
		).toBe(false);
	});

	it("builds without decrypted credentials and uploads all assets before HTML across all four sites", async () => {
		await prepareDeployFn(root);
		await runFn("deploy", [
			"dev",
		]);
		const calls = await callsFn();
		const builds = calls.filter((call) => call.args[0] === "vite");
		expect(builds).toHaveLength(7);
		expect(builds.every((call) => call.env.BUNNYNET_API_KEY === undefined)).toBe(true);
		const uploads = calls.filter(
			(call) => call.args[0] === "bunny" && call.args[1] === "storage",
		);
		expect(uploads.map((call) => call.args[call.args.indexOf("--to") + 1])).toEqual([
			"asset.js",
			"asset.js",
			"asset.js",
			"asset.js",
			`content/publication-receipts/${createHash("sha256").update("{}").digest("hex")}.json`,
			"index.html",
			"index.html",
			"index.html",
			"index.html",
		]);
		expect(uploads.map((call) => call.args[call.args.indexOf("--zone") + 1])).toEqual([
			"100",
			"101",
			"102",
			"103",
			"103",
			"100",
			"101",
			"102",
			"103",
		]);
		const activation = calls.findIndex(
			(call) =>
				call.args[0] === "curl" && call.args.at(-1)?.endsWith("/publication/activate"),
		);
		const receipt = calls.findIndex(
			(call) =>
				call.args.includes("upload") &&
				call.args.some((value) => value.includes("content/publication-receipts/")),
		);
		const firstHtml = calls.findIndex(
			(call) => call.args.includes("upload") && call.args.includes("index.html"),
		);
		expect(activation).toBeGreaterThan(receipt);
		expect(firstHtml).toBeGreaterThan(activation);
		expect(calls.slice(-4).map((call) => call.args[2])).toEqual([
			"POST",
			"POST",
			"POST",
			"POST",
		]);
	});
});
