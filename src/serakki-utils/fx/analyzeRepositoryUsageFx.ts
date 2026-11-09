import { resolve } from "node:path";
import { Effect } from "effect";
import ts from "typescript";
import { readRepositoryUsageProgramFx } from "~/serakki-utils/fx/readRepositoryUsageProgramFx";
import { readTestOnlyParameterInputsFn } from "~/serakki-utils/fn/readTestOnlyParameterInputsFn";

export namespace analyzeRepositoryUsageFx {
	export interface Candidate {
		readonly category:
			| "unreachable-module"
			| "test-only"
			| "write-only"
			| "type-only"
			| "no-static-use"
			| "dynamic-review";
		readonly kind: "module" | "export" | "local" | "type" | "property";
		readonly symbol: string;
		readonly path: string;
		readonly line: number;
		readonly productionReads: number;
		readonly productionCalls: number;
		readonly productionTypeReferences: number;
		readonly productionWrites: number;
		readonly testReferences: number;
		readonly evidence: readonly string[];
	}
	export interface Result {
		readonly scope: string;
		readonly sourceFingerprint: string;
		readonly productionFileCount: number;
		readonly testFileCount: number;
		readonly roots: readonly string[];
		readonly dynamicImports: readonly string[];
		readonly candidates: readonly Candidate[];
		readonly testOnlyInputs: readonly readTestOnlyParameterInputsFn.Input[];
	}
}

type Kind = Exclude<analyzeRepositoryUsageFx.Candidate["kind"], "module">;
type Usage = "read" | "call" | "type" | "write" | "read-write" | "dynamic";

interface SymbolUsage {
	readonly kind: Kind;
	readonly symbol: string;
	readonly path: string;
	readonly line: number;
	productionReads: number;
	productionCalls: number;
	productionTypeReferences: number;
	productionWrites: number;
	testReferences: number;
	dynamic: boolean;
	readonly evidence: Map<string, Set<string>>;
}

const declarationFn = (
	node: ts.Node,
):
	| {
			kind: Kind;
			name: ts.Node;
	  }
	| undefined => {
	if (
		ts.isPropertySignature(node) ||
		ts.isMethodSignature(node) ||
		ts.isPropertyDeclaration(node) ||
		(ts.isMethodDeclaration(node) && ts.isClassLike(node.parent)) ||
		(ts.isAccessor(node) && ts.isClassLike(node.parent))
	)
		return {
			kind: "property",
			name: node.name,
		};
	if (ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node))
		return {
			kind: "type",
			name: node.name,
		};
	if (ts.isVariableDeclaration(node)) {
		const statement = node.parent.parent;
		if (ts.isVariableStatement(statement) && ts.isSourceFile(statement.parent))
			return {
				kind: ts
					.getModifiers(statement)
					?.some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)
					? "export"
					: "local",
				name: node.name,
			};
		if (
			ts.isIdentifier(node.name) &&
			(/(?:Fn|Fx)$/u.test(node.name.text) || ts.isFunctionLike(node.initializer))
		)
			return {
				kind: "local",
				name: node.name,
			};
	}
	if (
		(ts.isFunctionDeclaration(node) ||
			ts.isClassDeclaration(node) ||
			ts.isEnumDeclaration(node)) &&
		node.name !== undefined
	)
		return {
			kind: ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Export ? "export" : "local",
			name: node.name,
		};
	return undefined;
};

const literalNameFn = (node: ts.Node): string | undefined => {
	if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isStringLiteralLike(node))
		return node.text;
	if (ts.isNumericLiteral(node)) return node.text;
	if (ts.isComputedPropertyName(node) && ts.isStringLiteralLike(node.expression))
		return node.expression.text;
	return undefined;
};

const declaredPropertyKeyFn = (name: ts.PropertyName) =>
	ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)
		? name.text
		: undefined;

const isExclusiveUnionSlotFn = (node: ts.Node, checker: ts.TypeChecker) => {
	if (!ts.isPropertySignature(node) || node.questionToken === undefined) return false;
	if (node.type?.kind !== ts.SyntaxKind.NeverKeyword) return false;
	const variant = node.parent;
	if (!ts.isTypeLiteralNode(variant)) return false;
	const union = variant.parent;
	if (!ts.isUnionTypeNode(union) || !ts.isTypeAliasDeclaration(union.parent)) return false;
	if (union.parent.typeParameters !== undefined) return false;
	const key = declaredPropertyKeyFn(node.name);
	if (key === undefined) return false;

	return union.types.some((sibling) => {
		if (sibling === variant || !ts.isTypeLiteralNode(sibling)) return false;
		return sibling.members.some((member) => {
			if (!ts.isPropertySignature(member) || member.questionToken !== undefined) return false;
			if (declaredPropertyKeyFn(member.name) !== key || member.type === undefined)
				return false;
			const type = checker.getTypeFromTypeNode(member.type);
			const concreteValue =
				ts.TypeFlags.Object |
				ts.TypeFlags.NonPrimitive |
				ts.TypeFlags.String |
				ts.TypeFlags.StringLiteral |
				ts.TypeFlags.NumberLike |
				ts.TypeFlags.BooleanLike |
				ts.TypeFlags.BigIntLike |
				ts.TypeFlags.ESSymbolLike |
				ts.TypeFlags.Null;
			const choices = type.isUnion()
				? type.types
				: [
						type,
					];
			return choices.some((choice) => (choice.flags & concreteValue) !== 0);
		});
	});
};

const accessUsageFn = (node: ts.Node): Usage => {
	let expression = node;
	while (
		ts.isParenthesizedExpression(expression.parent) ||
		ts.isNonNullExpression(expression.parent) ||
		ts.isAsExpression(expression.parent) ||
		ts.isSatisfiesExpression(expression.parent) ||
		ts.isTypeAssertionExpression(expression.parent)
	)
		expression = expression.parent;
	const parent = expression.parent;
	if (ts.isPartOfTypeNode(expression) || ts.isTypeQueryNode(parent)) return "type";
	if (
		(ts.isCallOrNewExpression(parent) && parent.expression === expression) ||
		(ts.isTaggedTemplateExpression(parent) && parent.tag === expression) ||
		(ts.isJsxOpeningLikeElement(parent) && parent.tagName === expression)
	)
		return "call";
	if (ts.isDeleteExpression(parent)) return "write";
	if (
		ts.isBinaryExpression(parent) &&
		parent.left === expression &&
		parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
		parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment
	)
		return parent.operatorToken.kind === ts.SyntaxKind.EqualsToken ? "write" : "read-write";
	if (
		(ts.isPostfixUnaryExpression(parent) || ts.isPrefixUnaryExpression(parent)) &&
		(parent.operator === ts.SyntaxKind.PlusPlusToken ||
			parent.operator === ts.SyntaxKind.MinusMinusToken)
	)
		return "read-write";
	return "read";
};

