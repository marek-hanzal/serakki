// @vitest-environment jsdom
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import type { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createFixtureFn } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.test/fixture";
import { createRepositoryFx } from "./createRemoteProjectRepositoryFx.test/storage";

it("loads 65 signable projects in two batches and isolates read, snapshot and discovered-key failures", async () => {
	const objects = new Map<string, Uint8Array>();
	for (let index = 0; index < 65; index += 1) {
		const id = `project-${String(index).padStart(2, "0")}`;
		const root = `editor/projects/${id}/`;
		const snapshot = {
			serakki: editorTestPayload.serakki,
			revision: 1,
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...editorTestPayload.config,
				meta: {
					...editorTestPayload.config.meta,
					id,
					title: id,
				},
			},
			resources: editorTestPayload.resources.map(({ uid, type }) => ({
				uid,
				type,
				title: uid,
			})),
			notes: {},
		} satisfies ProjectSchema.Type;
		objects.set(`${root}project.json`, new TextEncoder().encode(JSON.stringify(snapshot)));
		for (const resource of editorTestPayload.resources)
			objects.set(`${root}${resource.type}/${resource.uid}.avif`, resource.bytes);
	}
	const invalidPaths = [
		"editor/projects/../project.json",
		`editor/projects/${"é".repeat(500)}/project.json`,
	];
	for (const path of invalidPaths) objects.set(path, Uint8Array.of(1));
	const dataFetchFn = vi.fn<typeof fetch>(async (input, init) => {
		const url = new URL(String(input));
		expect(init?.method).toBe("GET");
		expect(init?.credentials).toBe("omit");
		expect(init?.cache).toBe("no-store");
		if (url.searchParams.get("list-type") === "2") {
			const contents = [
				...objects,
			]
				.map(
					([path, bytes]) =>
						`<Contents><Key>${encodeURIComponent(`alice/${path}`)}</Key><Size>${bytes.length}</Size><LastModified>2026-10-18T00:00:00Z</LastModified></Contents>`,
				)
				.join("");
			return new Response(
				`<ListBucketResult><EncodingType>url</EncodingType>${contents}<IsTruncated>false</IsTruncated></ListBucketResult>`,
			);
		}
		const path = decodeURIComponent(url.pathname.slice("/user-files/alice/".length));
		expect(path.endsWith("/project.json")).toBe(true);
		if (path === "editor/projects/project-00/project.json")
			return new Response(null, {
				status: 403,
			});
		if (path === "editor/projects/project-01/project.json")
			return new Response(null, {
				status: 404,
			});
		if (path === "editor/projects/project-02/project.json") return new Response("{}");
		if (path === "editor/projects/project-64/project.json") return new Response("{broken");
		return new Response(Uint8Array.from(objects.get(path) ?? []));
	});
	const { fileSystem, signingFetchFn } = await createFixtureFn(dataFetchFn);
	const repository = await Effect.runPromise(createRepositoryFx(fileSystem));
	const catalog = await Effect.runPromise(repository.listProjectsFx);
	const valid = catalog.filter((entry) => entry.type === "valid");
	expect(valid).toHaveLength(61);
	expect(valid.map(({ project }) => project.projectId)).toContain("project-63");
	expect(catalog.filter((entry) => entry.type === "invalid").map(({ root }) => root)).toEqual([
		"editor/projects/project-00/",
		"editor/projects/project-01/",
		"editor/projects/project-02/",
		"editor/projects/project-64/",
		...invalidPaths.map((path) => path.slice(0, -"project.json".length)),
	]);
	const metadata = signingFetchFn.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
	expect(metadata.map((request) => (Array.isArray(request) ? request.length : 1))).toEqual([
		1,
		64,
		1,
	]);
	expect(metadata[0]).toEqual({
		action: "list",
		path: "editor/projects/",
	});
	expect(metadata.slice(1).flat()).toHaveLength(65);
	expect(dataFetchFn).toHaveBeenCalledTimes(66);
	const before = dataFetchFn.mock.calls.length;
	expect((await Effect.runPromise(repository.readProjectFx("project-63")))?.projectId).toBe(
		"project-63",
	);
	expect(dataFetchFn).toHaveBeenCalledTimes(before);
});
