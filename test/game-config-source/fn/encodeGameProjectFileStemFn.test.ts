import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { GameProjectItemSchemaReference } from "~/game-config-source/constant/GameProjectReference";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { parseGameSourceFileFx } from "~/game-config-source/fx/parseGameSourceFileFx";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";

describe("encodeGameProjectFileStemFn", () => {
	it("preserves canonical filenames for valid project identities", () => {
		expect(encodeGameProjectFileStemFn("project")).toBe("project");
		expect(encodeGameProjectFileStemFn("project.build")).toBe("project%2Ebuild");
		expect(encodeGameProjectFileStemFn("literal~%20")).toBe("literal~%2520");
		expect(encodeGameProjectFileStemFn("game / č")).toBe("game%20%2F%20%C4%8D");
		expect(encodeGameProjectFileStemFn("emoji-🎮")).toBe("emoji-%F0%9F%8E%AE");
	});

	it("keeps portable filenames distinct under case folding and device-name admission", () => {
		const identities = [
			"serakki",
			"Serakki",
			"SERAKKI",
			"con",
			"Con",
			"%63on",
			"com1",
			"COM1",
			"game*",
			"game%2A",
			"game%2a",
		];
		const stems = identities.map(encodeGameProjectFileStemFn);
		expect(new Set(stems.map((stem) => stem.toLowerCase())).size).toBe(identities.length);
		expect(encodeGameProjectFileStemFn("Serakki")).toBe("%53erakki");
		expect(encodeGameProjectFileStemFn("con")).toBe("%63on");
		expect(encodeGameProjectFileStemFn("com1")).toBe("%63om1");
		expect(encodeGameProjectFileStemFn("game*")).toBe("game%2A");
		expect(encodeGameProjectFileStemFn("game%2A")).toBe("game%252%41");
	});

	it("keeps every UTF-16 identity encodable and collision-safe", () => {
		expect(encodeGameProjectFileStemFn("\ud800")).toBe("%ED%A0%80");
		expect(encodeGameProjectFileStemFn("\udc00")).toBe("%ED%B0%80");
		expect(encodeGameProjectFileStemFn("\ud800")).not.toBe(
			encodeGameProjectFileStemFn("\ufffd"),
		);
		expect(encodeGameProjectFileStemFn("\ud800")).not.toBe(
			encodeGameProjectFileStemFn("\u00ed\u00a0\u0080"),
		);
		expect(encodeGameProjectFileStemFn("\ud800")).not.toBe(
			encodeGameProjectFileStemFn("%ED%A0%80"),
		);
		expect(encodeGameProjectFileStemFn("\ud800")).not.toBe(
			encodeGameProjectFileStemFn("\udc00"),
		);
	});

	it("keeps canonical item path admission total for every schema-valid UID", () => {
		const uid = "\ud800";
		const result = Effect.runSync(
			parseGameSourceFileFx({
				path: "/game/items/%ED%A0%80.json",
				relative: "items/%ED%A0%80.json",
				source: JSON.stringify({
					$schema: GameProjectItemSchemaReference,
					item: {
						...editorTestPayload.config.items.water,
						uid,
					},
				}),
			}),
		);

		expect(result.diagnostics).toEqual([]);
		expect(result.source?.value.items?.[uid]?.uid).toBe(uid);
	});
});