const locationFn = (file: ts.SourceFile, node: ts.Node) =>
	file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;

const addEvidenceFn = (usage: SymbolUsage, kind: string, location: string) => {
	let locations = usage.evidence.get(kind);
	if (locations === undefined) {
		locations = new Set();
		usage.evidence.set(kind, locations);
	}
	if (locations.size < 2) locations.add(location);
};

const categoryFn = (
	usage: SymbolUsage,
): analyzeRepositoryUsageFx.Candidate["category"] | undefined => {
	if (
		usage.productionReads > 0 ||
		((usage.kind === "type" || usage.kind === "property") && usage.productionTypeReferences > 0)
	)
		return undefined;
	if (usage.dynamic) return "dynamic-review";
	if (usage.productionTypeReferences > 0) return "type-only";
	if (usage.testReferences > 0) return "test-only";
	if (usage.productionWrites > 0) return "write-only";
	return "no-static-use";
};

type RecordUsageFn = (
	symbols: readonly (ts.Symbol | undefined)[],
	mode: Usage,
	site: ts.Node,
) => void;

const resolveAliasFn = (checker: ts.TypeChecker, symbol: ts.Symbol | undefined) => {
	if (symbol === undefined) return undefined;
	return symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
};

const readSatisfiedTypeFn = (checker: ts.TypeChecker, literal: ts.ObjectLiteralExpression) => {
	const check = literal.parent;
	return ts.isSatisfiesExpression(check) && check.expression === literal
		? checker.getTypeFromTypeNode(check.type)
		: undefined;
};

const satisfiedMemberFn = (checker: ts.TypeChecker, property: ts.Symbol) => {
	const literal = property.valueDeclaration?.parent;
	if (literal === undefined || !ts.isObjectLiteralExpression(literal)) return undefined;
	const contract = readSatisfiedTypeFn(checker, literal);
	if (contract === undefined) return undefined;
	if (!contract.isUnion()) return checker.getPropertyOfType(contract, property.name);
	const actual = checker.getTypeAtLocation(literal);
	const matching = contract.types.filter((member) => checker.isTypeAssignableTo(actual, member));
	return matching.length === 1
		? checker.getPropertyOfType(matching[0], property.name)
		: undefined;
};

const fromPackageFn = (symbol: ts.Symbol | undefined, exportName: string, packageName: string) =>
	symbol?.name === exportName &&
	symbol.declarations?.some((declaration) =>
		declaration
			.getSourceFile()
			.fileName.replaceAll("\\", "/")
			.includes(`/node_modules/${packageName}/`),
	);

interface MemberUse {
	readonly parameterIndex: number;
	readonly name: string;
	readonly mode: Usage;
}

const readConstrainedMembersFn = (
	checker: ts.TypeChecker,
	declaration: ts.SignatureDeclaration,
	candidateNames: ReadonlySet<string>,
): readonly MemberUse[] => {
	const parameters = declaration.typeParameters;
	if (
		parameters === undefined ||
		!parameters.some((parameter) => parameter.constraint !== undefined)
	)
		return [];
	const members: MemberUse[] = [];
	const parameterTypes = parameters.map((parameter) => checker.getTypeAtLocation(parameter));
	const scanFn = (node: ts.Node) => {
		if (ts.isPropertyAccessExpression(node) && candidateNames.has(node.name.text)) {
			const receiver = checker.getTypeAtLocation(node.expression);
			// Effect.tap preserves the inferred receiver behind its transparent NoInfer alias.
			const parameter = fromPackageFn(receiver.aliasSymbol, "NoInfer", "effect")
				? receiver.aliasTypeArguments?.[0]
				: receiver;
			const parameterIndex = parameter === undefined ? -1 : parameterTypes.indexOf(parameter);
			if (parameterIndex >= 0 && parameters[parameterIndex].constraint !== undefined)
				members.push({
					parameterIndex,
					name: node.name.text,
					mode: accessUsageFn(node),
				});
		}
		ts.forEachChild(node, scanFn);
	};
	ts.forEachChild(declaration, scanFn);
	return members;
};

const isPossibleAssignmentTargetFn = (member: ts.PropertyAccessExpression) => {
	let expression: ts.Expression = member;
	while (
		ts.isParenthesizedExpression(expression.parent) ||
		ts.isNonNullExpression(expression.parent) ||
		ts.isAsExpression(expression.parent) ||
		ts.isSatisfiesExpression(expression.parent) ||
		ts.isTypeAssertionExpression(expression.parent)
	)
		expression = expression.parent;
	const parent = expression.parent;
	return (
		(ts.isPropertyAssignment(parent) && parent.initializer === expression) ||
		ts.isArrayLiteralExpression(parent) ||
		ts.isSpreadAssignment(parent) ||
		(ts.isSpreadElement(parent) && ts.isArrayLiteralExpression(parent.parent)) ||
		((ts.isForInStatement(parent) || ts.isForOfStatement(parent)) &&
			parent.initializer === expression)
	);
};

const readInlineParameterMembersFn = (
	checker: ts.TypeChecker,
	declaration: ts.SignatureDeclaration,
	candidateNames: ReadonlySet<string>,
): readonly MemberUse[] => {
	const parameters = declaration.parameters.flatMap(({ type, name, dotDotDotToken }, index) => {
		if (
			type === undefined ||
			!ts.isTypeLiteralNode(type) ||
			!ts.isIdentifier(name) ||
			dotDotDotToken !== undefined
		)
			return [];
		const symbol = checker.getSymbolAtLocation(name);
		return symbol === undefined
			? []
			: [
					{
						index,
						name,
						symbol,
						type,
					},
				];
	});
	if (parameters.length === 0 || declaration.parameters[0]?.name.getText() === "this") return [];
	const uses: MemberUse[] = [];
	const escaped = new Set<number>();
	const scanFn = (node: ts.Node) => {
		if (ts.isIdentifier(node)) {
			const parent = node.parent;
			const parameter = parameters.find(
				({ name, symbol }) =>
					name !== node &&
					name.text === node.text &&
					symbol ===
						(ts.isShorthandPropertyAssignment(parent)
							? checker.getShorthandAssignmentValueSymbol(parent)
							: checker.getSymbolAtLocation(node)),
			);
			if (parameter !== undefined) {
				// Forwarded, rebound or computed parameters require dataflow beyond this rule.
				if (
					!ts.isPropertyAccessExpression(parent) ||
					parent.expression !== node ||
					isPossibleAssignmentTargetFn(parent)
				)
					escaped.add(parameter.index);
				else if (
					candidateNames.has(parent.name.text) &&
					checker
						.getSymbolAtLocation(parent.name)
						?.declarations?.some((member) => member.parent === parameter.type)
				) {
					const mode = accessUsageFn(parent);
					if (mode === "read" || mode === "call")
						uses.push({
							parameterIndex: parameter.index,
							name: parent.name.text,
							mode,
						});
					else if (mode === "write" || mode === "read-write")
						escaped.add(parameter.index);
				}
			}
		}
		ts.forEachChild(node, scanFn);
	};
	ts.forEachChild(declaration, scanFn);
	return uses.filter(({ parameterIndex }) => !escaped.has(parameterIndex));
};

