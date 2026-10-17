import {
	GetObjectCommand,
	ListObjectsV2Command,
	PutObjectCommand,
	S3Client,
} from "@aws-sdk/client-s3";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { refreshStoragePackCatalogFx } from "~/pack-catalog/fx/refreshStoragePackCatalogFx";
import { PackCatalogSchema } from "~/pack-catalog/schema/PackCatalogSchema";
import { packFn } from "./readPackCatalogFx.test/fixture";

const channels = [
	"public",
	"premium",
	"community",
];
const storage = channels.map((channel) => ({
	url: `https://${channel}.example.test`,
	endpoint: "https://de-s3.storage.bunnycdn.com",
	region: "de",
	bucket: `fixture-${channel}`,
	key: `fixture-${channel}-storage-password`,
}));

const prepareFn = () => {
	const events: string[] = [];
	const publications: PutObjectCommand[] = [];
	const bodies = new Map(
		channels.map((channel) => [
			channel,
			JSON.stringify(packFn(channel)),
		]),
	);
	let failedUpload: string | undefined;
	const sendFn = vi
		.spyOn(S3Client.prototype, "send")
		.mockImplementation(async (command: unknown) => {
			if (command instanceof PutObjectCommand) {
				events.push(`put:${command.input.Bucket}`);
				publications.push(command);
				if (command.input.Bucket === failedUpload)
					throw new Error("fixture upload failure");
				return {};
			}
			if (command instanceof ListObjectsV2Command) {
				events.push(`list:${command.input.Bucket}`);
				const channel = channels.find(
					(value) => `fixture-${value}` === command.input.Bucket,
				);
				return {
					CommonPrefixes: [
						{
							Prefix: `${channel}/`,
						},
					],
				};
			}
			if (command instanceof GetObjectCommand) {
				events.push(`get:${command.input.Bucket}:${command.input.Key}`);
				const channel = channels.find(
					(value) => `fixture-${value}` === command.input.Bucket,
				);
				if (channel === undefined) throw new Error("Unknown fixture source");
				const body =
					command.input.Key === "catalog.json"
						? JSON.stringify({
								serakki: SerakkiAppVersion,
								channel,
							})
						: bodies.get(channel);
				return {
					Body: {
						transformToWebStream: () =>
							new Blob([
								body ?? "",
							]).stream(),
					},
				};
			}
			throw new Error("Unexpected storage operation");
		});
	const purgeFn = vi.fn<typeof fetch>(async () => {
		events.push("purge");
		return new Response(null, {
			status: 200,
		});
	});
	vi.stubGlobal("fetch", purgeFn);
	return {
		events,
		publications,
		bodies,
		sendFn,
		purgeFn,
		failUploadFn: (bucket: string) => {
			failedUpload = bucket;
		},
	};
};

const refreshFn = () => Effect.runPromise(refreshStoragePackCatalogFx(storage).pipe(Effect.scoped));

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

it("admits all current sources before publishing public cards without using account-level purge authority", async () => {
	const fixture = prepareFn();
	const destroyFn = vi.spyOn(S3Client.prototype, "destroy");
	const urls = await refreshFn();
	expect(urls).toEqual(
		channels.map((channel) => `https://${channel}.example.test/catalog/games.json`),
	);
	expect(fixture.events.indexOf("put:fixture-public")).toBeGreaterThan(
		fixture.events.indexOf("get:fixture-community:community/pack.json"),
	);
	expect(fixture.publications).toHaveLength(3);
	for (const [index, publication] of fixture.publications.entries()) {
		const channel = channels[index];
		expect(publication.input).toMatchObject({
			Bucket: `fixture-${channel}`,
			Key: "catalog/games.json",
			ContentType: "application/json; charset=utf-8",
			CacheControl: "public, max-age=60",
		});
		if (typeof publication.input.Body !== "string") throw new Error("Expected JSON body");
		const snapshot = PackCatalogSchema.parse(JSON.parse(publication.input.Body));
		expect(snapshot).toMatchObject({
			url: `https://${channel}.example.test/`,
			channel,
			games: [
				{
					projectId: channel,
					title: channel,
					packUrl: `https://${channel}.example.test/${channel}/pack.json`,
					coverUrl: `https://${channel}.example.test/catalog/${"a".repeat(64)}.avif`,
				},
			],
		});
		expect(publication.input.Body).not.toContain("storage-password");
		expect(publication.input.Body).not.toContain('"config"');
	}
	expect(fixture.purgeFn).not.toHaveBeenCalled();
	expect(destroyFn).toHaveBeenCalledTimes(6);
});

it("fails an invalid later source before any write and starts discovery fresh on an operator rerun", async () => {
	const fixture = prepareFn();
	fixture.bodies.set(
		"community",
		JSON.stringify({
			...packFn("community"),
			serakki: "999.0.0",
		}),
	);
	await expect(refreshFn()).rejects.toThrow("Could not read the pack catalog");
	expect(fixture.publications).toHaveLength(0);
	expect(fixture.purgeFn).not.toHaveBeenCalled();
	fixture.bodies.set("community", JSON.stringify(packFn("community", "Updated after failure")));
	await refreshFn();
	expect(fixture.events.filter((event) => event === "list:fixture-public")).toHaveLength(2);
	expect(fixture.publications.at(-1)?.input.Body).toContain("Updated after failure");
});

it("stops after the first rejected upload without retrying, purging or writing later sources", async () => {
	const fixture = prepareFn();
	fixture.failUploadFn("fixture-premium");
	await expect(refreshFn()).rejects.toThrow();
	expect(fixture.publications.map((command) => command.input.Bucket)).toEqual([
		"fixture-public",
		"fixture-premium",
	]);
	expect(fixture.purgeFn).not.toHaveBeenCalled();
});
