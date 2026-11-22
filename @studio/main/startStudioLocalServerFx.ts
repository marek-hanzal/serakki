import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";
import type { redactDiagnosticPathsFn } from "~/diagnostics/fn/redactDiagnosticPathsFn";
import { installLocalServerAdmissionFx } from "~studio/server/fx/installLocalServerAdmissionFx";
import { readStudioLocalBackendFx } from "~studio/server/fx/readStudioLocalBackendFx";
import { randomBytes } from "node:crypto";
import { unlinkSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Effect } from "effect";
import { isMatching } from "ts-pattern";
import { startLocalStartServerFx } from "~electron/main/startLocalStartServerFx";
import type { LocalServerAdmission } from "~studio/server/service/LocalServerAdmission";

/** CLI, MCP, health and media routes own their admission instead of the launch cookie. */
const isPublicPathFn = (pathname: string) =>
	pathname === "/api/health" ||
	pathname === "/api/studio/cli-import" ||
	pathname === "/api/studio/board" ||
	pathname === "/api/mcp" ||
	pathname === "/api/mcp/status" ||
	/^\/api\/artworks\/[^/]+\/preview$/u.test(pathname) ||
	pathname === "/api/artworks/atlas" ||
	/^\/api\/board\/screenshots\/[A-Za-z0-9_-]{32}\.png$/u.test(pathname);

export namespace startStudioLocalServerFx {
	export interface Props {
		readonly argv: readonly string[];
		readonly root: string;
		readonly runtimeMetadataPath: string;
		readonly pathRoots?: readonly redactDiagnosticPathsFn.Root[];
		readonly cliImport?: Omit<LocalServerAdmission, "token">;
	}
}

/** Game's local Start listener plus Studio's CLI admission and its discoverable runtime metadata. */
export const startStudioLocalServerFx = Effect.fn("startStudioLocalServerFx")(function* ({
	argv,
	root,
	runtimeMetadataPath,
	cliImport,
	pathRoots,
}: startStudioLocalServerFx.Props) {
	const server = yield* startLocalStartServerFx({
		argv,
		defaultPort: 32310,
		root,
		readLocalBackendFx: readStudioLocalBackendFx,
		isPublicPathFn,
		pathRoots,
	});
	// The token reaches CLI clients only through the metadata published below.
	const apiToken = randomBytes(32).toString("hex");
	const uninstallAdmissionFn = yield* installLocalServerAdmissionFx({
		token: apiToken,
		importFn: cliImport?.importFn,
		replaceArtworkFn: cliImport?.replaceArtworkFn,
		boardCommandsFn: cliImport?.boardCommandsFn,
	});
	const runtimeMetadataPublished = yield* Effect.tryPromise(async () => {
		await mkdir(dirname(runtimeMetadataPath), {
			recursive: true,
		});
		await writeFile(
			runtimeMetadataPath,
			JSON.stringify({
				port: server.port,
				pid: process.pid,
				token: apiToken,
			}),
			{
				mode: 0o600,
			},
		);
	}).pipe(
		Effect.as(true),
		// Studio discovery cannot make gameplay depend on writable Studio storage.
		Effect.catch((cause) =>
			Effect.sync(() => {
				console.error(
					"Serakki Studio runtime metadata could not be published.",
					formatApplicationDiagnosticTextFn({
						value: cause,
						pathRoots,
					}),
				);
				return false;
			}),
		),
	);
	return {
		origin: server.origin,
		closeFn: () => {
			uninstallAdmissionFn();
			server.closeFn();
			if (!runtimeMetadataPublished) return;
			try {
				unlinkSync(runtimeMetadataPath);
			} catch (cause) {
				if (
					!isMatching(
						{
							code: "ENOENT",
						},
						cause,
					)
				)
					console.error(
						"Serakki Studio runtime metadata cleanup failed.",
						formatApplicationDiagnosticTextFn({
							value: cause,
							pathRoots,
						}),
					);
			}
		},
	};
});