const readLazyRouteExportFn = (
	node: ts.CallExpression,
	checker: ts.TypeChecker,
	recordFn: RecordUsageFn,
) => {
	const callee = resolveAliasFn(checker, checker.getSymbolAtLocation(node.expression));
	if (!fromPackageFn(callee, "lazyRouteComponent", "@tanstack/react-router")) return;
	let importer = node.arguments[0];
	if (importer === undefined) return;
	if (ts.isCallExpression(importer)) {
		const wrapper = resolveAliasFn(checker, checker.getSymbolAtLocation(importer.expression));
		if (!fromPackageFn(wrapper, "createClientOnlyFn", "@tanstack/start-fn-stubs")) return;
		importer = importer.arguments[0];
	}
	if (
		importer === undefined ||
		(!ts.isArrowFunction(importer) && !ts.isFunctionExpression(importer))
	)
		return;
	const body = importer.body;
	if (!ts.isCallExpression(body) || body.expression.kind !== ts.SyntaxKind.ImportKeyword) return;
	const specifier = body.arguments[0];
	if (specifier === undefined || !ts.isStringLiteralLike(specifier)) return;
	const exportName = node.arguments[1];
	if (exportName !== undefined && !ts.isStringLiteralLike(exportName)) return;
	const module = checker.getSymbolAtLocation(specifier);
	if (module === undefined) return;
	const name = exportName?.text ?? "default";
	const exported = checker.getExportsOfModule(module).find((symbol) => symbol.name === name);
	recordFn(
		[
			exported,
		],
		"read",
		exportName ?? specifier,
	);
};

const bindingNameKinds = new Set([
	ts.SyntaxKind.ImportSpecifier,
	ts.SyntaxKind.ImportClause,
	ts.SyntaxKind.NamespaceImport,
	ts.SyntaxKind.ImportEqualsDeclaration,
	ts.SyntaxKind.ExportSpecifier,
	ts.SyntaxKind.BindingElement,
	ts.SyntaxKind.JsxClosingElement,
]);

const reflectReads = new Set([
	"Object.hasOwn",
	"Reflect.has",
	"Reflect.get",
]);
const reflectEscapes = new Set([
	"Object.keys",
	"Object.values",
	"Object.entries",
]);

const propertiesNamedFn = (checker: ts.TypeChecker, type: ts.Type, name: string) => {
	if (type.isUnion()) return type.types.map((member) => checker.getPropertyOfType(member, name));
	return [
		checker.getPropertyOfType(type, name),
	];
};

const readPatternPropertiesFn = (
	checker: ts.TypeChecker,
	type: ts.Type,
	pattern: ts.Expression,
	recordFn: RecordUsageFn,
) => {
	if (!ts.isObjectLiteralExpression(pattern)) {
		recordFn(checker.getPropertiesOfType(type), "dynamic", pattern);
		return;
	}
	for (const property of pattern.properties) {
		const name = property.name === undefined ? undefined : literalNameFn(property.name);
		if (name === undefined) {
			recordFn(checker.getPropertiesOfType(type), "dynamic", property);
			continue;
		}
		const symbols = propertiesNamedFn(checker, type, name);
		recordFn(symbols, "read", property);
		if (
			!ts.isPropertyAssignment(property) ||
			!ts.isObjectLiteralExpression(property.initializer)
		)
			continue;
		for (const symbol of symbols) {
			if (symbol === undefined) continue;
			readPatternPropertiesFn(
				checker,
				checker.getTypeOfSymbolAtLocation(symbol, property),
				property.initializer,
				recordFn,
			);
		}
	}
};

const readFirstPlainPatternKeyFn = (pattern: ts.ObjectLiteralExpression) => {
	const names = new Set<string>();
	let first: ts.Identifier | ts.StringLiteral | undefined;
	for (const property of pattern.properties) {
		if (!ts.isPropertyAssignment(property)) return undefined;
		const key = property.name;
		if (!ts.isIdentifier(key) && !ts.isStringLiteral(key)) return undefined;
		if (key.text === "__proto__" || /^(?:0|[1-9]\d*)$/u.test(key.text)) return undefined;
		if (names.has(key.text)) return undefined;
		names.add(key.text);
		first ??= key;
	}
	return first;
};

const readMatchBranchFn = (
	call: ts.CallExpression,
	receiver: ts.CallExpression,
	checker: ts.TypeChecker,
	recordFn: RecordUsageFn,
) => {
	if (call.arguments.length !== 2 || call.arguments.some(ts.isSpreadElement)) return;
	const pattern = call.arguments[0];
	if (!ts.isObjectLiteralExpression(pattern)) return;
	// A failed earlier key prevents inspecting later keys and their nested patterns.
	const key = readFirstPlainPatternKeyFn(pattern);
	if (key === undefined) return;

	const matcher = checker.getTypeAtLocation(receiver);
	const input = matcher.aliasTypeArguments?.[0];
	if (input === undefined || !fromPackageFn(matcher.aliasSymbol, "Match", "ts-pattern")) return;
	recordFn(propertiesNamedFn(checker, input, key.text), "read", key);
};

const matchChainMethods = new Set([
	"with",
	"when",
	"returnType",
	"narrow",
]);

const readMatchPatternsFn = (
	root: ts.CallExpression,
	checker: ts.TypeChecker,
	recordFn: RecordUsageFn,
) => {
	let receiver = root;
	while (
		ts.isPropertyAccessExpression(receiver.parent) &&
		receiver.parent.expression === receiver
	) {
		const access = receiver.parent;
		const call = access.parent;
		if (!ts.isCallExpression(call) || call.expression !== access) return;
		const name = access.name.text;
		if (!matchChainMethods.has(name)) return;
		if (!fromPackageFn(checker.getSymbolAtLocation(access.name), name, "ts-pattern")) return;
		if (name === "with") readMatchBranchFn(call, receiver, checker, recordFn);
		receiver = call;
	}
};

