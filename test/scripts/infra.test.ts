import { execFile } from "node:child_process";
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

const execFileFn = promisify(execFile);
let root: string;
const backend = {
	type: "s3",
	config: {
		bucket: "fixture-state",
		key: "app/terraform.tfstate",
		region: "de",
		endpoints: {
			s3: "https://de-s3.storage.bunnycdn.com",
		},
		workspace_key_prefix: "workspaces",
	},
};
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

const prepareDeployFn = async () => {
	await writeFile(
		join(root, "infra/app.json"),
		JSON.stringify({
			prefix: "fixture",
			domain: "example.test",
			dns: {
				dev: {
					site: "dev",
					my: "my.dev",
					studio: "studio.dev",
					game: "game.dev",
					api: "api.dev",
				},
			},
		}),
	);
	for (const target of [
		"site",
		"my",
		"studio",
		"game",
		"api",
	]) {
		await mkdir(join(root, "web", target), {
			recursive: true,
		});
		await writeFile(join(root, "web", target, "index.html"), "<html>Hello</html>");
	}
	await writeFile(join(root, "infra/app/functions.tf"), "# Future provider integration fixture");
};

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-infra-"));
	await mkdir(join(root, "bin"));
	await mkdir(join(root, "infra/app/.terraform"), {
		recursive: true,
	});
	await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
	await writeFile(join(root, "calls.jsonl"), "");
	await writeFile(
		join(root, "infra/backend.json"),
		JSON.stringify({
			bucket: "fixture-state",
			region: "de",
		}),
	);
	await writeFile(
		join(root, "infra/app/.terraform/terraform.tfstate"),
		JSON.stringify({
			backend,
		}),
	);
	await writeFile(
		join(root, "infra/secrets.enc.json"),
		JSON.stringify({
			BUNNYNET_API_KEY: "fixture-provider-key",
			NEON_API_KEY: "fixture-neon-key",
			AWS_ACCESS_KEY_ID: "fixture-state",
			AWS_SECRET_ACCESS_KEY: "fixture-state-secret",
			AWS_REGION: "de",
			TF_VAR_state_zone_id: "7",
		}),
	);
	for (const tool of [
		"sops",
		"terraform",
		"vite",
		"tsx",
		"tsc",
		"depcruise",
		"bunny",
		"curl",
	]) {
		const destination = join(root, "bin", tool);
		await copyFile(resolve("test/scripts/infra.test/command.mjs"), destination);
		await chmod(destination, 0o755);
	}
});

afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("Bunny infrastructure command admission", () => {
	it("checks every public HTTPS target with the platform's Bash", async () => {
		await prepareDeployFn();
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

	it("refuses cloud publication while the Neon Terraform integration is absent", async () => {
		await prepareDeployFn();
		await rm(join(root, "infra/app/functions.tf"));
		await expect(
			runFn("deploy", [
				"dev",
			]),
		).rejects.toThrow("Deployment awaits Neon provider integration");
		expect(
			(await callsFn()).some(
				(call) => call.args[0] === "bunny" || call.args[0] === "-chdir=infra/app",
			),
		).toBe(false);
	});

	it("keeps failed builds ahead of every upload", async () => {
		await prepareDeployFn();
		await expect(
			runFn(
				"deploy",
				[
					"dev",
				],
				{
					FAIL_WEB_BUILD: "api",
				},
			),
		).rejects.toThrow();
		expect((await callsFn()).some((call) => call.args[0] === "bunny")).toBe(false);
	});

	it("builds without decrypted credentials and uploads all assets before HTML across all four sites", async () => {
		await prepareDeployFn();
		await runFn("deploy", [
			"dev",
		]);
		const calls = await callsFn();
		const builds = calls.filter((call) => call.args[0] === "vite");
		expect(builds).toHaveLength(3);
		expect(builds.every((call) => call.env.BUNNYNET_API_KEY === undefined)).toBe(true);
		const uploads = calls.filter(
			(call) => call.args[0] === "bunny" && call.args[1] === "storage",
		);
		expect(uploads.map((call) => call.args[call.args.indexOf("--to") + 1])).toEqual([
			"asset.js",
			"index.html",
			"index.html",
			"index.html",
			"index.html",
		]);
		expect(uploads.map((call) => call.args[call.args.indexOf("--zone") + 1])).toEqual([
			"fixture-dev-site",
			"fixture-dev-site",
			"fixture-dev-my",
			"fixture-dev-studio",
			"fixture-dev-game",
		]);
		expect(calls.slice(-4).map((call) => call.args[2])).toEqual([
			"POST",
			"POST",
			"POST",
			"POST",
		]);
	});
});
