import { createHash } from "node:crypto";
import { chmod, copyFile, mkdir, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

export const backend = {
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
export const prepareDeployFn = async (root: string) => {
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
					pack: "pack.dev",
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
};

export const prepareFixtureFn = async (root: string) => {
	await mkdir(join(root, "bin"));
	await mkdir(join(root, "infra/app/.terraform"), {
		recursive: true,
	});
	await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
	for (const [name, config] of [
		[
			"neon",
			"provider.json",
		],
		[
			"script",
			"script-provider.json",
		],
	]) {
		const checkout = name === "neon" ? "provider" : "script-provider";
		await mkdir(join(root, checkout, ".git"), {
			recursive: true,
		});
		const binary = join(
			root,
			checkout,
			`build/mirror/registry.terraform.io/marek-hanzal/${name}/1.0.0/linux_amd64/terraform-provider-${name}_v1.0.0`,
		);
		await mkdir(join(binary, ".."), {
			recursive: true,
		});
		await writeFile(binary, "fixture-provider");
		await writeFile(
			join(root, "infra", config),
			JSON.stringify({
				checkout,
				commit: "fixture-commit",
				...(name === "neon"
					? {
							branch: "codex/serakki",
						}
					: {}),
				source: `marek-hanzal/${name}`,
				version: "1.0.0",
				sha256: {
					linux_amd64: createHash("sha256").update("fixture-provider").digest("hex"),
				},
			}),
		);
	}
	await mkdir(join(root, "node_modules/fflate/esm"), {
		recursive: true,
	});
	for (const file of [
		"package.json",
		"esm/index.mjs",
	]) {
		await copyFile(
			resolve("node_modules/fflate", file),
			join(root, "node_modules/fflate", file),
		);
	}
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
		"git",
		"mise",
		"docker",
		"portless",
		"uname",
		"osascript",
	]) {
		const destination = join(root, "bin", tool);
		await copyFile(resolve("test/scripts/infra.test/command.mjs"), destination);
		await chmod(destination, 0o755);
	}
};
