// @vitest-environment jsdom
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import type { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { createFixtureFn } from "~test/remote-filesystem/fx/createRemoteFileSystemFx.test/fixture";
import { createRepositoryFx } from "./createRemoteProjectRepositoryFx.test/storage";

it("isolates project read, snapshot and discovered-key failures while retaining healthy projects", async () => {
	const objects = new Map<string, Uint8Array>();
	for (let index = 0; index < 3; index += 1) {
		const id = `project-${String(index).padStart(2, "0")}`;
		const root = `studio/projects/${id}/`;
		const snapshot = {
			serakki: studioTestPayload.serakki,
			revision: 1,
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...studioTestPayload.config,
				meta: {
					...studioTestPayload.config.meta,
					id,
					title: id,
				},
			},
			resources: studioTestPayload.resources.map(({ uid, type }) => ({
				uid,
				type,
				title: uid,
			})),
			notes: {},
		} satisfies ProjectSchema.Type;
		objects.set(`${root}project.json`, new TextEncoder().encode(JSON.stringify(snapshot)));
		for (const resource of studioTestPayload.resources) {
			objects.set(`${root}${resource.type}/${resource.uid}.avif`, resource.bytes);
			objects.set(`${root}${resource.type}/${resource.uid}.pack.avif`, resource.bytes);
		}
	}
	const invalidPaths = [
		"studio/projects/../project.json",
	];
	for (const path of invalidPaths) objects.set(path, Uint8Array.of(1));
	const dataFetchFn = vi.fn<typeof fetch>(async (input) => {
		const url = new URL(String(input));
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
		if (path === "studio/projects/project-00/project.json")
			return new Response(null, {
				status: 403,
			});
		if (path === "studio/projects/project-02/project.json") return new Response("{broken");
		return new Response(Uint8Array.from(objects.get(path) ?? []));
	});
	const { fileSystem } = await createFixtureFn(dataFetchFn);
	const repository = await Effect.runPromise(createRepositoryFx(fileSystem));
	const catalog = await Effect.runPromise(repository.listProjectsFx);
	const valid = catalog.filter((entry) => entry.type === "valid");
	expect(valid.map(({ project }) => project.projectId)).toEqual([
		"project-01",
	]);
	expect(catalog.filter((entry) => entry.type === "invalid").map(({ root }) => root)).toEqual([
		"studio/projects/project-00/",
		"studio/projects/project-02/",
		...invalidPaths.map((path) => path.slice(0, -"project.json".length)),
	]);
	const before = dataFetchFn.mock.calls.length;
	expect((await Effect.runPromise(repository.readProjectFx("project-01")))?.projectId).toBe(
		"project-01",
	);
	expect(dataFetchFn).toHaveBeenCalledTimes(before);
	const direct = await Effect.runPromise(createRepositoryFx(fileSystem));
	expect((await Effect.runPromise(direct.readProjectFx("project-01")))?.projectId).toBe(
		"project-01",
	);
});
