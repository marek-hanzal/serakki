import { Buffer } from "node:buffer";
import { evaluate, parse } from "@swaggerexpert/json-pointer";
import { Effect } from "effect";
import { match } from "ts-pattern";

// Reference expansion and UTF-8 output share one bounded schema response.
export const schemaDetailResolveDepthLimit = 2;
const schemaDetailByteLimit = 64 * 1024;

const schemaMaps = new Set([
	"$defs",
	"definitions",
	"properties",
	"patternProperties",
	"dependentSchemas",
]);
const schemaChildren = new Set([
	"items",
	"prefixItems",
	"additionalItems",
	"contains",
	"additionalProperties",
	"unevaluatedProperties",
	"unevaluatedItems",
	"propertyNames",
	"allOf",
	"anyOf",
	"oneOf",
	"not",
	"if",
	"then",
	"else",
	"contentSchema",
]);
const schemaOverviewLeadingKeywords = new Set([
	"type",
	"$ref",
]);
const isObjectFn = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/** Selection retains schema-map and annotation context; the library owns Pointer syntax and lookup. */
const readPointerContextFn = (root: unknown, tokens: readonly string[]) => {
	let value = root;
	let context: "schema" | "map" | "literal" = "schema";
	for (const token of tokens) {
		let child: unknown;
		if (Array.isArray(value)) child = value[Number(token)];
		else if (isObjectFn(value)) child = value[token];
		if (context === "map") context = "schema";
		else if (context === "schema" && !Array.isArray(value)) {
			if (schemaMaps.has(token)) context = "map";
			else if (!schemaChildren.has(token)) context = "literal";
		}
		value = child;
	}
	return context;
};

interface SchemaScope {
	readonly depth: number;
	readonly path: ReadonlySet<string>;
	readonly resourceUid: string;
	readonly inline: boolean;
	readonly rebaseLocalRefs: boolean;
}
interface JsonToken {
	readonly text: string;
	readonly quoted?: boolean;
}

/** Only schema-position children are formatted as schemas; all other keywords retain literal JSON. */
function* schemaOverviewLinesFn(
	value: unknown,
	context: "schema" | "map" | "literal",
	label: string,
	level = 0,
	parentRequired?: readonly unknown[],
): Generator<string> {
	const indent = "  ".repeat(level);
	if (context === "literal") {
		yield `${indent}${label}: ${JSON.stringify(value)}`;
		return;
	}
	if (Array.isArray(value)) {
		yield `${indent}${label}:${value.length === 0 ? " []" : ""}`;
		for (const [index, child] of value.entries())
			yield* schemaOverviewLinesFn(child, "schema", `[${index}]`, level + 1);
		return;
	}
	if (!isObjectFn(value)) {
		const summary = match(value)
			.with(true, () => "true (accepts any value)")
			.with(false, () => "false (rejects every value)")
			.otherwise(() => JSON.stringify(value));
		yield `${indent}${label}: ${summary}`;
		return;
	}
	if (context === "map") {
		yield `${indent}${label}: ${Object.keys(value).length === 0 ? "{}" : ""}`.trimEnd();
		for (const [key, child] of Object.entries(value)) {
			let required = "";
			if (parentRequired !== undefined)
				required = parentRequired.includes(key) ? " (required)" : " (optional locally)";
			yield* schemaOverviewLinesFn(
				child,
				"schema",
				`${JSON.stringify(key)}${required}`,
				level + 1,
			);
		}
		return;
	}
	const inline: string[] = [];
	const nested: Array<
		readonly [
			string,
			unknown,
			"schema" | "map",
		]
	> = [];
	const entries = Object.entries(value).sort(
		([left], [right]) =>
			Number(!schemaOverviewLeadingKeywords.has(left)) -
			Number(!schemaOverviewLeadingKeywords.has(right)),
	);
	for (const [key, child] of entries) {
		if (schemaMaps.has(key) && isObjectFn(child))
			nested.push([
				key,
				child,
				"map",
			]);
		else if (schemaChildren.has(key) && (isObjectFn(child) || Array.isArray(child)))
			nested.push([
				key,
				child,
				"schema",
			]);
		else if (key === "type" && typeof child === "string") inline.push(child);
		else inline.push(`${key}=${JSON.stringify(child)}`);
	}
	yield `${indent}${label}: ${inline.join("; ") || "schema"}`;
	const localRequired = Array.isArray(value.required) ? value.required : [];
	for (const [key, child, childContext] of nested)
		yield* schemaOverviewLinesFn(
			child,
			childContext,
			key,
			level + 1,
			key === "properties" ? localRequired : undefined,
		);
}