const readLibraryCallFn = (
	node: ts.CallExpression,
	checker: ts.TypeChecker,
	recordFn: RecordUsageFn,
) => {
	if (ts.isCallExpression(node.expression)) {
		const inner = node.expression;
		const symbol = resolveAliasFn(checker, checker.getSymbolAtLocation(inner.expression));
		const pattern = inner.arguments[0];
		const value = node.arguments[0];
		if (
			fromPackageFn(symbol, "isMatching", "ts-pattern") &&
			pattern !== undefined &&
			value !== undefined
		)
			readPatternPropertiesFn(checker, checker.getTypeAtLocation(value), pattern, recordFn);
		return;
	}
	const symbol = resolveAliasFn(checker, checker.getSymbolAtLocation(node.expression));
	const first = node.arguments[0];
	if (first === undefined) return;
	if (fromPackageFn(symbol, "match", "ts-pattern")) {
		const type = checker.getTypeAtLocation(first);
		recordFn(checker.getPropertiesOfType(type), "dynamic", first);
		readMatchPatternsFn(node, checker, recordFn);
		return;
	}
	const second = node.arguments[1];
	if (second === undefined) return;
	if (fromPackageFn(symbol, "isMatching", "ts-pattern"))
		readPatternPropertiesFn(checker, checker.getTypeAtLocation(second), first, recordFn);
	else if (
		fromPackageFn(symbol, "springValue", "motion-dom") &&
		!ts.isSpreadElement(first) &&
		!ts.isSpreadElement(second)
	)
		recordFn(checker.getPropertiesOfType(checker.getTypeAtLocation(second)), "dynamic", second);
};

const recordMemberFn = (
	checker: ts.TypeChecker,
	recordFn: RecordUsageFn,
	type: ts.Type,
	key: ts.Node,
	mode: Usage,
) => {
	if (ts.isStringLiteralLike(key) || ts.isNumericLiteral(key)) {
		recordFn(propertiesNamedFn(checker, type, key.text), mode, key);
		return;
	}
	recordFn(checker.getPropertiesOfType(type), "dynamic", key);
};

const readStructuredReferenceFn = (
	node: ts.Node,
	checker: ts.TypeChecker,
	recordFn: RecordUsageFn,
) => {
	if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
		const type = checker.getTypeAtLocation(node.parent);
		const key = node.propertyName ?? node.name;
		const name = literalNameFn(key);
		if (name === undefined || node.dotDotDotToken !== undefined)
			recordFn(checker.getPropertiesOfType(type), "dynamic", key);
		else
			recordFn(
				[
					checker.getPropertyOfType(type, name),
				],
				"read",
				key,
			);
		return;
	}
	if (ts.isElementAccessExpression(node)) {
		recordMemberFn(
			checker,
			recordFn,
			checker.getTypeAtLocation(node.expression),
			node.argumentExpression,
			accessUsageFn(node),
		);
		return;
	}
	if (ts.isIndexedAccessTypeNode(node) && ts.isLiteralTypeNode(node.indexType)) {
		recordMemberFn(
			checker,
			recordFn,
			checker.getTypeFromTypeNode(node.objectType),
			node.indexType.literal,
			"type",
		);
		return;
	}
	if (ts.isSpreadAssignment(node) || ts.isJsxSpreadAttribute(node)) {
		recordFn(
			checker.getPropertiesOfType(checker.getTypeAtLocation(node.expression)),
			"dynamic",
			node,
		);
		return;
	}
	if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.InKeyword) {
		recordMemberFn(checker, recordFn, checker.getTypeAtLocation(node.right), node.left, "read");
		return;
	}
};

const recordSerializedValueFn = (
	checker: ts.TypeChecker,
	recordFn: RecordUsageFn,
	type: ts.Type,
	site: ts.Node,
) => {
	recordFn(checker.getPropertiesOfType(type), "dynamic", site);
	if (!checker.isArrayType(type)) return;
	const element = checker.getIndexTypeOfType(type, ts.IndexKind.Number);
	if (element !== undefined) recordFn(checker.getPropertiesOfType(element), "dynamic", site);
};

const isReadonlyRecordFieldFn = (member: ts.TypeElement): member is ts.PropertySignature => {
	if (!ts.isPropertySignature(member) || member.questionToken !== undefined) return false;
	if (!ts.isIdentifier(member.name) && !ts.isStringLiteral(member.name)) return false;
	return (
		member.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ReadonlyKeyword) ===
		true
	);
};

const isJsonScalarFn = (type: ts.Type) => {
	const scalar =
		ts.TypeFlags.StringLike |
		ts.TypeFlags.NumberLike |
		ts.TypeFlags.BooleanLike |
		ts.TypeFlags.Null;
	const members = type.isUnion()
		? type.types
		: [
				type,
			];
	return members.every((member) => (member.flags & scalar) !== 0);
};

const readReadonlyRecordArrayFn = (checker: ts.TypeChecker, member: ts.TypeElement) => {
	if (!isReadonlyRecordFieldFn(member)) return undefined;
	const array = member.type;
	if (array === undefined || !ts.isTypeOperatorNode(array)) return undefined;
	if (array.operator !== ts.SyntaxKind.ReadonlyKeyword || !ts.isArrayTypeNode(array.type))
		return undefined;
	const element = array.type.elementType;
	if (!ts.isTypeLiteralNode(element) || !element.members.every(isReadonlyRecordFieldFn))
		return undefined;
	if (checker.getPropertyOfType(checker.getTypeFromTypeNode(array), "toJSON") !== undefined)
		return undefined;
	return checker.getTypeFromTypeNode(element);
};

const readSerializedInterfaceArraysFn = (
	node: ts.CallExpression,
	type: ts.Type,
	checker: ts.TypeChecker,
	program: ts.Program,
	recordFn: RecordUsageFn,
) => {
	if (node.arguments.length !== 1 || ts.isSpreadElement(node.arguments[0])) return;
	if (!isNamedInterfaceFn(type)) return;
	const signature = checker.getResolvedSignature(node)?.getDeclaration();
	if (signature === undefined || !program.isSourceFileDefaultLibrary(signature.getSourceFile()))
		return;
	if (
		checker.getPropertyOfType(type, "toJSON") !== undefined ||
		checker.getIndexInfosOfType(type).length !== 0
	)
		return;
	const declarations = type.getSymbol()?.declarations;
	if (declarations?.length !== 1 || !ts.isInterfaceDeclaration(declarations[0])) return;
	// One explicit layer: neither named elements nor nested object fields prove a flat wire record.
	for (const member of declarations[0].members) {
		const element = readReadonlyRecordArrayFn(checker, member);
		if (element === undefined || checker.getPropertyOfType(element, "toJSON") !== undefined)
			continue;
		const fields = checker.getPropertiesOfType(element);
		if (
			fields.every((field) =>
				isJsonScalarFn(checker.getTypeOfSymbolAtLocation(field, member)),
			)
		)
			recordFn(fields, "dynamic", node);
	}
};

