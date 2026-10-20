import { createHash } from "node:crypto";
import { createWriteStream, openAsBlob } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Effect } from "effect";
import { z } from "zod";
import { type ReleaseDownloadSchema } from "~/release-download/schema/ReleaseDownloadSchema";
const storageFilesSchema = z.array(
	z.object({
		ObjectName: z.string(),
		Length: z.number().int().nonnegative(),
		Checksum: z.string().nullish(),
		IsDirectory: z.boolean(),
	}),
);

/** One edition owns a bounded, retryable apply. No remote deletion or release-history mirror. */
export const syncReleaseDownloadsFx = (props: {
	readonly files: readonly ReleaseDownloadSchema.Type[];
	readonly token: string;
	readonly storage: string;
	readonly key: string;
}) =>
	Effect.acquireUseRelease(
		Effect.tryPromise(() => mkdtemp(join(tmpdir(), "serakki-download-"))),
		(directory) =>
			Effect.tryPromise(async (signal) => {
				const listFn = async () => {
					const response = await fetch(props.storage, {
						headers: {
							AccessKey: props.key,
						},
						redirect: "error",
						signal,
					});
					if (response.status === 404) return [];
					if (!response.ok)
						throw new Error(`Bunny download listing returned ${response.status}.`);
					return storageFilesSchema.parse(await response.json());
				};
				const existing = await listFn();
				const transferred: string[] = [];
				for (const file of props.files) {
					const current = existing.find((object) => object.ObjectName === file.name);
					if (
						current &&
						!current.IsDirectory &&
						current.Length === file.size &&
						current.Checksum?.toLowerCase() === file.sha256
					)
						continue;
					const path = join(directory, file.name);
					let response = await fetch(
						`https://api.github.com/repos/marek-hanzal/serakki/releases/assets/${file.id}`,
						{
							headers: {
								Authorization: `Bearer ${props.token}`,
								Accept: "application/octet-stream",
							},
							redirect: "manual",
							signal,
						},
					);
					// GitHub's expiring body URL never enters state; its host never receives the API credential.
					if (response.status === 302) {
						const location = response.headers.get("location");
						if (!location || new URL(location).protocol !== "https:")
							throw new Error("Invalid GitHub asset redirect.");
						await response.body?.cancel();
						response = await fetch(location, {
							redirect: "error",
							signal,
						});
					}
					if (!response.ok || !response.body)
						throw new Error(
							`GitHub installer ${file.name} returned ${response.status}.`,
						);
					const hash = createHash("sha256");
					let size = 0;
					const reader = response.body.getReader();
					await pipeline(
						Readable.from(
							(async function* () {
								try {
									while (true) {
										const chunk = await reader.read();
										if (chunk.done) break;
										size += chunk.value.byteLength;
										if (size > file.size)
											throw new Error(`Oversized installer ${file.name}.`);
										hash.update(chunk.value);
										yield chunk.value;
									}
								} finally {
									await reader.cancel();
									reader.releaseLock();
								}
							})(),
						),
						createWriteStream(path, {
							flags: "wx",
						}),
						{
							signal,
						},
					);
					if (size !== file.size || hash.digest("hex") !== file.sha256)
						throw new Error(`Installer integrity failed for ${file.name}.`);
					// The body is verified on disk before any destination write. Blob streams without buffering the installer in RAM.
					const uploaded = await fetch(new URL(file.name, props.storage), {
						method: "PUT",
						headers: {
							AccessKey: props.key,
							Checksum: file.sha256.toUpperCase(),
							"Content-Type": "application/octet-stream",
						},
						body: await openAsBlob(path),
						redirect: "error",
						signal,
					});
					await uploaded.body?.cancel();
					if (!uploaded.ok)
						throw new Error(
							`Bunny installer ${file.name} upload returned ${uploaded.status}.`,
						);
					const confirmed = (await listFn()).find(
						(object) => object.ObjectName === file.name,
					);
					if (
						!confirmed ||
						confirmed.IsDirectory ||
						confirmed.Length !== file.size ||
						confirmed.Checksum?.toLowerCase() !== file.sha256
					)
						throw new Error(`Bunny did not confirm installer ${file.name}.`);
					transferred.push(file.name);
					await rm(path);
				}
				return transferred;
			}),
		(directory) =>
			Effect.promise(() =>
				rm(directory, {
					recursive: true,
					force: true,
				}),
			),
	);