/** Appends an expanded $ref target without copying the existing allOf siblings. */
function* schemaArrayTextFn(
	values: readonly unknown[],
	schemas: Readonly<Record<string, unknown>>,
	scope: SchemaScope | undefined,
	level: number,
	appended?: {
		readonly value: unknown;
		readonly scope: SchemaScope;
	},
): Generator<JsonToken> {
	yield {
		text: "[",
	};
	for (const [index, child] of values.entries()) {
		yield {
			text: `${index === 0 ? "" : ","}\n${"  ".repeat(level + 1)}`,
		};
		yield* schemaTextFn(child, schemas, scope, level + 1);
	}
	if (appended !== undefined) {
		yield {
			text: `${values.length === 0 ? "" : ","}\n${"  ".repeat(level + 1)}`,
		};
		yield* schemaTextFn(appended.value, schemas, appended.scope, level + 1);
	}
	yield {
		text: `${values.length === 0 && appended === undefined ? "" : `\n${"  ".repeat(level)}`}]`,
	};
}

/** Resolves references while emitting JSON tokens, without building an expanded document. */
function* schemaTextFn(
	value: unknown,
	schemas: Readonly<Record<string, unknown>>,
	scope: SchemaScope | undefined,
	level = 0,
	schemaMap = false,
): Generator<JsonToken> {
	if (typeof value === "string") {
		yield {
			text: value,
			quoted: true,
		};
		return;
	}
	if (Array.isArray(value)) {
		yield* schemaArrayTextFn(value, schemas, scope, level);
		return;
	}
	if (!isObjectFn(value)) {
		yield {
			text: JSON.stringify(value) ?? "null",
		};
		return;
	}
	const ref = value.$ref;
	const expand =
		scope !== undefined &&
		!schemaMap &&
		typeof ref === "string" &&
		scope.depth > 0 &&
		!scope.path.has(ref) &&
		Object.hasOwn(schemas, ref);
	const expandedScope = expand
		? {
				depth: scope.depth - 1,
				path: new Set([
					...scope.path,
					ref,
				]),
				resourceUid: ref,
				inline: true,
				rebaseLocalRefs: true,
			}
		: undefined;
	const entries = Object.entries(value).filter(
		([key, child]) =>
			child !== undefined &&
			!(expand && key === "$ref") &&
			!(scope?.inline && !schemaMap && (key === "$id" || key === "$schema")),
	);
	if (expandedScope !== undefined && entries.length === 0) {
		yield* schemaTextFn(schemas[expandedScope.resourceUid], schemas, expandedScope, level);
		return;
	}
	if (expand && !entries.some(([key]) => key === "allOf"))
		entries.push([
			"allOf",
			undefined,
		]);
	yield {
		text: "{",
	};
	for (const [index, [key, child]] of entries.entries()) {
		yield {
			text: `${index === 0 ? "" : ","}\n${"  ".repeat(level + 1)}`,
		};
		yield {
			text: key,
			quoted: true,
		};
		yield {
			text: ": ",
		};
		if (key === "allOf" && expandedScope !== undefined) {
			// $ref siblings are conjunctive. Preserve their scope, including unevaluated*.
			yield* schemaArrayTextFn(Array.isArray(child) ? child : [], schemas, scope, level + 1, {
				value: schemas[expandedScope.resourceUid],
				scope: expandedScope,
			});
		} else if (schemaMap) {
			yield* schemaTextFn(child, schemas, scope, level + 1);
		} else if (scope !== undefined && schemaMaps.has(key) && isObjectFn(child)) {
			yield* schemaTextFn(child, schemas, scope, level + 1, true);
		} else if (scope !== undefined && schemaChildren.has(key)) {
			yield* schemaTextFn(child, schemas, scope, level + 1);
		} else {
			// Annotation values remain literal data; embedded fragment refs keep their resource scope.
			const literal =
				scope?.rebaseLocalRefs &&
				key === "$ref" &&
				typeof child === "string" &&
				child.startsWith("#")
					? `${scope.resourceUid}${child}`
					: child;
			yield* schemaTextFn(literal, schemas, undefined, level + 1);
		}
	}
	yield {
		text: `${entries.length === 0 ? "" : `\n${"  ".repeat(level)}`}}`,
	};
}