const readSerializedLiteralFn = (
	literal: ts.ObjectLiteralExpression,
	checker: ts.TypeChecker,
	recordFn: RecordUsageFn,
) => {
	for (const property of literal.properties) {
		if (ts.isShorthandPropertyAssignment(property)) {
			const value = checker.getShorthandAssignmentValueSymbol(property);
			if (value !== undefined)
				recordSerializedValueFn(
					checker,
					recordFn,
					checker.getTypeOfSymbolAtLocation(value, property.name),
					property.name,
				);
		} else if (ts.isPropertyAssignment(property)) {
			const value = property.initializer;
			recordSerializedValueFn(checker, recordFn, checker.getTypeAtLocation(value), value);
			if (ts.isObjectLiteralExpression(value))
				readSerializedLiteralFn(value, checker, recordFn);
		}
	}
};

const isConstDeclarationFn = (node: ts.Node): node is ts.VariableDeclaration =>
	ts.isVariableDeclaration(node) &&
	ts.isVariableDeclarationList(node.parent) &&
	(node.parent.flags & ts.NodeFlags.Const) !== 0;

const readObjectLiteralValueFn = (value: ts.Expression, checker: ts.TypeChecker) => {
	if (ts.isObjectLiteralExpression(value)) return value;
	if (!ts.isIdentifier(value)) return undefined;
	const declaration = checker.getSymbolAtLocation(value)?.valueDeclaration;
	if (
		declaration === undefined ||
		!isConstDeclarationFn(declaration) ||
		declaration.getSourceFile() !== value.getSourceFile() ||
		declaration.initializer === undefined ||
		!ts.isObjectLiteralExpression(declaration.initializer)
	)
		return undefined;
	return declaration.initializer;
};

const readCallReferenceFn = (
	node: ts.CallExpression,
	checker: ts.TypeChecker,
	program: ts.Program,
	recordFn: RecordUsageFn,
) => {
	readLazyRouteExportFn(node, checker, recordFn);
	readLibraryCallFn(node, checker, recordFn);
	if (!ts.isPropertyAccessExpression(node.expression)) return;
	const receiver = node.expression.expression;
	const object = node.arguments[0];
	if (!ts.isIdentifier(receiver) || object === undefined) return;
	const method = `${receiver.text}.${node.expression.name.text}`;
	if (reflectReads.has(method)) {
		const key = node.arguments[1];
		if (key !== undefined)
			recordMemberFn(checker, recordFn, checker.getTypeAtLocation(object), key, "read");
	} else if (reflectEscapes.has(method)) {
		recordFn(checker.getPropertiesOfType(checker.getTypeAtLocation(object)), "dynamic", node);
	} else if (method === "JSON.stringify") {
		const declaration = checker.getSymbolAtLocation(receiver)?.valueDeclaration;
		if (
			declaration === undefined ||
			!program.isSourceFileDefaultLibrary(declaration.getSourceFile())
		)
			return;
		const type = checker.getTypeAtLocation(object);
		recordSerializedValueFn(checker, recordFn, type, node);
		// A literal exposes its immediate values. Chase only the root binding and explicit nested literals.
		const literal = readObjectLiteralValueFn(object, checker);
		if (literal !== undefined) readSerializedLiteralFn(literal, checker, recordFn);
		readSerializedInterfaceArraysFn(node, type, checker, program, recordFn);
	}
};

const isNamedInterfaceFn = (type: ts.Type | undefined): type is ts.InterfaceType =>
	type?.isClassOrInterface() === true && (type.objectFlags & ts.ObjectFlags.Interface) !== 0;

type LinkMembersFn = (source: ts.Type, target: ts.Type) => void;

const isNativeSetMethodFn = (
	declaration: ts.SignatureDeclaration | undefined,
	program: ts.Program,
) => {
	if (declaration === undefined || !ts.isMethodSignature(declaration)) return false;
	const owner = declaration.parent;
	return (
		ts.isInterfaceDeclaration(owner) &&
		owner.name.text === "Set" &&
		program.isSourceFileDefaultLibrary(owner.getSourceFile())
	);
};

const readSetMemberLinksFn = (
	node: ts.CallExpression,
	checker: ts.TypeChecker,
	program: ts.Program,
	linkFn: LinkMembersFn,
) => {
	if (!ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== "add")
		return;
	const argument = node.arguments[0];
	if (node.arguments.length !== 1 || argument === undefined) return;
	if (!isNativeSetMethodFn(checker.getResolvedSignature(node)?.getDeclaration(), program)) return;
	const literal = readObjectLiteralValueFn(argument, checker);
	if (literal === undefined || literal.properties.some(ts.isSpreadAssignment)) return;
	const target = checker.getContextualType(argument);
	if (target === undefined || target.isUnion() || target.isIntersection()) return;
	const source = checker.getTypeAtLocation(literal);
	// Native Set keeps this object, so a read on its inferred type also reads the admitted member.
	return checker.isTypeAssignableTo(source, target) ? linkFn(source, target) : undefined;
};

const isTypeReferenceFn = (type: ts.Type): type is ts.TypeReference =>
	"objectFlags" in type &&
	typeof type.objectFlags === "number" &&
	(type.objectFlags & ts.ObjectFlags.Reference) !== 0;

const readEffectArrayElementFn = (type: ts.Type, checker: ts.TypeChecker) => {
	if (!isTypeReferenceFn(type) || !fromPackageFn(type.target.getSymbol(), "Effect", "effect"))
		return undefined;
	const [value] = checker.getTypeArguments(type);
	if (value === undefined || !checker.isArrayType(value)) return undefined;
	const element = checker.getIndexTypeOfType(value, ts.IndexKind.Number);
	return isNamedInterfaceFn(element) ? element : undefined;
};

const readInlineParameterTypeFn = (declaration: ts.Declaration | undefined) => {
	if (declaration === undefined || !ts.isParameter(declaration)) return undefined;
	if (declaration.dotDotDotToken !== undefined) return undefined;
	const type = declaration.type;
	return type !== undefined && ts.isTypeLiteralNode(type) ? type : undefined;
};

const linkCallbackParametersFn = (
	callback: ts.ArrowFunction,
	contract: ts.Signature,
	checker: ts.TypeChecker,
	linkFn: LinkMembersFn,
) => {
	for (const [index, parameter] of callback.parameters.entries()) {
		const implementationType = readInlineParameterTypeFn(parameter);
		const inputType = readInlineParameterTypeFn(contract.parameters[index]?.valueDeclaration);
		if (implementationType === undefined || inputType === undefined) continue;
		const implementation = checker.getTypeFromTypeNode(implementationType);
		const input = checker.getTypeFromTypeNode(inputType);
		if (checker.isTypeAssignableTo(input, implementation)) linkFn(implementation, input);
	}
};

