import { GetObjectCommand, S3ServiceException, type S3Client } from "@aws-sdk/client-s3";
import { Effect } from "effect";

/** Storage metadata and manifest reads share a finite request and streamed byte limit. */
export const readStoragePackObjectFx = (
	s3: S3Client,
	bucket: string,
	key: string,
	limit: number,
	optional = false,
) =>
	Effect.tryPromise(async (signal) => {
		const requestSignal = AbortSignal.any([
			signal,
			AbortSignal.timeout(10_000),
		]);
		const object = await s3
			.send(
				new GetObjectCommand({
					Bucket: bucket,
					Key: key,
				}),
				{
					abortSignal: requestSignal,
				},
			)
			.catch((cause: unknown) => {
				if (
					optional &&
					cause instanceof S3ServiceException &&
					cause.$metadata.httpStatusCode === 404
				)
					return undefined;
				throw cause;
			});
		if (object === undefined) return undefined;
		if (object.Body === undefined) throw new Error("Storage returned no manifest body.");
		const reader = object.Body.transformToWebStream().getReader();
		const cancelFn = () => {
			void reader.cancel().catch(() => undefined);
		};
		requestSignal.addEventListener("abort", cancelFn, {
			once: true,
		});
		const chunks: Uint8Array[] = [];
		let length = 0;
		try {
			while (true) {
				requestSignal.throwIfAborted();
				const chunk = await reader.read();
				if (chunk.done) break;
				length += chunk.value.byteLength;
				if (length > limit) throw new Error("Storage manifest exceeds its limit.");
				chunks.push(chunk.value);
			}
		} finally {
			requestSignal.removeEventListener("abort", cancelFn);
			await reader.cancel();
		}
		requestSignal.throwIfAborted();
		const bytes = new Uint8Array(length);
		let offset = 0;
		for (const chunk of chunks) {
			bytes.set(chunk, offset);
			offset += chunk.byteLength;
		}
		return bytes;
	});
