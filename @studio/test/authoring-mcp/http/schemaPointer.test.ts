import { Effect } from "effect";
import { expect, it } from "vitest";
import { readSchemaDetailTextFx } from "~studio/authoring-mcp/fx/readSchemaDetailTextFx";

it("admits exact JSON members and rejects malformed or nonexistent pointer selections", () => {
	const catalog = {
		Root: JSON.parse(
			'{"a/b":{"~key":[null,false]},"~1":"literal","":"empty","__proto__":{"value":"own"}}',
		),
	};
	const readFn = (pointer: string) =>
		JSON.parse(Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 0, pointer)));
	expect(readFn("/a~1b/~0key/0")).toBeNull();
	expect(readFn("/a~1b/~0key/1")).toBe(false);
	expect(readFn("/~01")).toBe("literal");
	expect(readFn("/")).toBe("empty");
	expect(readFn("/__proto__/value")).toBe("own");
	for (const pointer of [
		"properties",
		"#/a~1b",
		"/~",
		"/~2",
		"/missing",
		"/toString",
		"/a~1b/~0key/01",
		"/a~1b/~0key/-",
		"/a~1b/~0key/2",
		"/a~1b/~0key/length",
		"/a~1b/~0key/0/value",
	])
		expect(() => readFn(pointer), pointer).toThrow();
});

it("selects before expansion and the response budget without visiting unrelated references", () => {
	const catalog = {
		Root: {
			description: "x".repeat(70_000),
			properties: {
				value: {
					$ref: "Leaf",
					maxLength: 4,
				},
				unrelated: {
					$ref: "Unrelated",
				},
			},
		},
		Leaf: {
			type: "string",
			minLength: 3,
		},
		get Unrelated() {
			throw new Error("Unrelated reference was visited.");
		},
	};
	const selected = JSON.parse(
		Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 1, "/properties/value")),
	);
	expect(selected).toEqual({
		maxLength: 4,
		allOf: [
			{
				type: "string",
				minLength: 3,
			},
		],
	});
	expect(() => Effect.runSync(readSchemaDetailTextFx(catalog, "Root"))).toThrow(
		"Schema response exceeds 64 KiB",
	);
});

it("keeps annotation selections literal and schema-map selections expandable", () => {
	const example = {
		$ref: "Leaf",
	};
	const catalog = {
		Root: {
			properties: {
				$ref: {
					$ref: "Leaf",
					examples: [
						example,
					],
				},
			},
			examples: [
				example,
			],
		},
		Leaf: {
			type: "string",
			minLength: 3,
		},
	};
	const readFn = (pointer: string) =>
		JSON.parse(Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 2, pointer)));
	expect(readFn("/examples/0")).toEqual(example);
	expect(readFn("/properties/$ref/examples")).toEqual([
		example,
	]);
	expect(readFn("/properties")).toEqual({
		$ref: {
			examples: [
				example,
			],
			allOf: [
				{
					type: "string",
					minLength: 3,
				},
			],
		},
	});
});

it("anchors detached local references to their original schema resource", () => {
	const catalog = {
		Root: {
			type: "object",
			properties: {
				value: {
					$ref: "#/$defs/Local",
				},
			},
			$defs: {
				Local: {
					type: "string",
					minLength: 3,
				},
			},
		},
	};
	const selected = JSON.parse(
		Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 2, "/properties/value")),
	);
	expect(selected).toEqual({
		$ref: "Root#/$defs/Local",
	});
});