const readCallbackMemberLinksFn = (
	property: ts.PropertyAssignment,
	checker: ts.TypeChecker,
	linkFn: LinkMembersFn,
) => {
	const callback = property.initializer;
	if (!ts.isArrowFunction(callback) || !ts.isObjectLiteralExpression(property.parent)) return;
	if (!isNamedInterfaceFn(readSatisfiedTypeFn(checker, property.parent))) return;
	const contextual = checker.getContextualType(callback);
	if (contextual === undefined) return;
	const signatures = checker.getSignaturesOfType(contextual, ts.SignatureKind.Call);
	const signature = checker.getSignatureFromDeclaration(callback);
	if (signatures.length !== 1 || signature === undefined) return;
	const [contract] = signatures;
	linkCallbackParametersFn(callback, contract, checker, linkFn);

	const actual = readEffectArrayElementFn(signature.getReturnType(), checker);
	const admitted = readEffectArrayElementFn(contract.getReturnType(), checker);
	// This return hands the same array values to the declared consumer interface.
	if (actual !== undefined && admitted !== undefined && actual.getBaseTypes()?.includes(admitted))
		linkFn(admitted, actual);
};

const readProjectedMemberUsagesFn = ({
	checker,
	program,
	productionFiles,
	candidateNames,
	resolveUsageFn,
}: {
	readonly checker: ts.TypeChecker;
	readonly program: ts.Program;
	readonly productionFiles: readonly ts.SourceFile[];
	readonly candidateNames: ReadonlySet<string>;
	readonly resolveUsageFn: (symbol: ts.Symbol) => readonly SymbolUsage[];
}) => {
	const projectedReads = new Map<ts.Symbol, Set<SymbolUsage>>();
	const linkMembersFn: LinkMembersFn = (source, target) => {
		for (const property of checker.getPropertiesOfType(source)) {
			if (!candidateNames.has(property.name)) continue;
			const member = checker.getPropertyOfType(target, property.name);
			if (member === undefined || member === property) continue;
			const usages = resolveUsageFn(member);
			if (usages.length === 0) continue;
			for (const root of checker.getRootSymbols(property)) {
				const linked = projectedReads.get(root) ?? new Set<SymbolUsage>();
				for (const usage of usages) linked.add(usage);
				projectedReads.set(root, linked);
			}
		}
	};
	const scanLinksFn = (node: ts.Node) => {
		if (ts.isCallExpression(node)) readSetMemberLinksFn(node, checker, program, linkMembersFn);
		else if (ts.isPropertyAssignment(node))
			readCallbackMemberLinksFn(node, checker, linkMembersFn);
		ts.forEachChild(node, scanLinksFn);
	};
	// Tests can use production members, but they cannot establish a live handoff.
	for (const file of productionFiles) ts.forEachChild(file, scanLinksFn);
	return (symbol: ts.Symbol, mode: Usage, node: ts.Node): readonly SymbolUsage[] => {
		if (projectedReads.size === 0 || !candidateNames.has(symbol.name)) return [];
		if (mode !== "read" && mode !== "call") return [];
		const access = node.parent;
		if (!ts.isPropertyAccessExpression(access) || access.name !== node) return [];
		if (isPossibleAssignmentTargetFn(access)) return [];
		return checker.getRootSymbols(symbol).flatMap((root) => [
			...(projectedReads.get(root) ?? []),
		]);
	};
};

const recordNarrowedPropertyMembersFn = (
	checker: ts.TypeChecker,
	source: ts.Type,
	target: ts.Type,
	value: ts.Expression,
	recordFn: RecordUsageFn,
) => {
	if (source === target) return;
	if (!checker.isTypeAssignableTo(source, target) || checker.isTypeAssignableTo(target, source))
		return;

	// A narrower capability can read the original value through a different member declaration.
	for (const admitted of checker.getPropertiesOfType(target)) {
		const provided = checker.getPropertyOfType(source, admitted.name);
		if (provided === undefined || provided === admitted) continue;
		const admittedRoots = checker.getRootSymbols(admitted);
		const handoffRoots = checker
			.getRootSymbols(provided)
			.filter((root) => !admittedRoots.includes(root));
		recordFn(handoffRoots, "dynamic", value);
	}
};

const readNarrowedPropertyHandoffFn = (
	value: ts.Expression,
	checker: ts.TypeChecker,
	recordFn: RecordUsageFn,
) => {
	if (!ts.isIdentifier(value) && !ts.isPropertyAccessExpression(value)) return;
	const target = checker.getContextualType(value);
	if (!isNamedInterfaceFn(target)) return;
	const source = checker.getTypeAtLocation(value);
	if (!isNamedInterfaceFn(source)) return;
	recordNarrowedPropertyMembersFn(checker, source, target, value, recordFn);
};

const readShorthandPropertyHandoffFn = (
	property: ts.ShorthandPropertyAssignment,
	contextual: ts.Symbol | undefined,
	checker: ts.TypeChecker,
	recordFn: RecordUsageFn,
) => {
	const declarations = contextual?.declarations;
	if (declarations?.length !== 1) return;
	const declaration = declarations[0];
	if (!ts.isPropertySignature(declaration) || declaration.type === undefined) return;
	if (!ts.isTypeLiteralNode(declaration.type)) return;
	const target = checker.getTypeFromTypeNode(declaration.type);
	if (checker.getContextualType(property.name) !== target) return;

	const value = checker.getShorthandAssignmentValueSymbol(property);
	if (value === undefined) return;
	const source = checker.getTypeOfSymbolAtLocation(value, property.name);
	const literal = source.getSymbol()?.valueDeclaration;
	if (literal === undefined || !ts.isObjectLiteralExpression(literal)) return;
	if (literal.properties.some(ts.isSpreadAssignment)) return;
	if (!isNamedInterfaceFn(readSatisfiedTypeFn(checker, literal))) return;
	recordNarrowedPropertyMembersFn(checker, source, target, property.name, recordFn);
};

