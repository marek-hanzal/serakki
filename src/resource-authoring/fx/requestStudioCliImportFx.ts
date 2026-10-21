import { StudioRuntimeMetadataSchema } from "~/application-runtime/schema/StudioRuntimeMetadataSchema";
import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import { StudioCliImportResultSchema } from "~/resource-authoring/schema/StudioCliImportResultSchema";
import { type StudioCliImportSchema } from "~/resource-authoring/schema/StudioCliImportSchema";
const isMissingFileFn = (cause: unknown) =>
	typeof cause === "object" && cause !== null && "code" in cause && cause.code === "ENOENT";

/** Falls back only before dispatch, when no live application owns the endpoint. */
export const requestStudioCliImportFx = Effect.fn("requestStudioCliImportFx")(
	({
		runtimeMetadataPath,
		request,
	}: {
		readonly runtimeMetadataPath: string;
		readonly request: StudioCliImportSchema.Type;
	}) =>
		Effect.tryPromise({
			try: async () => {
				let raw: string;
				try {
					raw = await readFile(runtimeMetadataPath, "utf8");
				} catch (cause) {
					if (isMissingFileFn(cause)) return null;
					throw cause;
				}
				const endpoint = StudioRuntimeMetadataSchema.parse(JSON.parse(raw));
				try {
					process.kill(endpoint.pid, 0);
				} catch (cause) {
					if (
						typeof cause === "object" &&
						cause !== null &&
						"code" in cause &&
						cause.code === "ESRCH"
					)
						return null;
					throw cause;
				}
				// After dispatch, an uncertain response must never retry through another writer.
				const response = await fetch(
					`http://127.0.0.1:${endpoint.port}/api/studio/cli-import`,
					{
						method: "POST",
						headers: {
							authorization: `Bearer ${endpoint.token}`,
							"content-type": "application/json",
						},
						body: JSON.stringify(request),
					},
				);
				if (!response.ok)
					throw new Error(
						`Studio import failed (${response.status}): ${await response.text()}`,
					);
				return StudioCliImportResultSchema.parse(await response.json());
			},
			catch: (cause) => cause,
		}),
);
