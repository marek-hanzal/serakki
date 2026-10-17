import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { expect } from "vitest";
import { readGameDiagnosticLogSessionFx } from "~/game-incident/fx/readGameDiagnosticLogSessionFx";
import { DiagnosticLogFiles } from "~shared/DiagnosticLogMetadata";

const sessionLines = (sessionId: string) =>
	[
		{
			event: "session-started",
			applicationVersion: "0.5.2",
			packageId: "portable-game",
			contentHash: "a".repeat(64),
			gameVersion: "1.0.0",
			serakki: "0.5.2",
			restored: false,
			startedAt: "2026-10-17T12:00:00.000Z",
		},
		{
			event: "session-failed",
			source: "ui",
			error: "<redacted>",
			errorTruncated: false,
			sequence: 7,
			lastCommitted: null,
			lastCommittedTruncated: false,
			relatedItems: [],
			relatedItemsTruncated: false,
		},
	]
		.map((data) =>
			JSON.stringify({
				"@timestamp": "2026-10-17T12:00:00.000Z",
				level: "INFO",
				message: data.event,
				logger: "serakki.game.session",
				properties: {
					...data,
					sessionId,
				},
			}),
		)
		.join("\n") + "\n";

it.effect(
	"selects the newest failed session after downloaded archives receive identical mtimes",
	() =>
		Effect.scoped(
			Effect.gen(function* () {
				const directory = yield* Effect.acquireRelease(
					Effect.sync(() => mkdtempSync(join(tmpdir(), "serakki-log-order-"))),
					(path) =>
						Effect.sync(() =>
							rmSync(path, {
								recursive: true,
								force: true,
							}),
						),
				);
				for (const [filename, sessionId] of [
					[
						DiagnosticLogFiles.session,
						"newer",
					],
					[
						`${DiagnosticLogFiles.session}.1`,
						"older",
					],
				]) {
					const path = join(directory, filename);
					writeFileSync(path, sessionLines(sessionId));
					utimesSync(path, 1_700_000_000, 1_700_000_000);
				}
				const session = yield* readGameDiagnosticLogSessionFx({
					input: directory,
					requestedSessionId: undefined,
				}).pipe(Effect.provide(NodeServices.layer));
				expect(session.identity.sessionId).toBe("newer");
				expect(session.source).toMatchObject({
					fileCount: 2,
					issues: [],
				});
			}),
		),
);
