import { Buffer } from "node:buffer";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import { readSchemaDetailTextFx } from "~/authoring-mcp/tool/readSchemaDetailTextFx";

it("admits exactly 64 KiB of UTF-8 JSON and rejects the next multibyte character", () => {
	const limit = 64 * 1024;
	const overhead = Buffer.byteLength(
		JSON.stringify(
			{
				description: "",
			},
			null,
			2,
		),
	);
	const available = limit - overhead;
	const description = "ž".repeat(Math.floor(available / 2)) + "a".repeat(available % 2);
	const schema = {
		description,
	};
	const text = Effect.runSync(
		readSchemaDetailTextFx(
			{
				Root: schema,
			},
			"Root",
		),
	);
	expect(Buffer.byteLength(text, "utf8")).toBe(limit);
	expect(text).toBe(JSON.stringify(schema, null, 2));
	expect(() =>
		Effect.runSync(
			readSchemaDetailTextFx(
				{
					Root: {
						description: `${description}ž`,
					},
				},
				"Root",
			),
		),
	).toThrow("Schema response exceeds 64 KiB");
});

it("counts JSON escapes in the byte limit and preserves literal annotation references", () => {
	const schema = {
		examples: [
			{
				$ref: "Leaf",
				value: '🙂\n"\\'.repeat(2000),
			},
		],
	};
	const catalog = {
		Root: schema,
		Leaf: {
			type: "number",
		},
	};
	expect(Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 2))).toBe(
		JSON.stringify(schema, null, 2),
	);
	const escaped = {
		description: "\n".repeat(32768),
	};
	expect(() =>
		Effect.runSync(
			readSchemaDetailTextFx(
				{
					Root: escaped,
				},
				"Root",
			),
		),
	).toThrow("Schema response exceeds 64 KiB");
});

it("bounds repeated reference expansion and stops before a later target is visited", () => {
	const readLaterFn = vi.fn(() => ({
		type: "boolean",
	}));
	const catalog = {
		Root: {
			allOf: [
				{
					$ref: "Leaf",
				},
				{
					$ref: "Leaf",
				},
				{
					$ref: "Later",
				},
			],
		},
		Leaf: {
			description: "x".repeat(33000),
		},
		get Later() {
			return readLaterFn();
		},
	};
	expect(Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 0))).toBe(
		JSON.stringify(catalog.Root, null, 2),
	);
	expect(() => Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 1))).toThrow(
		"Schema response exceeds 64 KiB",
	);
	expect(readLaterFn).not.toHaveBeenCalled();
	expect(Effect.runSync(readSchemaDetailTextFx(catalog, "Leaf"))).toBe(
		JSON.stringify(catalog.Leaf, null, 2),
	);
});
