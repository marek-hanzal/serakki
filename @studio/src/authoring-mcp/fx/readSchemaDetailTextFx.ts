// long-file: 401 lines; one bounded schema read: pointer selection, $ref-expanding JSON tokenizer and text overview share the schema keyword sets, expansion scope and 64 KiB budget.
import { formatMcpToolCallFn } from "~studio/authoring-mcp/fn/formatMcpToolCallFn";
import { McpReadSuggestionError } from "~studio/authoring-mcp/error/McpReadSuggestionError";
import { Buffer } from "node:buffer";
import { Effect, Result } from "effect";
import { readJsonPointerFn } from "~studio/authoring-mcp/fn/readJsonPointerFn";
import { match } from "ts-pattern";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";

// Reference expansion and UTF-8 output share one bounded schema response.
import { schemaDetailResolveDepthLimit } from "~studio/authoring-mcp/constant/schemaDetailResolveDepthLimit";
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

const readSchemaSearchTermFn = (id: string) =>
	id
		.replace(/^urn:serakki:schema:mcp:/iu, "")
		.replace(/([a-z\d])([A-Z])/gu, "$1 $2")
		.replace(/[^a-z\d]+/giu, " ")
		.trim();

const suggestSchemaIdsFn = (schemas: Readonly<Record<string, unknown>>, id: string) => {
	if (id.length > 256) return [];
	const query = readSchemaSearchTermFn(id);
	if (query.length < 3) return [];
	return createFuzzySearchFn({
		candidates: Object.keys(schemas).map((value) => {
			const term = readSchemaSearchTermFn(value);
			return {
				value,
				terms: [
					value,
					term,
					term.replace(/\s+schema$/iu, ""),
				],
			};
		}),
	})(query).slice(0, 3);
};

/** Selection retains schema-map and annotation context after JSON Pointer admission. */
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
			text: index === 0 ? "" : ",",
		};
		yield* schemaTextFn(child, schemas, scope);
	}
	if (appended !== undefined) {
		yield {
			text: values.length === 0 ? "" : ",",
		};
		yield* schemaTextFn(appended.value, schemas, appended.scope);
	}
	yield {
		text: "]",
	};
}

/** Resolves references while emitting JSON tokens, without building an expanded document. */
function* schemaTextFn(
	value: unknown,
	schemas: Readonly<Record<string, unknown>>,
	scope: SchemaScope | undefined,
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
		yield* schemaArrayTextFn(value, schemas, scope);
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
		yield* schemaTextFn(schemas[expandedScope.resourceUid], schemas, expandedScope);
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
			text: index === 0 ? "" : ",",
		};
		yield {
			text: key,
			quoted: true,
		};
		yield {
			text: ":",
		};
		if (key === "allOf" && expandedScope !== undefined) {
			// $ref siblings are conjunctive. Preserve their scope, including unevaluated*.
			yield* schemaArrayTextFn(Array.isArray(child) ? child : [], schemas, scope, {
				value: schemas[expandedScope.resourceUid],
				scope: expandedScope,
			});
		} else if (schemaMap) {
			yield* schemaTextFn(child, schemas, scope);
		} else if (scope !== undefined && schemaMaps.has(key) && isObjectFn(child)) {
			yield* schemaTextFn(child, schemas, scope, true);
		} else if (scope !== undefined && schemaChildren.has(key)) {
			yield* schemaTextFn(child, schemas, scope);
		} else {
			// Annotation values remain literal data; embedded fragment refs keep their resource scope.
			const literal =
				scope?.rebaseLocalRefs &&
				key === "$ref" &&
				typeof child === "string" &&
				child.startsWith("#")
					? `${scope.resourceUid}${child}`
					: child;
			yield* schemaTextFn(literal, schemas, undefined);
		}
	}
	yield {
		text: "}",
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
				if (!Object.hasOwn(schemas, id)) {
					const message = `Schema ${JSON.stringify(id)} is not registered.`;
					const reads = suggestSchemaIdsFn(schemas, id).map((id) => ({
						name: "schema",
						arguments: {
							id,
							format,
						},
					}));
					if (reads.length === 0) throw new Error(message);
					throw new McpReadSuggestionError({
						message: `${message}\nDid you mean:\n${reads.map((read) => `- ${formatMcpToolCallFn(read)}`).join("\n")}`,
						reads,
					});
				}
				const selection = readJsonPointerFn(schemas[id], pointer);
				if (Result.isFailure(selection)) throw new Error(selection.failure);
				const { value: selected, tokens } = selection.success;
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
