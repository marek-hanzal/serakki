import { describe, expect, it } from "vitest";

import { encodeGameProjectFileStemFn } from "~/game-directory/fn/encodeGameProjectFileStemFn";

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
			"serakkiStudio",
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
});
