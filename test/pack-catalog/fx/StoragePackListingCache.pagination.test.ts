import { GetObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { createStoragePackCatalogFx } from "~/pack-catalog/fx/createStoragePackCatalogFx";
import { packFn } from "./readPackCatalogFx.test/fixture";

afterEach(() => {
	vi.restoreAllMocks();
});

it.each([
	"repeated",
	"missing",
	"empty",
])(
	"rejects a %s cursor on a truncated native listing and retries instead of caching partial membership",
	async (mode) => {
		const tokens: (string | undefined)[] = [];
		let nextToken: string | undefined;
		if (mode === "repeated") nextToken = "stalled";
		else if (mode === "empty") nextToken = "";
		let recovered = false;
		vi.spyOn(S3Client.prototype, "send").mockImplementation(async (command: unknown) => {
			if (command instanceof ListObjectsV2Command) {
				tokens.push(command.input.ContinuationToken);
				return recovered
					? {
							IsTruncated: false,
							CommonPrefixes: [
								{
									Prefix: "fresh/",
								},
							],
						}
					: {
							IsTruncated: true,
							CommonPrefixes: [
								{
									Prefix: "partial/",
								},
							],
							NextContinuationToken: nextToken,
						};
			}
			if (command instanceof GetObjectCommand) {
				const key = command.input.Key ?? "";
				const value =
					key === "catalog.json"
						? {
								serakki: SerakkiAppVersion,
								channel: "public",
							}
						: packFn(key.split("/")[0] ?? "");
				return {
					Body: {
						transformToWebStream: () =>
							new Blob([
								JSON.stringify(value),
							]).stream(),
					},
				};
			}
			throw new Error("Unexpected fixture command.");
		});
		await Effect.runPromise(
			Effect.gen(function* () {
				const catalog = yield* createStoragePackCatalogFx([
					{
						url: "https://public.example.test",
						endpoint: "https://storage.example.test",
						region: "de",
						bucket: "bucket",
						key: "fixture-readonly-password",
					},
				]);
				expect(
					yield* catalog.readFx("https://public.example.test").pipe(Effect.result),
				).toMatchObject({
					_tag: "Failure",
					failure: {
						cause: {
							cause: {
								message:
									"Storage listing did not provide a progressing continuation token.",
							},
						},
					},
				});
				recovered = true;
				expect(
					(yield* catalog.readFx("https://public.example.test")).games.map(
						({ projectId }) => projectId,
					),
				).toEqual([
					"fresh",
				]);
				expect(tokens).toEqual(
					mode === "repeated"
						? [
								undefined,
								"stalled",
								undefined,
							]
						: [
								undefined,
								undefined,
							],
				);
			}).pipe(Effect.scoped),
		);
	},
);
