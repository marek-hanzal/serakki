import { execFile } from "node:child_process";
import { chmod, copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

const execFileFn = promisify(execFile);
const changelog = "Release notes with `AVIF`, literal $HOME and český text.\n";
let root: string;
let headSha: string;
let releaseInput: string;
let editor: string;
const gitFn = (...args: string[]) =>
	execFileFn("git", args, {
		cwd: root,
	});
const callsFn = async () => {
	const text = await readFile(join(root, ".mock/calls.jsonl"), "utf8");
	return text
		.trim()
		.split("\n")
		.filter(Boolean)
		.map((line) => z.array(z.string()).parse(JSON.parse(line)));
};
const releaseFn = (tag = "v1.2.3-dev.1", ...args: string[]) => {
	const command = execFileFn(
		"bash",
		[
			"Argcfile.sh",
			"release",
			tag,
			...args,
		],
		{
			cwd: root,
			env: {
				...process.env,
				SERAKKI_MISE_ACTIVE: "1",
				EDITOR: editor,
				EDITED_CHANGELOG: changelog,
				PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
			},
		},
	);
	command.child.stdin?.end(releaseInput);
	return command;
};
const commitFn = async () => {
	await gitFn("add", "-A");
	await gitFn("commit", "-qm", "Release fixture");
	headSha = (await gitFn("rev-parse", "HEAD")).stdout.trim();
};

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-release-request-"));
	for (const folder of [
		"bin",
		".mock",
		"changelog",
	])
		await mkdir(join(root, folder));
	await copyFile(resolve("Argcfile.sh"), join(root, "Argcfile.sh"));
	await copyFile(resolve("test/scripts/releaseRequest.test/gh.mjs"), join(root, "bin/gh"));
	await chmod(join(root, "bin/gh"), 0o755);
	await copyFile(
		resolve("test/scripts/releaseRequest.test/editor.mjs"),
		join(root, "bin/release editor.mjs"),
	);
	await writeFile(join(root, "changelog/TEMPLATE.md"), "Template release notes\n");
	await writeFile(
		join(root, "package.json"),
		JSON.stringify({
			name: "release-fixture",
			version: "0.5.0",
			private: true,
		}),
	);
	await writeFile(
		join(root, "package-lock.json"),
		JSON.stringify({
			name: "release-fixture",
			version: "0.5.0",
			lockfileVersion: 3,
			packages: {
				"": {
					name: "release-fixture",
					version: "0.5.0",
				},
			},
		}),
	);
	releaseInput = "";
	editor = `node "${join(root, "bin/release editor.mjs")}" --wait`;
	await writeFile(join(root, ".gitignore"), "bin/\n.mock/\n.out/\norigin.git/\n");
	for (const tag of [
		"v1.2.3",
		"v1.2.3-dev.1",
	])
		await writeFile(join(root, "changelog", `${tag}.md`), changelog);
	await writeFile(join(root, ".mock/calls.jsonl"), "");
	await writeFile(join(root, ".mock/state.json"), "{}");
	await gitFn("init", "-q", "-b", "main");
	await gitFn("config", "user.email", "fixture@example.invalid");
	await gitFn("config", "user.name", "Release fixture");
	await commitFn();
	await gitFn("init", "-q", "--bare", "origin.git");
	await gitFn("remote", "add", "origin", join(root, "origin.git"));
	await gitFn("push", "-qu", "origin", "main");
});

afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("repository hosted release request", () => {
	it("commits a new saved changelog together with the version before tagging and dispatch", async () => {
		releaseInput = "\n";
		await releaseFn("v1.2.4");
		expect(await readFile(join(root, ".mock/editor-template.md"), "utf8")).toBe(
			"Template release notes\n",
		);
		const released = (await gitFn("rev-parse", "HEAD")).stdout.trim();
		expect(released).not.toBe(headSha);
		expect((await gitFn("show", "HEAD:changelog/v1.2.4.md")).stdout).toBe(changelog);
		expect(
			(await gitFn("diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD")).stdout,
		).toBe("changelog/v1.2.4.md\npackage-lock.json\npackage.json\n");
		expect(JSON.parse(await readFile(join(root, "package.json"), "utf8")).version).toBe(
			"1.2.4",
		);
		expect((await gitFn("log", "-1", "--format=%B")).stdout.trimEnd()).toBe(
			changelog.trimEnd(),
		);
		expect((await gitFn("rev-parse", "v1.2.4^{commit}")).stdout.trim()).toBe(released);
		expect((await gitFn("ls-remote", "origin", "refs/heads/main")).stdout).toContain(released);
		expect(await callsFn()).toHaveLength(1);
	});

	it.each([
		[
			"declined",
			"n\n",
		],
		[
			"unanswered",
			"",
		],
	])("keeps a %s draft without commit, tag, push or dispatch", async (_, input) => {
		releaseInput = input;
		const result = releaseFn("v1.2.4");
		if (input === "")
			await expect(result).rejects.toMatchObject({
				code: 1,
			});
		else await result;
		expect(await readFile(join(root, "changelog/v1.2.4.md"), "utf8")).toBe(changelog);
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(headSha);
		expect(JSON.parse(await readFile(join(root, "package.json"), "utf8")).version).toBe(
			"0.5.0",
		);
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect((await gitFn("ls-remote", "origin", "refs/heads/main")).stdout).toContain(headSha);
		expect(await callsFn()).toEqual([]);
	});

	it.each([
		[
			"editor failure",
			{
				editorExit: 7,
			},
			7,
		],
		[
			"unrelated editor changes",
			{
				editorChangesCheckout: true,
			},
			1,
		],
	])("stops on %s before committing or publishing", async (_, state, code) => {
		releaseInput = "Y\n";
		await writeFile(join(root, ".mock/state.json"), JSON.stringify(state));
		await expect(releaseFn("v1.2.4")).rejects.toMatchObject({
			code,
		});
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(headSha);
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect(await callsFn()).toEqual([]);
	});

	it("requires the exact committed changelog before tag, push or dispatch", async () => {
		await rm(join(root, "changelog/v1.2.3-dev.1.md"));
		await writeFile(join(root, "changelog/1.2.3-dev.1.md"), changelog);
		await commitFn();
		await writeFile(join(root, "changelog/v1.2.3-dev.1.md"), changelog);
		await expect(releaseFn()).rejects.toThrow(/clean main/);
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect((await gitFn("ls-remote", "--tags", "origin")).stdout).toBe("");
		expect(await callsFn()).toEqual([]);
	});

	it("rejects a committed directory at the changelog path before tag, push or dispatch", async () => {
		const path = join(root, "changelog/v1.2.3.md");
		await rm(path);
		await mkdir(path);
		await writeFile(join(path, "notes.md"), changelog);
		await commitFn();
		expect((await gitFn("cat-file", "-t", "HEAD:changelog/v1.2.3.md")).stdout.trim()).toBe(
			"tree",
		);
		await expect(releaseFn("v1.2.3")).rejects.toMatchObject({
			code: 1,
		});
		expect((await gitFn("tag", "--list")).stdout).toBe("");
		expect((await gitFn("ls-remote", "--tags", "origin")).stdout).toBe("");
		expect(await callsFn()).toEqual([]);
	});

	it.each([
		"v1.2.3",
		"v1.2.3-dev.1",
	])("commits the existing notes and version for %s before hosted publication", async (tag) => {
		const result = await releaseFn(tag);
		const released = (await gitFn("rev-parse", "HEAD")).stdout.trim();
		expect(released).not.toBe(headSha);
		expect((await gitFn("rev-parse", `${tag}^{commit}`)).stdout.trim()).toBe(released);
		const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
		const lock = JSON.parse(await readFile(join(root, "package-lock.json"), "utf8"));
		expect([
			manifest.version,
			lock.version,
			lock.packages[""].version,
		]).toEqual([
			tag.slice(1),
			tag.slice(1),
			tag.slice(1),
		]);
		expect((await gitFn("log", "-1", "--format=%B")).stdout.trimEnd()).toBe(
			changelog.trimEnd(),
		);
		expect((await gitFn("ls-remote", "--tags", "origin", `refs/tags/${tag}`)).stdout).toContain(
			released,
		);
		const calls = await callsFn();
		expect(calls).toHaveLength(1);
		expect(calls[0]).toEqual(
			expect.arrayContaining([
				"api",
				"POST",
				"repos/marek-hanzal/serakki/actions/workflows/release.yml/dispatches",
				"X-GitHub-Api-Version: 2026-03-10",
				`ref=${tag}`,
				`inputs[release_tag]=${tag}`,
				".workflow_run_id",
			]),
		);
		expect(result.stdout).toContain("https://github.com/marek-hanzal/serakki/actions/runs/999");
	});

	it("refuses an existing immutable tag at another commit", async () => {
		await gitFn("tag", "v1.2.3-dev.1");
		await writeFile(join(root, "changelog/v1.2.3.md"), "Another release\n");
		await commitFn();
		await expect(releaseFn()).rejects.toThrow(/immutable|another commit/);
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(headSha);
		expect(JSON.parse(await readFile(join(root, "package.json"), "utf8")).version).toBe(
			"0.5.0",
		);
		expect(await callsFn()).toEqual([]);
		expect((await gitFn("ls-remote", "--tags", "origin")).stdout).toBe("");
	});

	it("uses the selected ref even when its version is lower than the current manifest", async () => {
		for (const filename of [
			"package.json",
			"package-lock.json",
		]) {
			const path = join(root, filename);
			await writeFile(path, (await readFile(path, "utf8")).replaceAll("0.5.0", "9.9.9"));
		}
		await commitFn();
		await releaseFn("v1.2.3");
		expect(JSON.parse(await readFile(join(root, "package.json"), "utf8")).version).toBe(
			"1.2.3",
		);
		expect(await callsFn()).toHaveLength(1);
	});

	it("retries dispatch after failure without moving the already pushed tag", async () => {
		await writeFile(
			join(root, ".mock/state.json"),
			JSON.stringify({
				dispatchFails: true,
			}),
		);
		await expect(releaseFn()).rejects.toThrow("Workflow dispatch failed");
		const released = (await gitFn("rev-parse", "HEAD")).stdout.trim();
		expect((await gitFn("rev-parse", "v1.2.3-dev.1^{commit}")).stdout.trim()).toBe(released);
		await writeFile(join(root, ".mock/state.json"), "{}");
		await releaseFn();
		expect((await gitFn("rev-parse", "v1.2.3-dev.1^{commit}")).stdout.trim()).toBe(released);
		expect((await gitFn("rev-parse", "HEAD")).stdout.trim()).toBe(released);
		expect(await callsFn()).toHaveLength(2);
	});

	it("waits only when requested and watches the returned run in the source repository", async () => {
		await releaseFn("v1.2.3-dev.1", "--wait");
		expect(await callsFn()).toHaveLength(2);
		expect((await callsFn())[1]).toEqual([
			"run",
			"watch",
			"999",
			"--repo",
			"marek-hanzal/serakki",
			"--exit-status",
		]);
	});

	it("propagates the hosted release result when waiting", async () => {
		await writeFile(
			join(root, ".mock/state.json"),
			JSON.stringify({
				watchExit: 13,
			}),
		);
		await expect(releaseFn("v1.2.3-dev.1", "--wait")).rejects.toMatchObject({
			code: 13,
		});
		expect((await callsFn())[1]).toEqual([
			"run",
			"watch",
			"999",
			"--repo",
			"marek-hanzal/serakki",
			"--exit-status",
		]);
	});
});
