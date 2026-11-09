import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import {
	type McpServer,
	ResourceNotFoundError,
	ResourceTemplate,
} from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

const reportRoot = "serakki://validation-report";
const reportMimeType = "application/json";
const maxReports = 16;
const maxReportBytes = 256 * 1024;

/** Owns immutable evidence for one MCP listener lifetime. */
export const createValidationReportsFx = Effect.fn("createValidationReportsFx")(function* (
	readProjectContextFn: () => string | undefined,
	readProjectContextEpochFn: () => number,
) {
	const listenerId = yield* yield* RuntimeIdentityFx;
	const reports = new Map<
		string,
		{
			epoch: number;
			projectId: string;
			revision: number;
			text: string;
		}
	>();
	return {
		publishFx: (epoch, projectId, revision, text) =>
			Effect.sync(() => {
				if (projectId !== readProjectContextFn() || epoch !== readProjectContextEpochFn())
					return {
						reportUnavailable: "The active project changed during validation.",
					};
				if (Buffer.byteLength(text, "utf8") > maxReportBytes)
					return {
						reportUnavailable: "The validation report exceeds 256 KiB.",
					};
				const hash = createHash("sha256")
					.update(listenerId)
					.update("\0")
					.update(String(epoch))
					.update("\0")
					.update(text)
					.digest("hex");
				const reportUri = `${reportRoot}/r-${revision}/${hash}`;
				if (!reports.has(reportUri)) {
					if (reports.size === maxReports) {
						const oldest = reports.keys().next().value;
						if (oldest !== undefined) reports.delete(oldest);
					}
					reports.set(reportUri, {
						epoch,
						projectId,
						revision,
						text,
					});
				}
				return {
					reportUri,
				};
			}),
		registerFx: (server) =>
			Effect.sync(() => {
				server.registerResource(
					"validation-report",
					new ResourceTemplate(`${reportRoot}/r-{revision}/{hash}`, {
						list: () => {
							const projectId = readProjectContextFn();
							const epoch = readProjectContextEpochFn();
							return {
								resources: Array.from(reports)
									.filter(
										([, report]) =>
											report.projectId === projectId &&
											report.epoch === epoch,
									)
									.map(([uri, { revision }]) => ({
										name: `Validation report for revision ${revision}`,
										uri,
									})),
							};
						},
					}),
					{
						mimeType: reportMimeType,
					},
					(uri) => {
						const report = reports.get(uri.href);
						if (
							report === undefined ||
							report.projectId !== readProjectContextFn() ||
							report.epoch !== readProjectContextEpochFn()
						)
							throw new ResourceNotFoundError(uri.href);
						return {
							contents: [
								{
									uri: uri.href,
									mimeType: reportMimeType,
									text: report.text,
								},
							],
						};
					},
				);
			}),
	} satisfies createValidationReportsFx.Output;
});

export namespace createValidationReportsFx {
	export interface Output {
		readonly publishFx: (
			epoch: number,
			projectId: string,
			revision: number,
			text: string,
		) => Effect.Effect<
			| {
					reportUri: string;
			  }
			| {
					reportUnavailable: string;
			  }
		>;
		readonly registerFx: (server: McpServer) => Effect.Effect<void>;
	}
}