/** Reads from the HTTP factory catalog without generating schemas or changing their constraints. */
export const readSchemaDetailTextFx = Effect.fn("readSchemaDetailTextFx")(
	(
		schemas: Readonly<Record<string, unknown>>,
		id: string,
		resolveDepth = 0,
		pointer = "",
		format: "json" | "text" = "json",
	) =>
		Effect.try({
			try: () => {
				if (
					!Number.isInteger(resolveDepth) ||
					resolveDepth < 0 ||
					resolveDepth > schemaDetailResolveDepthLimit
				)
					throw new Error(
						`resolveDepth must be an integer from 0 to ${schemaDetailResolveDepthLimit}. Read remaining $refs separately.`,
					);
				if (!Object.hasOwn(schemas, id))
					throw new Error(`Schema ${JSON.stringify(id)} is not registered.`);
				const selected = evaluate(schemas[id], pointer, {
					trace: false,
				});
				const tokens = parse(pointer, {
					trace: false,
				}).tree;
				if (tokens === undefined)
					throw new Error("JSON Pointer parser returned no reference tokens.");
				const context = readPointerContextFn(schemas[id], tokens);
				const chunks: string[] = [];
				let bytes = 0;
				const scope = {
					depth: resolveDepth,
					path: new Set([
						id,
					]),
					resourceUid: id,
					inline: false,
					rebaseLocalRefs: pointer !== "",
				};
				for (const token of schemaTextFn(
					selected,
					schemas,
					context === "literal" ? undefined : scope,
					0,
					context === "map",
				)) {
					// Check raw strings before escaping, so a large annotation cannot allocate a huge token.
					if (Buffer.byteLength(token.text, "utf8") > schemaDetailByteLimit - bytes)
						throw new Error(
							"Schema response exceeds 64 KiB. Use a lower resolveDepth or read remaining $ref IDs separately.",
						);
					const text = token.quoted ? JSON.stringify(token.text) : token.text;
					bytes += Buffer.byteLength(text, "utf8");
					if (bytes > schemaDetailByteLimit)
						throw new Error(
							"Schema response exceeds 64 KiB. Use a lower resolveDepth or read remaining $ref IDs separately.",
						);
					chunks.push(text);
				}
				const json = chunks.join("");
				if (format === "json") return json;
				// Reuse the bounded resolved document so both formats share selection and reference semantics.
				const overview = [
					`Schema ${JSON.stringify(id)}${pointer === "" ? "" : ` at ${JSON.stringify(pointer)}`}`,
					"Field labels use the local required list; other constraints can add requirements.",
					...schemaOverviewLinesFn(JSON.parse(json), context, "root"),
				].join("\n");
				if (Buffer.byteLength(overview, "utf8") > schemaDetailByteLimit)
					throw new Error(
						"Schema overview exceeds 64 KiB. Select a smaller fragment or use a lower resolveDepth.",
					);
				return overview;
			},
			catch: (cause) => cause,
		}),
);
