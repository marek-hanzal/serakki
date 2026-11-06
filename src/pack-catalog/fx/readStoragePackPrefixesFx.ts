import { paginateListObjectsV2, type S3Client } from "@aws-sdk/client-s3";
import { Effect } from "effect";

/** Settles the complete native listing before its configured source may cache any prefixes. */
export const readStoragePackPrefixesFx = (s3: S3Client, bucket: string) =>
	Effect.tryPromise(async (signal): Promise<readonly string[]> => {
		const roots: string[] = [];
		let previousToken: string | undefined;
		for await (const page of paginateListObjectsV2(
			{
				client: s3,
				stopOnSameToken: true,
			},
			{
				Bucket: bucket,
				Delimiter: "/",
			},
			{
				abortSignal: AbortSignal.any([
					signal,
					AbortSignal.timeout(10_000),
				]),
			},
		)) {
			const token = page.NextContinuationToken;
			// The native stop-on-same-token guard can settle a truncated response without failing.
			const repeatedToken = token !== undefined && token === previousToken;
			const truncatedWithoutToken = page.IsTruncated === true && !token;
			if (repeatedToken || truncatedWithoutToken)
				throw new Error(
					"Storage listing did not provide a progressing continuation token.",
				);
			previousToken = token;
			for (const { Prefix } of page.CommonPrefixes ?? []) {
				if (
					Prefix !== undefined &&
					/^[^/]+\/$/.test(Prefix) &&
					Prefix !== "catalog/" &&
					Prefix !== "site/"
				)
					roots.push(Prefix);
			}
		}
		return roots;
	});