const readNamedReferenceFn = (
	node: ts.Node,
	checker: ts.TypeChecker,
	declarationNames: ReadonlySet<ts.Node>,
	recordFn: RecordUsageFn,
) => {
	if (!ts.isIdentifier(node) && !ts.isPrivateIdentifier(node) && !ts.isStringLiteralLike(node))
		return;
	const parent = node.parent;
	if (
		ts.isObjectLiteralElementLike(parent) &&
		ts.isObjectLiteralExpression(parent.parent) &&
		parent.name === node
	) {
		const object = parent.parent;
		const assignment = object.parent;
		if (
			ts.isBinaryExpression(assignment) &&
			assignment.left === object &&
			assignment.operatorToken.kind === ts.SyntaxKind.EqualsToken
		) {
			const source = checker.getTypeAtLocation(assignment.right);
			recordFn(
				[
					checker.getPropertyOfType(source, node.text),
				],
				"read",
				node,
			);
		} else {
			const type = checker.getContextualType(object);
			const property =
				type === undefined ? undefined : checker.getPropertyOfType(type, node.text);
			recordFn(
				[
					property,
				],
				"write",
				node,
			);
			if (ts.isPropertyAssignment(parent))
				readNarrowedPropertyHandoffFn(parent.initializer, checker, recordFn);
			else if (ts.isShorthandPropertyAssignment(parent))
				readShorthandPropertyHandoffFn(parent, property, checker, recordFn);
		}
		if (ts.isShorthandPropertyAssignment(parent))
			recordFn(
				[
					checker.getShorthandAssignmentValueSymbol(parent),
				],
				"read",
				node,
			);
		return;
	}
	if (ts.isJsxAttribute(parent) && parent.name === node) {
		const props = checker.getContextualType(parent.parent);
		if (props !== undefined)
			recordFn(
				[
					checker.getPropertyOfType(props, node.text),
				],
				"write",
				node,
			);
		return;
	}
	if (ts.isStringLiteralLike(node)) {
		if (
			ts.isImportDeclaration(parent) ||
			(ts.isCallExpression(parent) && parent.expression.kind === ts.SyntaxKind.ImportKeyword)
		)
			recordFn(
				[
					checker.getSymbolAtLocation(node),
				],
				"read",
				node,
			);
		return;
	}
	if (declarationNames.has(node) || bindingNameKinds.has(parent.kind)) return;
	const isPropertyName = ts.isPropertyAccessExpression(parent) && parent.name === node;
	const isQualifiedName = ts.isQualifiedName(parent) && parent.right === node;
	recordFn(
		[
			checker.getSymbolAtLocation(node),
		],
		accessUsageFn(isPropertyName || isQualifiedName ? parent : node),
		node,
	);
};

const addUsageFn = (target: SymbolUsage, mode: Usage, test: boolean, site: string) => {
	if (test) {
		target.testReferences++;
	} else {
		if (mode === "read" || mode === "call" || mode === "read-write") target.productionReads++;
		if (mode === "call") target.productionCalls++;
		if (mode === "type") target.productionTypeReferences++;
		if (mode === "write" || mode === "read-write") target.productionWrites++;
		if (mode === "dynamic") target.dynamic = true;
	}
	addEvidenceFn(target, `${test ? "test" : "production"} ${mode}`, site);
};
const recordFrameworkCallsFn = (
	{
		frameworkCalls,
		program,
		repository,
	}: {
		readonly frameworkCalls: ReadonlyArray<{
			readonly name: string;
			readonly path: string;
			readonly site: string;
		}>;
		readonly program: ts.Program;
		readonly repository: string;
	},
	checker: ts.TypeChecker,
	resolveUsageFn: (symbol: ts.Symbol) => readonly SymbolUsage[],
) => {
	for (const { path, name, site } of frameworkCalls) {
		const file = program.getSourceFile(resolve(repository, path));
		const module = file === undefined ? undefined : checker.getSymbolAtLocation(file);
		if (module === undefined) continue;
		const exported = checker.getExportsOfModule(module).find((symbol) => symbol.name === name);
		if (exported === undefined) continue;
		for (const usage of resolveUsageFn(exported)) addUsageFn(usage, "call", false, site);
	}
};

/** Scan all references before restricting the report to the requested owner paths. */
export const analyzeRepositoryUsageFx = Effect.fn("analyzeRepositoryUsageFx")(function* ({
	repository,
	scope,
}: {
	readonly repository: string;
	readonly scope?: string;
}) {
	const graph = yield* readRepositoryUsageProgramFx(repository);
	return yield* Effect.try((): analyzeRepositoryUsageFx.Result => {
		const checker = graph.program.getTypeChecker();
		const scopePath = graph.relativePathFn(resolve(graph.repository, scope ?? "."));
		const inScopeFn = (path: string) =>
			scopePath === "" ||
			scopePath === "." ||
			path === scopePath ||
			path.startsWith(`${scopePath}/`);
		if (
			scope !== undefined &&
			!graph.sourceFiles.some((file) => {
				const path = graph.relativePathFn(file.fileName);
				return !file.isDeclarationFile && !graph.testFiles.has(path) && inScopeFn(path);
			})
		)
			throw new Error(
				`No scanned source matches --scope ${scope}. Use a TypeScript or JavaScript application path.`,
			);
		const isCandidateFileFn = (path: string) => path !== "src/_route.ts" && inScopeFn(path);
		const usages = new Map<ts.Symbol, SymbolUsage>();
		const declarationNames = new Set<ts.Node>();
		const declarationOwners = new Map<ts.Node, SymbolUsage>();
		const moduleTestReferences = new Map<string, Set<string>>();
		for (const file of graph.sourceFiles) {
			const path = graph.relativePathFn(file.fileName);
			if (
				!isCandidateFileFn(path) ||
				!graph.productionFiles.has(path) ||
				file.isDeclarationFile
			)
				continue;
			const collectFn = (node: ts.Node) => {
				const declaration = declarationFn(node);
				if (declaration !== undefined) {
					const { kind, name } = declaration;
					const symbolName = literalNameFn(name);
					const symbol = checker.getSymbolAtLocation(name);
					if (symbolName !== undefined && symbol !== undefined) {
						declarationNames.add(name);
						// Optional never excludes defined values in this variant.
						if (isExclusiveUnionSlotFn(node, checker)) return;
						let usage = usages.get(symbol);
						if (usage === undefined) {
							usage = {
								kind,
								symbol: symbolName,
								path,
								line: locationFn(file, name),
								productionReads: 0,
								productionCalls: 0,
								productionTypeReferences: 0,
								productionWrites: 0,
								testReferences: 0,
								dynamic: false,
								evidence: new Map(),
							};
							usages.set(symbol, usage);
						}
						declarationOwners.set(node, usage);
					}
				}
				ts.forEachChild(node, collectFn);
			};
			collectFn(file);
		}

		const candidateNames = new Set(
			[
				...usages.keys(),
			].map(({ name }) => name),
		);
		const projectSources = new Set(graph.sourceFiles);
		const constrainedMemberUses = new Map<ts.SignatureDeclaration, readonly MemberUse[]>();
		const inlineMemberUses = new Map<ts.SignatureDeclaration, readonly MemberUse[]>();
		const readInlineCallFn = (
			node: ts.CallExpression,
			declaration: ts.SignatureDeclaration,
			recordFn: RecordUsageFn,
		) => {
			let members = inlineMemberUses.get(declaration);
			if (members === undefined) {
				members = readInlineParameterMembersFn(checker, declaration, candidateNames);
				inlineMemberUses.set(declaration, members);
			}
			if (members.length === 0 || node.arguments.some(ts.isSpreadElement)) return;
			const callee = resolveAliasFn(checker, checker.getSymbolAtLocation(node.expression));
			const exact = callee?.declarations?.some(
				(source) =>
					(ts.isFunctionDeclaration(source) && source === declaration) ||
					(isConstDeclarationFn(source) && source.initializer === declaration),
			);
			if (!exact) return;
			for (const { parameterIndex, name, mode } of members) {
				const argument = node.arguments[parameterIndex];
				if (argument !== undefined)
					recordFn(
						propertiesNamedFn(checker, checker.getTypeAtLocation(argument), name),
						mode,
						node,
					);
			}
		};
		const readCallMemberUsesFn = (node: ts.CallExpression, recordFn: RecordUsageFn) => {
			const signature = checker.getResolvedSignature(node);
			const declaration = signature?.getDeclaration();
			if (
				signature === undefined ||
				declaration === undefined ||
				declaration.getSourceFile().isDeclarationFile ||
				!projectSources.has(declaration.getSourceFile())
			)
				return;
			readInlineCallFn(node, declaration, recordFn);
			if (declaration.typeParameters === undefined) return;
			let members = constrainedMemberUses.get(declaration);
			if (members === undefined) {
				members = readConstrainedMembersFn(checker, declaration, candidateNames);
				constrainedMemberUses.set(declaration, members);
			}
			if (members.length === 0) return;
			const inferred = checker.getTypeArgumentsForResolvedSignature(signature);
			for (const { parameterIndex, name, mode } of members) {
				const type = inferred?.[parameterIndex];
				if (type !== undefined && !type.isTypeParameter())
					recordFn(propertiesNamedFn(checker, type, name), mode, node);
			}
		};

		const canonical = new Map<ts.Symbol, readonly SymbolUsage[]>();
		const resolveUsageFn = (symbol: ts.Symbol): readonly SymbolUsage[] => {
			const cached = canonical.get(symbol);
			if (cached !== undefined) return cached;
			const resolved =
				symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
			if (!candidateNames.has(resolved.name)) return [];
			const targets = new Set<SymbolUsage>();
			for (const source of [
				resolved,
				...checker.getRootSymbols(resolved),
			]) {
				const usage = usages.get(source);
				if (usage !== undefined) targets.add(usage);
				const member = satisfiedMemberFn(checker, source);
				if (member === undefined) continue;
				for (const declaration of [
					member,
					...checker.getRootSymbols(member),
				]) {
					const memberUsage = usages.get(declaration);
					if (memberUsage !== undefined) targets.add(memberUsage);
				}
			}
			const result = [
				...targets,
			];
			canonical.set(symbol, result);
			return result;
		};
		recordFrameworkCallsFn(graph, checker, resolveUsageFn);

		const readProjectedUsagesFn = readProjectedMemberUsagesFn({
			checker,
			program: graph.program,
			productionFiles: graph.sourceFiles.filter((file) =>
				graph.productionFiles.has(graph.relativePathFn(file.fileName)),
			),
			candidateNames,
			resolveUsageFn,
		});

		const recordTestModuleFn = (
			symbol: ts.Symbol,
			path: string,
			file: ts.SourceFile,
			node: ts.Node,
		) => {
			const resolved = resolveAliasFn(checker, symbol);
			for (const declaration of resolved?.declarations ?? []) {
				const source = graph.relativePathFn(declaration.getSourceFile().fileName);
				if (
					source === path ||
					!isCandidateFileFn(source) ||
					graph.productionFiles.has(source)
				)
					continue;
				const sites = moduleTestReferences.get(source) ?? new Set<string>();
				sites.add(`${path}:${locationFn(file, node)}`);
				moduleTestReferences.set(source, sites);
			}
		};

		for (const file of graph.sourceFiles) {
			const path = graph.relativePathFn(file.fileName);
			const test = graph.testFiles.has(path);
			if (!test && !graph.productionFiles.has(path)) continue;
			const recordFn = (
				symbols: readonly (ts.Symbol | undefined)[],
				mode: Usage,
				node: ts.Node,
				owner?: SymbolUsage,
			) => {
				const targets = new Set<SymbolUsage>();
				for (const symbol of symbols) {
					if (symbol === undefined) continue;
					for (const target of resolveUsageFn(symbol)) targets.add(target);
					for (const target of readProjectedUsagesFn(symbol, mode, node))
						targets.add(target);
					if (test) recordTestModuleFn(symbol, path, file, node);
				}
				if (targets.size === 0) return;
				const site = `${path}:${locationFn(file, node)}`;
				for (const target of targets)
					if (target !== owner) addUsageFn(target, mode, test, site);
			};

			const scanFn = (node: ts.Node, enclosing?: SymbolUsage) => {
				const owner = declarationOwners.get(node) ?? enclosing;
				const recordHereFn: RecordUsageFn = (symbols, mode, site) =>
					recordFn(symbols, mode, site, owner);
				readStructuredReferenceFn(node, checker, recordHereFn);
				if (ts.isCallExpression(node)) {
					readCallReferenceFn(node, checker, graph.program, recordHereFn);
					readCallMemberUsesFn(node, recordHereFn);
				}
				readNamedReferenceFn(node, checker, declarationNames, recordHereFn);
				ts.forEachChild(node, (child) => scanFn(child, owner));
			};
			ts.forEachChild(file, (child) => scanFn(child));
		}

		const candidates: analyzeRepositoryUsageFx.Candidate[] = [];
		for (const usage of usages.values()) {
			const category = categoryFn(usage);
			if (category === undefined) continue;
			const { dynamic: _dynamic, evidence, ...counts } = usage;
			candidates.push({
				...counts,
				category,
				evidence: [
					...evidence,
				].flatMap(([kind, locations]) =>
					[
						...locations,
					].map((location) => `${kind} ${location}`),
				),
			});
		}
		for (const file of graph.sourceFiles) {
			const path = graph.relativePathFn(file.fileName);
			if (
				!isCandidateFileFn(path) ||
				graph.productionFiles.has(path) ||
				graph.testFiles.has(path) ||
				file.isDeclarationFile
			)
				continue;
			const sites = moduleTestReferences.get(path);
			candidates.push({
				category: "unreachable-module",
				kind: "module",
				symbol: path.split("/").at(-1) ?? path,
				path,
				line: 1,
				productionReads: 0,
				productionCalls: 0,
				productionTypeReferences: 0,
				productionWrites: 0,
				testReferences: sites?.size ?? 0,
				evidence: [
					...(sites ?? []),
				]
					.slice(0, 2)
					.map((site) => `test reference ${site}`),
			});
		}
		candidates.sort((left, right) => {
			if (left.path === right.path) return left.line - right.line;
			return left.path < right.path ? -1 : 1;
		});
		return {
			scope: scopePath || ".",
			sourceFingerprint: graph.sourceFingerprint,
			productionFileCount: graph.productionFiles.size,
			testFileCount: graph.testFiles.size,
			roots: graph.roots,
			dynamicImports: graph.dynamicImports,
			candidates,
			testOnlyInputs: readTestOnlyParameterInputsFn({
				...graph,
				inScopeFn: isCandidateFileFn,
			}),
		};
	});
});
