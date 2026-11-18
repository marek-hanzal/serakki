import { resolve } from "node:path";
import { Effect } from "effect";
import * as ts from "@typescript/native/ast";
import {
	CheckFlags,
	type Checker,
	IndexKind,
	ObjectFlags,
	type Program,
	type Signature,
	SignatureKind,
	type Symbol,
	SymbolFlags,
	TypeFlags,
	type Type,
	type InterfaceType,
} from "@typescript/native/sync";
import { readRepositoryUsageProgramFx } from "~tools/serakki-utils/fx/readRepositoryUsageProgramFx";
import { readRepositoryCallableFn } from "~tools/serakki-utils/fn/readRepositoryCallableFn";
import { readTestOnlyParameterInputsFn } from "~tools/serakki-utils/fn/readTestOnlyParameterInputsFn";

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
		readonly compilerVersion: string;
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
		ts.isPropertySignatureDeclaration(node) ||
		ts.isMethodSignatureDeclaration(node) ||
		ts.isPropertyDeclaration(node) ||
		(ts.isMethodDeclaration(node) && ts.isClassLikeDeclaration(node.parent)) ||
		(ts.isAccessorDeclaration(node) && ts.isClassLikeDeclaration(node.parent))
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
				kind: statement.modifierFlags & ts.ModifierFlags.Export ? "export" : "local",
				name: node.name,
			};
		if (
			ts.isIdentifier(node.name) &&
			(/(?:Fn|Fx)$/u.test(node.name.text) ||
				(node.initializer !== undefined && ts.isFunctionLikeDeclaration(node.initializer)))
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
	if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node) || ts.isStringLiteralLikeNode(node))
		return node.text;
	if (ts.isNumericLiteral(node)) return node.text;
	if (ts.isComputedPropertyName(node) && ts.isStringLiteralLikeNode(node.expression))
		return node.expression.text;
	return undefined;
};

const declaredPropertyKeyFn = (name: ts.PropertyName) =>
	ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)
		? name.text
		: undefined;

const isExclusiveUnionSlotFn = (node: ts.Node, checker: Checker) => {
	if (
		!ts.isPropertySignatureDeclaration(node) ||
		node.postfixToken?.kind !== ts.SyntaxKind.QuestionToken
	)
		return false;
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
			if (
				!ts.isPropertySignatureDeclaration(member) ||
				member.postfixToken?.kind === ts.SyntaxKind.QuestionToken
			)
				return false;
			if (declaredPropertyKeyFn(member.name) !== key || member.type === undefined)
				return false;
			const type = checker.getTypeFromTypeNode(member.type);
			const concreteValue =
				TypeFlags.Object |
				TypeFlags.NonPrimitive |
				TypeFlags.String |
				TypeFlags.StringLiteral |
				TypeFlags.NumberLike |
				TypeFlags.BooleanLike |
				TypeFlags.BigIntLike |
				TypeFlags.ESSymbolLike |
				TypeFlags.Null;
			const choices = type.isUnionType()
				? type.getTypes()
				: [
						type,
					];
			return choices.some((choice) => (choice.flags & concreteValue) !== 0);
		});
	});
};

const isTypeReferenceSiteFn = (node: ts.Node) => {
	const parent = node.parent;
	if (ts.isExpressionWithTypeArguments(parent)) {
		const heritage = parent.parent;
		return (
			ts.isHeritageClause(heritage) &&
			(!ts.isClassLikeDeclaration(heritage.parent) ||
				heritage.token === ts.SyntaxKind.ImplementsKeyword)
		);
	}
	if (ts.isPropertyAccessExpression(parent) || ts.isQualifiedName(parent)) return false;
	return ts.isTypeNode(parent);
};

const accessUsageFn = (node: ts.Node): Usage => {
	let expression = node;
	while (
		ts.isParenthesizedExpression(expression.parent) ||
		ts.isNonNullExpression(expression.parent) ||
		ts.isAsExpression(expression.parent) ||
		ts.isSatisfiesExpression(expression.parent) ||
		ts.isTypeAssertion(expression.parent)
	)
		expression = expression.parent;
	const parent = expression.parent;
	if (isTypeReferenceSiteFn(expression)) return "type";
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

type RecordUsageFn = (symbols: readonly (Symbol | undefined)[], mode: Usage, site: ts.Node) => void;

const resolveAliasFn = (checker: Checker, symbol: Symbol | undefined) => {
	if (symbol === undefined) return undefined;
	return symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
};

const isUtilityFilterPropertyFn = (node: ts.Node, checker: Checker, program: Program) => {
	if (!ts.isPropertySignatureDeclaration(node) || !ts.isTypeLiteralNode(node.parent))
		return false;
	const filter = node.parent;
	const reference = filter.parent;
	if (!ts.isTypeReferenceNode(reference) || reference.typeArguments?.[1] !== filter) return false;
	const symbol = resolveAliasFn(checker, checker.getSymbolAtLocation(reference.typeName));
	if (symbol?.name !== "Extract" && symbol?.name !== "Exclude") return false;
	return symbol.declarations.some((handle) => {
		const declaration = handle.resolve();
		return (
			declaration !== undefined &&
			ts.isTypeAliasDeclaration(declaration) &&
			program.isSourceFileDefaultLibrary(declaration.getSourceFile())
		);
	});
};

const isExternalInterfaceAugmentationFn = (
	node: ts.Node,
	symbol: Symbol,
	checker: Checker,
	program: Program,
) => {
	if (!ts.isInterfaceDeclaration(node) || !ts.isModuleBlock(node.parent)) return false;
	const augmentation = node.parent.parent;
	if (
		!ts.isModuleDeclaration(augmentation) ||
		!ts.isStringLiteral(augmentation.name) ||
		!ts.isSourceFile(augmentation.parent) ||
		!ts.isExternalModule(augmentation.parent)
	)
		return false;
	const target = checker.getSymbolAtLocation(augmentation.name);
	const externalTarget = target?.declarations.some((handle) => {
		const declaration = handle.resolve();
		return (
			declaration !== undefined &&
			program.isSourceFileFromExternalLibrary(declaration.getSourceFile())
		);
	});
	if (externalTarget !== true) return false;
	return symbol.declarations.some((handle) => {
		const declaration = handle.resolve();
		return (
			declaration !== undefined &&
			ts.isInterfaceDeclaration(declaration) &&
			program.isSourceFileFromExternalLibrary(declaration.getSourceFile())
		);
	});
};

const readPropertyFn = (checker: Checker, type: Type, name: string) =>
	// Native JSON RPC rejects lone UTF-16 surrogates; replacing them would change the key.
	name.isWellFormed() ? checker.getPropertyOfType(type, name) : undefined;

const readRootSymbolsFn = (checker: Checker, symbol: Symbol): readonly Symbol[] => {
	const target =
		symbol.checkFlags & CheckFlags.Instantiated ? checker.getTargetSymbol(symbol) : symbol;
	if (!(target.flags & SymbolFlags.Transient))
		return [
			target,
		];

	// Native transient, mapped and union members retain their exact source declaration handles.
	const roots = target.declarations.flatMap((handle) => {
		const declaration = handle.resolve();
		if (declaration === undefined) return [];
		const root = checker.getSymbolOfDeclaration(declaration);
		return root?.name === target.name
			? [
					root,
				]
			: [];
	});
	return roots.length === 0
		? [
				target,
			]
		: roots;
};

const readSatisfiedTypeFn = (checker: Checker, expression: ts.Expression) => {
	const check = expression.parent;
	return ts.isSatisfiesExpression(check) && check.expression === expression
		? checker.getTypeFromTypeNode(check.type)
		: undefined;
};

const readConstWrappedLiteralFn = (literal: ts.Expression) => {
	let expression = literal;
	while (true) {
		const parent = expression.parent;
		if (ts.isParenthesizedExpression(parent)) expression = parent;
		else if (
			(ts.isAsExpression(parent) || ts.isTypeAssertion(parent)) &&
			parent.expression === expression &&
			ts.isTypeReferenceNode(parent.type) &&
			ts.isIdentifier(parent.type.typeName) &&
			parent.type.typeName.text === "const"
		)
			expression = parent;
		else return expression;
	}
};

const readSatisfiedArrayElementTypeFn = (checker: Checker, literal: ts.ObjectLiteralExpression) => {
	const element = readConstWrappedLiteralFn(literal);
	const array = element.parent;
	if (!ts.isArrayLiteralExpression(array)) return undefined;
	const contract = readSatisfiedTypeFn(checker, readConstWrappedLiteralFn(array));
	return contract !== undefined && checker.isArrayType(contract)
		? checker.getIndexTypeOfType(contract, IndexKind.Number)
		: undefined;
};

const readSatisfiedObjectEntryTypeFn = (checker: Checker, literal: ts.ObjectLiteralExpression) => {
	const value = readConstWrappedLiteralFn(literal);
	const entry = value.parent;
	if (!ts.isPropertyAssignment(entry) || entry.initializer !== value) return undefined;
	const object = entry.parent;
	if (!ts.isObjectLiteralExpression(object)) return undefined;
	const contract = readSatisfiedTypeFn(checker, readConstWrappedLiteralFn(object));
	if (contract?.isObjectType() !== true || checker.getIndexInfosOfType(contract).length !== 0)
		return undefined;
	const key = readPlainObjectKeysFn(object)?.find((property) => property.value === value)?.key;
	if (key === undefined) return undefined;
	// Use an enumerated contract member, since property lookup can fall back to Object members.
	const member = checker.getPropertiesOfType(contract).find(({ name }) => name === key.text);
	return member === undefined ? undefined : checker.getTypeOfSymbolAtLocation(member, key);
};

const satisfiedMemberFn = (checker: Checker, property: Symbol) => {
	const literal = property.valueDeclaration?.resolve()?.parent;
	if (literal === undefined || !ts.isObjectLiteralExpression(literal)) return undefined;
	const contract =
		readSatisfiedTypeFn(checker, literal) ??
		readSatisfiedArrayElementTypeFn(checker, literal) ??
		readSatisfiedObjectEntryTypeFn(checker, literal);
	if (contract === undefined) return undefined;
	if (!contract.isUnionType()) return readPropertyFn(checker, contract, property.name);
	const actual = checker.getTypeAtLocation(literal);
	const matching = contract
		.getTypes()
		.filter((member) => checker.isTypeAssignableTo(actual, member));
	return matching.length === 1 ? readPropertyFn(checker, matching[0], property.name) : undefined;
};

const fromPackageFn = (symbol: Symbol | undefined, exportName: string, packageName: string) =>
	symbol?.name === exportName &&
	symbol.declarations?.some((declaration) =>
		declaration
			.resolve()
			?.getSourceFile()
			.fileName.replaceAll("\\", "/")
			.includes(`/node_modules/${packageName}/`),
	);

interface MemberUse {
	readonly parameterIndex: number;
	readonly name: string;
	readonly mode: Usage;
}

const readConstrainedMembersFn = (
	checker: Checker,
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
			const parameter = fromPackageFn(receiver.getAliasSymbol(), "NoInfer", "effect")
				? receiver.getAliasTypeArguments()[0]
				: receiver;
			const parameterIndex = parameter === undefined ? -1 : parameterTypes.indexOf(parameter);
			if (parameterIndex >= 0 && parameters[parameterIndex].constraint !== undefined)
				members.push({
					parameterIndex,
					name: node.name.text,
					mode: accessUsageFn(node),
				});
		}
		node.forEachChild(scanFn);
	};
	declaration.forEachChild(scanFn);
	return members;
};

const readPresentOptionalTypeFn = (type: Type) => {
	if (!type.isUnionType()) return type;
	const members = type.getTypes();
	if (members.length !== 2) return type;
	const [left, right] = members;
	if (left.flags & TypeFlags.Undefined) return right;
	if (right.flags & TypeFlags.Undefined) return left;
	return type;
};

type RelateInstantiatedTypesFn = (formal: Type, actual: Type) => void;

const relateInlineInstantiationFn = (
	checker: Checker,
	formal: Type,
	actual: Type,
	relateFn: RelateInstantiatedTypesFn,
) => {
	if (!formal.isObjectType() || !actual.isObjectType()) return;
	const origin = formal.getSymbol();
	if (origin === undefined || origin.id !== actual.getSymbol()?.id) return;
	const declaration = origin.declarations[0]?.resolve();
	if (origin.declarations.length !== 1 || declaration === undefined) return;

	if (ts.isTypeLiteralNode(declaration)) {
		for (const property of checker.getPropertiesOfType(formal)) {
			const instantiated = readPropertyFn(checker, actual, property.name);
			if (
				instantiated === undefined ||
				checker.getTargetSymbol(instantiated).id !== property.id
			)
				continue;
			relateFn(checker.getTypeOfSymbol(property), checker.getTypeOfSymbol(instantiated));
		}
	} else if (ts.isFunctionTypeNode(declaration)) {
		const original = formal.getCallSignatures();
		const instantiated = actual.getCallSignatures();
		if (original.length === 1 && instantiated.length === 1)
			relateFn(original[0].getReturnType(), instantiated[0].getReturnType());
	}
};

const readResolvedTypeArgumentsFn = (
	checker: Checker,
	node: ts.CallExpression,
	declaration: ts.SignatureDeclaration,
	signature: Signature,
) => {
	const parameters = declaration.typeParameters ?? [];
	const explicit = node.typeArguments ?? [];
	const resolved = new Map<number, Type>();
	const ambiguous = new Set<number>();
	const parameterIndexes = new Map(
		parameters.map((parameter, index) => [
			checker.getTypeAtLocation(parameter).id,
			index,
		]),
	);
	const seen = new Set<string>();
	const authoritative = new Set<number>();
	const relateFn = (formal: Type, actual: Type, depth = 0) => {
		// Recursive aliases can keep generating new pairs of instantiated type IDs.
		if (depth > 8) return;
		const index = parameterIndexes.get(formal.id);
		if (index !== undefined) {
			if (index < explicit.length || authoritative.has(index)) return;
			const prior = resolved.get(index);
			if (prior === undefined) resolved.set(index, actual);
			else if (prior.id !== actual.id) ambiguous.add(index);
			return;
		}
		if (formal.id === actual.id) return;
		const pair = `${formal.id}:${actual.id}`;
		if (seen.has(pair)) return;
		seen.add(pair);
		// Follow only relationships that retain the compiler's exact declared origin.
		if (formal.isTypeReference() && actual.isTypeReference()) {
			if (formal.getTarget().id !== actual.getTarget().id) return;
			const concrete = checker.getTypeArguments(actual);
			for (const [position, argument] of checker.getTypeArguments(formal).entries()) {
				const choice = concrete[position];
				if (choice !== undefined) relateFn(argument, choice, depth + 1);
			}
		} else {
			relateInlineInstantiationFn(checker, formal, actual, (left, right) =>
				relateFn(left, right, depth + 1),
			);
		}
	};
	const original = checker.getSignatureFromDeclaration(declaration);
	const optionalPositions: number[] = [];
	let position = 0;
	for (const parameter of declaration.parameters) {
		if (ts.isIdentifier(parameter.name) && parameter.name.text === "this") continue;
		if (parameter.questionToken !== undefined || parameter.initializer !== undefined) {
			optionalPositions.push(position);
		} else {
			// Both APIs expand a rest slot to its element type consistently.
			relateFn(
				checker.getParameterType(original, position),
				checker.getParameterType(signature, position),
			);
		}
		position++;
	}
	relateFn(original.getReturnType(), signature.getReturnType());
	// Optional positions can introduce undefined independent of the inferred argument.
	for (const index of resolved.keys()) authoritative.add(index);
	for (const index of optionalPositions) {
		relateFn(
			readPresentOptionalTypeFn(checker.getParameterType(original, index)),
			readPresentOptionalTypeFn(checker.getParameterType(signature, index)),
		);
	}
	return parameters.map((_parameter, index) => {
		const type = explicit[index];
		if (type !== undefined) return checker.getTypeFromTypeNode(type);
		return ambiguous.has(index) ? undefined : resolved.get(index);
	});
};

const isPossibleAssignmentTargetFn = (member: ts.PropertyAccessExpression) => {
	let expression: ts.Expression = member;
	while (
		ts.isParenthesizedExpression(expression.parent) ||
		ts.isNonNullExpression(expression.parent) ||
		ts.isAsExpression(expression.parent) ||
		ts.isSatisfiesExpression(expression.parent) ||
		ts.isTypeAssertion(expression.parent)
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
	checker: Checker,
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
						?.declarations.some((member) => member.resolve()?.parent === parameter.type)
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
		node.forEachChild(scanFn);
	};
	declaration.forEachChild(scanFn);
	return uses.filter(({ parameterIndex }) => !escaped.has(parameterIndex));
};

const readLazyExportFn = (node: ts.CallExpression, checker: Checker, recordFn: RecordUsageFn) => {
	const callee = resolveAliasFn(checker, checker.getSymbolAtLocation(node.expression));
	const reactLazy = fromPackageFn(callee, "lazy", "@types/react");
	if (!reactLazy && !fromPackageFn(callee, "lazyRouteComponent", "@tanstack/react-router"))
		return;
	if (reactLazy && node.arguments.length !== 1) return;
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
	if (specifier === undefined || !ts.isStringLiteralLikeNode(specifier)) return;
	const exportName = node.arguments[1];
	if (exportName !== undefined && !ts.isStringLiteralLikeNode(exportName)) return;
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

const propertiesNamedFn = (checker: Checker, type: Type, name: string) => {
	if (type.isUnionType())
		return type.getTypes().map((member) => readPropertyFn(checker, member, name));
	return [
		readPropertyFn(checker, type, name),
	];
};

const readPatternPropertiesFn = (
	checker: Checker,
	type: Type,
	pattern: ts.Expression,
	recordFn: RecordUsageFn,
) => {
	if (!ts.isObjectLiteralExpression(pattern)) {
		recordFn(checker.getPropertiesOfType(type), "dynamic", pattern);
		return;
	}
	for (const property of pattern.properties) {
		const name = ts.isSpreadAssignment(property) ? undefined : literalNameFn(property.name);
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

const readPlainObjectKeysFn = (object: ts.ObjectLiteralExpression) => {
	const names = new Set<string>();
	const keys: {
		readonly key: ts.Identifier | ts.StringLiteral;
		readonly value: ts.Expression;
	}[] = [];
	for (const property of object.properties) {
		if (!ts.isPropertyAssignment(property)) return undefined;
		const key = property.name;
		if (!ts.isIdentifier(key) && !ts.isStringLiteral(key)) return undefined;
		if (key.text === "__proto__" || /^(?:0|[1-9]\d*)$/u.test(key.text)) return undefined;
		if (names.has(key.text)) return undefined;
		names.add(key.text);
		keys.push({
			key,
			value: property.initializer,
		});
	}
	return keys;
};

const readOrderedObjectPatternFn = (
	pattern: ts.ObjectLiteralExpression,
	inputs: readonly Type[],
	checker: Checker,
	recordFn: RecordUsageFn,
): void => {
	const keys = readPlainObjectKeysFn(pattern);
	if (keys === undefined || keys.length === 0) return;

	let remaining = Array.from(
		new Set(
			inputs.flatMap((input) =>
				input.isUnionType()
					? input.getTypes()
					: [
							input,
						],
			),
		),
	);
	for (const [index, { key, value }] of keys.entries()) {
		const symbols = remaining.map((variant) => readPropertyFn(checker, variant, key.text));
		recordFn(symbols, "read", key);
		if (ts.isObjectLiteralExpression(value)) {
			const members: Type[] = [];
			for (const symbol of new Set(symbols))
				if (symbol !== undefined)
					members.push(checker.getTypeOfSymbolAtLocation(symbol, key));
			readOrderedObjectPatternFn(value, members, checker, recordFn);
			return;
		}
		// ts-pattern short-circuits in own-key order. Advance only past a proven string literal.
		if (index === keys.length - 1 || !ts.isStringLiteral(value)) return;
		remaining = remaining.filter((_variant, variantIndex) => {
			const symbol = symbols[variantIndex];
			if (
				symbol === undefined ||
				(symbol.flags &
					(SymbolFlags.Optional | SymbolFlags.GetAccessor | SymbolFlags.SetAccessor)) !==
					0
			)
				return false;
			const member = checker.getTypeOfSymbolAtLocation(symbol, key);
			return member.isStringLiteralType() && member.value === value.text;
		});
		if (remaining.length === 0) return;
	}
};

const readMatchBranchFn = (
	call: ts.CallExpression,
	receiver: ts.CallExpression,
	checker: Checker,
	recordFn: RecordUsageFn,
) => {
	if (call.arguments.length !== 2 || call.arguments.some(ts.isSpreadElement)) return;
	const pattern = call.arguments[0];
	if (!ts.isObjectLiteralExpression(pattern)) return;
	const matcher = checker.getTypeAtLocation(receiver);
	const input = matcher.getAliasTypeArguments()[0];
	if (input === undefined || !fromPackageFn(matcher.getAliasSymbol(), "Match", "ts-pattern"))
		return;
	readOrderedObjectPatternFn(
		pattern,
		[
			input,
		],
		checker,
		recordFn,
	);
};

const matchChainMethods = new Set([
	"with",
	"when",
	"returnType",
	"narrow",
]);

const readMatchPatternsFn = (
	root: ts.CallExpression,
	checker: Checker,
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

const readLibraryCallFn = (node: ts.CallExpression, checker: Checker, recordFn: RecordUsageFn) => {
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
	checker: Checker,
	recordFn: RecordUsageFn,
	type: Type,
	key: ts.Node,
	mode: Usage,
) => {
	if (ts.isStringLiteralLikeNode(key) || ts.isNumericLiteral(key)) {
		recordFn(propertiesNamedFn(checker, type, key.text), mode, key);
		return;
	}
	if (ts.isElementAccessExpression(key.parent) && key.parent.argumentExpression === key) {
		const keyType = checker.getTypeAtLocation(key);
		const choices = keyType.isUnionType()
			? keyType.getTypes()
			: [
					keyType,
				];
		if (
			choices.every((choice) => choice.isStringLiteralType() || choice.isNumberLiteralType())
		) {
			for (const name of new Set(choices.map((choice) => String(choice.value))))
				recordFn(propertiesNamedFn(checker, type, name), mode, key);
			return;
		}
	}
	recordFn(checker.getPropertiesOfType(type), "dynamic", key);
};

const readStructuredReferenceFn = (node: ts.Node, checker: Checker, recordFn: RecordUsageFn) => {
	if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
		const type = checker.getTypeAtLocation(node.parent);
		const key = node.propertyName ?? node.name ?? node;
		const name = literalNameFn(key);
		if (name === undefined || node.dotDotDotToken !== undefined)
			recordFn(checker.getPropertiesOfType(type), "dynamic", key);
		else
			recordFn(
				[
					readPropertyFn(checker, type, name),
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
			memberAccessUsageFn(node),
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
	checker: Checker,
	recordFn: RecordUsageFn,
	type: Type,
	site: ts.Node,
) => {
	recordFn(checker.getPropertiesOfType(type), "dynamic", site);
	if (!checker.isArrayType(type)) return;
	const element = checker.getIndexTypeOfType(type, IndexKind.Number);
	if (element !== undefined) recordFn(checker.getPropertiesOfType(element), "dynamic", site);
};

const isReadonlyRecordFieldFn = (
	member: ts.TypeElement,
): member is ts.PropertySignatureDeclaration => {
	if (
		!ts.isPropertySignatureDeclaration(member) ||
		member.postfixToken?.kind === ts.SyntaxKind.QuestionToken
	)
		return false;
	if (!ts.isIdentifier(member.name) && !ts.isStringLiteral(member.name)) return false;
	return (member.modifierFlags & ts.ModifierFlags.Readonly) !== 0;
};

const isJsonScalarFn = (type: Type) => {
	const scalar =
		TypeFlags.StringLike | TypeFlags.NumberLike | TypeFlags.BooleanLike | TypeFlags.Null;
	const members = type.isUnionType()
		? type.getTypes()
		: [
				type,
			];
	return members.every((member) => (member.flags & scalar) !== 0);
};

const readReadonlyRecordArrayFn = (checker: Checker, member: ts.TypeElement) => {
	if (!isReadonlyRecordFieldFn(member)) return undefined;
	const array = member.type;
	if (array === undefined || !ts.isTypeOperatorNode(array)) return undefined;
	if (array.operator !== ts.SyntaxKind.ReadonlyKeyword || !ts.isArrayTypeNode(array.type))
		return undefined;
	const element = array.type.elementType;
	if (!ts.isTypeLiteralNode(element) || !element.members.every(isReadonlyRecordFieldFn))
		return undefined;
	if (readPropertyFn(checker, checker.getTypeFromTypeNode(array), "toJSON") !== undefined)
		return undefined;
	return checker.getTypeFromTypeNode(element);
};

const readSerializedInterfaceArraysFn = (
	node: ts.CallExpression,
	type: Type,
	checker: Checker,
	program: Program,
	recordFn: RecordUsageFn,
) => {
	if (node.arguments.length !== 1 || ts.isSpreadElement(node.arguments[0])) return;
	if (!isNamedInterfaceFn(type)) return;
	const signature = checker.getResolvedSignature(node).declaration?.resolve();
	if (signature === undefined || !program.isSourceFileDefaultLibrary(signature.getSourceFile()))
		return;
	if (
		readPropertyFn(checker, type, "toJSON") !== undefined ||
		checker.getIndexInfosOfType(type).length !== 0
	)
		return;
	const declarations = type.getSymbol()?.declarations.map((declaration) => declaration.resolve());
	const [declaration] = declarations ?? [];
	if (
		declarations?.length !== 1 ||
		declaration === undefined ||
		!ts.isInterfaceDeclaration(declaration)
	)
		return;
	// One explicit layer: neither named elements nor nested object fields prove a flat wire record.
	for (const member of declaration.members) {
		const element = readReadonlyRecordArrayFn(checker, member);
		if (element === undefined || readPropertyFn(checker, element, "toJSON") !== undefined)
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
	checker: Checker,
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

const readObjectLiteralValueFn = (value: ts.Expression, checker: Checker) => {
	if (ts.isObjectLiteralExpression(value)) return value;
	if (!ts.isIdentifier(value)) return undefined;
	const declaration = checker.getSymbolAtLocation(value)?.valueDeclaration?.resolve();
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
	checker: Checker,
	program: Program,
	recordFn: RecordUsageFn,
) => {
	readLazyExportFn(node, checker, recordFn);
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
		const declaration = checker.getSymbolAtLocation(receiver)?.valueDeclaration?.resolve();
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

const isNamedInterfaceFn = (type: Type | undefined): type is InterfaceType =>
	type?.isClassOrInterface() === true && (type.objectFlags & ObjectFlags.Interface) !== 0;

type IsArrayInputFn = (node: ts.Expression) => boolean;
type LinkMembersFn = (
	source: Type,
	target: Type,
	options?: {
		readonly isArrayInputFn: IsArrayInputFn;
		readonly requiredSourceMembers?: boolean;
	},
) => void;

const isNativeMethodFn = (
	declaration: ts.Declaration | undefined,
	program: Program,
	owners: readonly string[],
) => {
	if (declaration === undefined || !ts.isMethodSignatureDeclaration(declaration)) return false;
	const owner = declaration.parent;
	return (
		ts.isInterfaceDeclaration(owner) &&
		owners.includes(owner.name.text) &&
		program.isSourceFileDefaultLibrary(owner.getSourceFile())
	);
};

const readNativeArrayReceiverFn = (
	call: ts.CallExpression,
	checker: Checker,
	program: Program,
	methods: readonly string[],
) => {
	const access = call.expression;
	if (!ts.isPropertyAccessExpression(access) || !methods.includes(access.name.text))
		return undefined;
	const signature = checker.getResolvedSignature(call).declaration?.resolve();
	if (
		!isNativeMethodFn(signature, program, [
			"Array",
			"ReadonlyArray",
		])
	)
		return undefined;
	return checker.isArrayType(checker.getTypeAtLocation(access.expression))
		? access.expression
		: undefined;
};

const readSetMemberLinksFn = (
	node: ts.CallExpression,
	checker: Checker,
	program: Program,
	linkFn: LinkMembersFn,
) => {
	if (!ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== "add")
		return;
	const argument = node.arguments[0];
	if (node.arguments.length !== 1 || argument === undefined) return;
	if (
		!isNativeMethodFn(checker.getResolvedSignature(node).declaration?.resolve(), program, [
			"Set",
		])
	)
		return;
	const literal = readObjectLiteralValueFn(argument, checker);
	if (literal === undefined || literal.properties.some(ts.isSpreadAssignment)) return;
	const target = checker.getContextualType(argument);
	if (target === undefined || target.isUnionType() || target.isIntersectionType()) return;
	const source = checker.getTypeAtLocation(literal);
	// Native Set keeps this object, so a read on its inferred type also reads the admitted member.
	return checker.isTypeAssignableTo(source, target) ? linkFn(source, target) : undefined;
};

const readEffectArrayElementFn = (type: Type, checker: Checker) => {
	if (!type.isTypeReference() || !fromPackageFn(type.getTarget().getSymbol(), "Effect", "effect"))
		return undefined;
	const [value] = checker.getTypeArguments(type);
	if (value === undefined || !checker.isArrayType(value)) return undefined;
	const element = checker.getIndexTypeOfType(value, IndexKind.Number);
	return isNamedInterfaceFn(element) ? element : undefined;
};

const readInlineParameterTypeFn = (declaration: ts.Declaration | undefined) => {
	if (declaration === undefined || !ts.isParameterDeclaration(declaration)) return undefined;
	if (declaration.dotDotDotToken !== undefined) return undefined;
	const type = declaration.type;
	return type !== undefined && ts.isTypeLiteralNode(type) ? type : undefined;
};

const linkCallbackParametersFn = (
	callback: ts.ArrowFunction,
	contract: Signature,
	checker: Checker,
	linkFn: LinkMembersFn,
) => {
	for (const [index, parameter] of callback.parameters.entries()) {
		const implementationType = readInlineParameterTypeFn(parameter);
		const inputType = readInlineParameterTypeFn(
			contract.getParameters()[index]?.valueDeclaration?.resolve(),
		);
		if (implementationType === undefined || inputType === undefined) continue;
		const implementation = checker.getTypeFromTypeNode(implementationType);
		const input = checker.getTypeFromTypeNode(inputType);
		if (checker.isTypeAssignableTo(input, implementation)) linkFn(implementation, input);
	}
};

const hasExplicitPropertiesFn = (object: ts.ObjectLiteralExpression) =>
	!object.properties.some(
		(member) => ts.isSpreadAssignment(member) || ts.isComputedPropertyName(member.name),
	);

const readPositionalParameterFn = (callable: ts.FunctionLikeDeclaration, index: number) => {
	const first = callable.parameters[0]?.name;
	const offset = first !== undefined && ts.isIdentifier(first) && first.text === "this" ? 1 : 0;
	return callable.parameters[index + offset];
};

const isAssignmentWriteSiteFn = (node: ts.Node) => {
	let target = node;
	while (true) {
		const usage = accessUsageFn(target);
		if (usage === "write" || usage === "read-write") return true;
		const parent = target.parent;
		if (ts.isForOfStatement(parent) || ts.isForInStatement(parent))
			return parent.initializer === target;
		// A write may reach a binding or member through a destructuring pattern.
		if (
			ts.isArrayLiteralExpression(parent) ||
			ts.isObjectLiteralExpression(parent) ||
			ts.isParenthesizedExpression(parent) ||
			ts.isSpreadElement(parent) ||
			ts.isSpreadAssignment(parent) ||
			((ts.isNonNullExpression(parent) ||
				ts.isAsExpression(parent) ||
				ts.isSatisfiesExpression(parent) ||
				ts.isTypeAssertion(parent)) &&
				parent.expression === target) ||
			(ts.isPropertyAssignment(parent) && parent.initializer === target) ||
			(ts.isShorthandPropertyAssignment(parent) && parent.name === target)
		)
			target = parent;
		else return false;
	}
};

const memberAccessUsageFn = (node: ts.PropertyAccessExpression | ts.ElementAccessExpression) => {
	const mode = accessUsageFn(node);
	return mode === "read" && isAssignmentWriteSiteFn(node) ? "write" : mode;
};

const hasBindingWriteFn = (body: ts.Node, name: ts.Identifier, checker: Checker) => {
	const binding = checker.getSymbolAtLocation(name);
	const visitFn = (node: ts.Node): true | undefined => {
		if (ts.isIdentifier(node) && node.text === name.text && isAssignmentWriteSiteFn(node)) {
			const symbol = ts.isShorthandPropertyAssignment(node.parent)
				? checker.getShorthandAssignmentValueSymbol(node.parent)
				: checker.getSymbolAtLocation(node);
			if (symbol === binding) return true;
		}
		return node.forEachChild(visitFn);
	};
	return binding === undefined || visitFn(body) === true;
};

const readForwardedBindingsFn = (
	call: ts.CallExpression,
	file: ts.SourceFile,
	isArrayInputFn: IsArrayInputFn,
	checker: Checker,
) => {
	if (!ts.isIdentifier(call.expression) || call.arguments.some(ts.isSpreadElement)) return [];
	const helper = checker.getSymbolAtLocation(call.expression)?.valueDeclaration?.resolve();
	if (helper === undefined || helper.getSourceFile() !== file) return [];
	const callable = readRepositoryCallableFn(helper, checker);
	if (callable?.body === undefined) return [];

	const bindings: Symbol[] = [];
	for (const [index, argument] of call.arguments.entries()) {
		if (!ts.isObjectLiteralExpression(argument) || !hasExplicitPropertiesFn(argument)) continue;
		const binding = readPositionalParameterFn(callable, index)?.name;
		if (binding === undefined || !ts.isObjectBindingPattern(binding)) continue;

		for (const { propertyName, name, dotDotDotToken } of binding.elements) {
			if (dotDotDotToken !== undefined || name === undefined || !ts.isIdentifier(name))
				continue;
			const key = literalNameFn(propertyName ?? name);
			if (key === undefined) continue;
			const property = argument.properties.find(
				(candidate) =>
					ts.isPropertyAssignment(candidate) && literalNameFn(candidate.name) === key,
			);
			if (property === undefined || !ts.isPropertyAssignment(property)) continue;
			if (
				!isArrayInputFn(property.initializer) ||
				hasBindingWriteFn(callable.body, name, checker)
			)
				continue;
			const symbol = checker.getSymbolAtLocation(name);
			if (symbol !== undefined) bindings.push(symbol);
		}
	}
	return bindings;
};

const readForwardedArrayInputsFn = (
	owner: ts.FunctionDeclaration,
	argumentIndex: number,
	key: string,
	checker: Checker,
): IsArrayInputFn | undefined => {
	const name = readPositionalParameterFn(owner, argumentIndex)?.name;
	if (name === undefined || !ts.isIdentifier(name)) return undefined;
	const parameter = checker.getSymbolAtLocation(name);
	if (parameter === undefined) return undefined;
	const member = readPropertyFn(checker, checker.getTypeAtLocation(name), key);
	if (member === undefined || !checker.isReadonlySymbol(member)) return undefined;
	if (owner.body === undefined || hasBindingWriteFn(owner.body, name, checker)) return undefined;

	const isParameterFieldFn = (node: ts.Expression) =>
		ts.isPropertyAccessExpression(node) &&
		node.name.text === key &&
		ts.isIdentifier(node.expression) &&
		checker.getSymbolAtLocation(node.expression) === parameter;

	const forwarded = new Set<Symbol>();
	const file = owner.getSourceFile();
	const visitFn = (node: ts.Node) => {
		if (ts.isCallExpression(node))
			for (const binding of readForwardedBindingsFn(node, file, isParameterFieldFn, checker))
				forwarded.add(binding);
		node.forEachChild(visitFn);
	};
	owner.body?.forEachChild(visitFn);
	return (node) => {
		if (isParameterFieldFn(node)) return true;
		if (!ts.isIdentifier(node)) return false;
		const symbol = checker.getSymbolAtLocation(node);
		return symbol !== undefined && forwarded.has(symbol);
	};
};

const readArrayItemSourceFn = (receiver: ts.Expression, checker: Checker, program: Program) => {
	if (ts.isElementAccessExpression(receiver)) return receiver.expression;
	if (!ts.isIdentifier(receiver)) return undefined;
	const declaration = checker.getSymbolAtLocation(receiver)?.valueDeclaration?.resolve();
	if (declaration === undefined) return undefined;
	if (isConstDeclarationFn(declaration)) {
		const loop = declaration.parent.parent;
		return ts.isForOfStatement(loop) &&
			loop.initializer === declaration.parent &&
			loop.awaitModifier === undefined
			? loop.expression
			: undefined;
	}
	if (!ts.isParameterDeclaration(declaration)) return undefined;
	const callback = declaration.parent;
	if (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback)) return undefined;
	if (callback.parameters[0] !== declaration) return undefined;
	const call = callback.parent;
	if (!ts.isCallExpression(call)) return undefined;
	if (call.arguments[0] === callback && declaration.initializer === undefined) {
		const array = readNativeArrayReceiverFn(call, checker, program, [
			"find",
			"map",
			"flatMap",
			"filter",
		]);
		return array !== undefined && !hasBindingWriteFn(callback.body, receiver, checker)
			? array
			: undefined;
	}
	if (call.arguments[1] !== callback) return undefined;
	const callee = resolveAliasFn(checker, checker.getSymbolAtLocation(call.expression));
	return fromPackageFn(callee, "forEach", "effect") &&
		!hasBindingWriteFn(callback.body, receiver, checker)
		? call.arguments[0]
		: undefined;
};

const readArrayArgumentMemberLinksFn = (
	property: ts.PropertyAssignment,
	checker: Checker,
	linkFn: LinkMembersFn,
) => {
	const { parent: argument, initializer: value } = property;
	if (!ts.isObjectLiteralExpression(argument)) return;
	const call = argument.parent;
	if (!ts.isCallExpression(call) || call.arguments.some(ts.isSpreadElement)) return;
	const index = call.arguments.indexOf(argument);
	if (index < 0 || !hasExplicitPropertiesFn(argument)) return;
	if (!ts.isIdentifier(value) && !ts.isPropertyAccessExpression(value)) return;

	const input = checker.getTypeAtLocation(value);
	const parameter = checker.getContextualType(value);
	if (parameter === undefined || input === parameter) return;
	if (!checker.isArrayType(input) || !checker.isArrayType(parameter)) return;
	if (!checker.isTypeAssignableTo(input, parameter)) return;
	const supplied = checker.getIndexTypeOfType(input, IndexKind.Number);
	const received = checker.getIndexTypeOfType(parameter, IndexKind.Number);
	if (!supplied?.isObjectType() || !received?.isObjectType() || supplied === received) return;

	const owner = checker.getResolvedSignature(call).declaration?.resolve();
	const key = literalNameFn(property.name);
	if (
		key === undefined ||
		owner === undefined ||
		!ts.isFunctionDeclaration(owner) ||
		owner.body === undefined
	)
		return;
	const isArrayInputFn = readForwardedArrayInputsFn(owner, index, key, checker);
	if (isArrayInputFn !== undefined)
		linkFn(received, supplied, {
			isArrayInputFn,
		});
};

const readCallbackMemberLinksFn = (
	property: ts.PropertyAssignment,
	checker: Checker,
	linkFn: LinkMembersFn,
) => {
	const callback = property.initializer;
	if (!ts.isArrowFunction(callback) || !ts.isObjectLiteralExpression(property.parent)) return;
	if (!isNamedInterfaceFn(readSatisfiedTypeFn(checker, property.parent))) return;
	const contextual = checker.getContextualType(callback);
	if (contextual === undefined) return;
	const signatures = checker.getSignaturesOfType(contextual, SignatureKind.Call);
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

const readFunctionOwnerFn = (node: ts.Node): ts.FunctionLikeDeclaration | undefined => {
	let parent = node.parent;
	while (parent !== undefined && !ts.isSourceFile(parent)) {
		if (ts.isFunctionLikeDeclaration(parent)) return parent;
		parent = parent.parent;
	}
	return undefined;
};

const readArrayHandoffFn = (checker: Checker, provided: Type, admitted: Type | undefined) => {
	if (admitted === undefined || !checker.isArrayType(provided) || !checker.isArrayType(admitted))
		return undefined;
	if (!checker.isTypeAssignableTo(provided, admitted)) return undefined;
	const source = checker.getIndexTypeOfType(provided, IndexKind.Number);
	const target = checker.getIndexTypeOfType(admitted, IndexKind.Number);
	if (source === undefined || target === undefined || source === target) return undefined;
	// A union's same-name members may represent distinct runtime variants.
	if (!source.isObjectType() && !source.isIntersectionType()) return undefined;
	if (!target.isObjectType() && !target.isIntersectionType()) return undefined;
	return {
		source,
		target,
	};
};

const readNativeArrayMapResultFn = (value: ts.Expression, checker: Checker, program: Program) => {
	if (!ts.isCallExpression(value) || value.arguments.some(ts.isSpreadElement)) return undefined;
	const [callback] = value.arguments;
	if (callback === undefined || !ts.isArrowFunction(callback)) return undefined;
	const body = ts.isParenthesizedExpression(callback.body)
		? callback.body.expression
		: callback.body;
	if (!ts.isObjectLiteralExpression(body) || !hasExplicitPropertiesFn(body)) return undefined;
	return readNativeArrayReceiverFn(value, checker, program, [
		"map",
	]) === undefined
		? undefined
		: checker.getTypeAtLocation(value);
};

const readArrayContainerMemberFn = (value: ts.Expression, checker: Checker, program: Program) => {
	let source = value;
	while (ts.isCallExpression(source)) {
		// Native filter keeps the selected elements, unlike a mapping operation.
		const array = readNativeArrayReceiverFn(source, checker, program, [
			"filter",
		]);
		if (array === undefined) return undefined;
		source = array;
	}
	return ts.isPropertyAccessExpression(source)
		? checker.getSymbolAtLocation(source.name)
		: undefined;
};

const readReturnedArrayMemberLinksFn = (
	node: ts.ReturnStatement,
	checker: Checker,
	program: Program,
	linkFn: LinkMembersFn,
) => {
	const value = node.expression;
	if (value === undefined) return;
	const check = ts.isSatisfiesExpression(value) ? value : undefined;
	const object = check?.expression ?? value;
	if (!ts.isObjectLiteralExpression(object) || !hasExplicitPropertiesFn(object)) return;
	const owner = readFunctionOwnerFn(node);
	const annotation = check?.type ?? owner?.type;
	if (annotation === undefined) return;
	const contract = checker.getTypeFromTypeNode(annotation);
	if (!isNamedInterfaceFn(contract)) return;

	for (const property of object.properties) {
		let provided: Type | undefined;
		if (check === undefined && ts.isShorthandPropertyAssignment(property)) {
			const local = checker
				.getShorthandAssignmentValueSymbol(property)
				?.valueDeclaration?.resolve();
			if (
				local === undefined ||
				!isConstDeclarationFn(local) ||
				local.type === undefined ||
				readFunctionOwnerFn(local) !== owner
			)
				continue;
			provided = checker.getTypeFromTypeNode(local.type);
		} else if (check !== undefined && ts.isPropertyAssignment(property))
			provided = readNativeArrayMapResultFn(property.initializer, checker, program);
		if (provided === undefined || ts.isSpreadAssignment(property)) continue;
		const key = literalNameFn(property.name);
		if (key === undefined || !key.isWellFormed() || key === "__proto__") continue;
		const handoff = readArrayHandoffFn(
			checker,
			provided,
			checker.getTypeOfPropertyOfType(contract, key),
		);
		if (handoff === undefined) continue;
		// An annotation exposes the declared element. `satisfies` exposes the inferred element.
		if (check !== undefined) linkFn(handoff.source, handoff.target);
		else {
			const member = readPropertyFn(checker, contract, key);
			if (member === undefined || !checker.isReadonlySymbol(member)) continue;
			const roots = readRootSymbolsFn(checker, member);
			linkFn(handoff.target, handoff.source, {
				// The container symbol represents every instance. Optional members can vary by producer.
				requiredSourceMembers: true,
				isArrayInputFn: (array) => {
					const container = readArrayContainerMemberFn(array, checker, program);
					return (
						container !== undefined &&
						readRootSymbolsFn(checker, container).some((root) => roots.includes(root))
					);
				},
			});
		}
	}
};

const readCollapsedReturnMembersFn = (
	node: ts.ReturnStatement,
	checker: Checker,
	linkFn: LinkMembersFn,
) => {
	const value = node.expression;
	if (value === undefined || !ts.isIdentifier(value)) return;
	const owner = readFunctionOwnerFn(node);
	if (owner === undefined || owner.type !== undefined) return;
	const local = checker.getSymbolAtLocation(value)?.valueDeclaration?.resolve();
	if (local === undefined || !isConstDeclarationFn(local) || readFunctionOwnerFn(local) !== owner)
		return;
	const array = local.type;
	if (
		array === undefined ||
		!ts.isArrayTypeNode(array) ||
		!ts.isTypeLiteralNode(array.elementType)
	)
		return;
	const result = checker.getSignatureFromDeclaration(owner).getReturnType();
	if (!checker.isArrayType(result)) return;
	const element = checker.getIndexTypeOfType(result, IndexKind.Number);
	const representative = element?.getSymbol()?.valueDeclaration?.resolve();
	if (representative === undefined || !ts.isObjectLiteralExpression(representative)) return;
	const literal = representative.parent;
	if (!ts.isArrayLiteralExpression(literal) || !ts.isReturnStatement(literal.parent)) return;
	if (readFunctionOwnerFn(literal) !== owner) return;

	const declared = checker.getTypeFromTypeNode(array.elementType);
	// TypeScript may retain only one of two equivalent returned array elements.
	if (
		element !== undefined &&
		checker.isTypeAssignableTo(declared, element) &&
		checker.isTypeAssignableTo(element, declared)
	)
		linkFn(element, declared);
};

const readProjectedMemberUsagesFn = ({
	checker,
	program,
	productionFiles,
	candidateNames,
	resolveUsageFn,
}: {
	readonly checker: Checker;
	readonly program: Program;
	readonly productionFiles: readonly ts.SourceFile[];
	readonly candidateNames: ReadonlySet<string>;
	readonly resolveUsageFn: (symbol: Symbol) => readonly SymbolUsage[];
}) => {
	const projectedReads = new Map<
		Symbol,
		{
			readonly usage: SymbolUsage;
			readonly isArrayInputFn?: IsArrayInputFn;
		}[]
	>();
	const linkMembersFn: LinkMembersFn = (source, target, options) => {
		for (const property of checker.getPropertiesOfType(source)) {
			if (!candidateNames.has(property.name)) continue;
			if (options?.requiredSourceMembers && (property.flags & SymbolFlags.Optional) !== 0)
				continue;
			const member = readPropertyFn(checker, target, property.name);
			if (member === undefined || member === property) continue;
			const usages = resolveUsageFn(member);
			if (usages.length === 0) continue;
			for (const root of readRootSymbolsFn(checker, property)) {
				const linked = projectedReads.get(root) ?? [];
				for (const usage of usages)
					linked.push({
						usage,
						isArrayInputFn: options?.isArrayInputFn,
					});
				projectedReads.set(root, linked);
			}
		}
	};
	const scanLinksFn = (node: ts.Node) => {
		if (ts.isCallExpression(node)) readSetMemberLinksFn(node, checker, program, linkMembersFn);
		else if (ts.isPropertyAssignment(node)) {
			readArrayArgumentMemberLinksFn(node, checker, linkMembersFn);
			readCallbackMemberLinksFn(node, checker, linkMembersFn);
		} else if (ts.isReturnStatement(node)) {
			readCollapsedReturnMembersFn(node, checker, linkMembersFn);
			readReturnedArrayMemberLinksFn(node, checker, program, linkMembersFn);
		}
		node.forEachChild(scanLinksFn);
	};
	// Tests can use production members, but they cannot establish a live handoff.
	for (const file of productionFiles) file.forEachChild(scanLinksFn);
	return (symbol: Symbol, mode: Usage, node: ts.Node): readonly SymbolUsage[] => {
		if (projectedReads.size === 0 || !candidateNames.has(symbol.name)) return [];
		if (mode !== "read" && mode !== "call") return [];
		const access = node.parent;
		if (!ts.isPropertyAccessExpression(access) || access.name !== node) return [];
		if (isAssignmentWriteSiteFn(access)) return [];
		return readRootSymbolsFn(checker, symbol).flatMap((root) =>
			(projectedReads.get(root) ?? []).flatMap(({ usage, isArrayInputFn }) => {
				if (isArrayInputFn === undefined)
					return [
						usage,
					];
				const array = readArrayItemSourceFn(access.expression, checker, program);
				return array !== undefined && isArrayInputFn(array)
					? [
							usage,
						]
					: [];
			}),
		);
	};
};

const recordNarrowedPropertyMembersFn = (
	checker: Checker,
	source: Type,
	target: Type,
	value: ts.Expression,
	recordFn: RecordUsageFn,
) => {
	if (source === target) return;
	if (!checker.isTypeAssignableTo(source, target) || checker.isTypeAssignableTo(target, source))
		return;

	// A narrower capability can read the original value through a different member declaration.
	for (const admitted of checker.getPropertiesOfType(target)) {
		const provided = readPropertyFn(checker, source, admitted.name);
		if (provided === undefined || provided === admitted) continue;
		const admittedRoots = readRootSymbolsFn(checker, admitted);
		const handoffRoots = readRootSymbolsFn(checker, provided).filter(
			(root) => !admittedRoots.includes(root),
		);
		recordFn(handoffRoots, "dynamic", value);
	}
};

const readNarrowedPropertyHandoffFn = (
	value: ts.Expression,
	checker: Checker,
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
	contextual: Symbol | undefined,
	checker: Checker,
	recordFn: RecordUsageFn,
) => {
	const declarations = contextual?.declarations.map((declaration) => declaration.resolve());
	if (declarations?.length !== 1) return;
	const declaration = declarations[0];
	if (declaration === undefined || !ts.isPropertySignatureDeclaration(declaration)) return;
	if (!ts.isTypeLiteralNode(declaration.type)) return;
	const target = checker.getTypeFromTypeNode(declaration.type);
	if (!ts.isIdentifier(property.name) || checker.getContextualType(property.name) !== target)
		return;

	const value = checker.getShorthandAssignmentValueSymbol(property);
	if (value === undefined) return;
	const source = checker.getTypeOfSymbolAtLocation(value, property.name);
	const literal = source.getSymbol()?.valueDeclaration?.resolve();
	if (literal === undefined || !ts.isObjectLiteralExpression(literal)) return;
	if (literal.properties.some(ts.isSpreadAssignment)) return;
	if (!isNamedInterfaceFn(readSatisfiedTypeFn(checker, literal))) return;
	recordNarrowedPropertyMembersFn(checker, source, target, property.name, recordFn);
};

const readNamedReferenceFn = (
	node: ts.Node,
	checker: Checker,
	declarationNames: ReadonlySet<ts.Node>,
	recordFn: RecordUsageFn,
) => {
	if (
		!ts.isIdentifier(node) &&
		!ts.isPrivateIdentifier(node) &&
		!ts.isStringLiteralLikeNode(node)
	)
		return;
	const parent = node.parent;
	if (
		ts.isObjectLiteralElementLike(parent) &&
		!ts.isSpreadAssignment(parent) &&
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
					readPropertyFn(checker, source, node.text),
				],
				"read",
				node,
			);
		} else {
			const type = checker.getContextualType(object);
			const property =
				type === undefined ? undefined : readPropertyFn(checker, type, node.text);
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
		const opening = parent.parent.parent;
		const props = ts.isJsxOpeningLikeElement(opening)
			? checker.getContextualTypeForArgumentAtIndex(opening, 0)
			: undefined;
		if (props !== undefined)
			recordFn(
				[
					readPropertyFn(checker, props, node.text),
				],
				"write",
				node,
			);
		return;
	}
	if (ts.isStringLiteralLikeNode(node)) {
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
	const mode = isPropertyName
		? memberAccessUsageFn(parent)
		: accessUsageFn(isQualifiedName ? parent : node);
	recordFn(
		[
			checker.getSymbolAtLocation(node),
		],
		mode,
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
		readonly program: Program;
		readonly repository: string;
	},
	checker: Checker,
	resolveUsageFn: (symbol: Symbol) => readonly SymbolUsage[],
) => {
	for (const { path, name, site } of frameworkCalls) {
		const file = program.getSourceFile(resolve(repository, path));
		const module =
			file === undefined ? undefined : checker.getSymbolOfSourceFile(file.fileName);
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
		const checker = graph.program.getProject().checker;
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
		const usages = new Map<Symbol, SymbolUsage>();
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
			const collectFn = (node: ts.Node): void => {
				const declaration = declarationFn(node);
				if (declaration !== undefined) {
					const { kind, name } = declaration;
					const symbolName = literalNameFn(name);
					const symbol = checker.getSymbolAtLocation(name);
					if (symbolName !== undefined && symbol !== undefined) {
						declarationNames.add(name);
						// The merged interface is visible beyond the scanned graph.
						if (isExternalInterfaceAugmentationFn(node, symbol, checker, graph.program))
							return;
						// Optional never excludes defined values in this variant.
						if (isExclusiveUnionSlotFn(node, checker)) return;
						// Extract and Exclude use this member only for assignability.
						if (isUtilityFilterPropertyFn(node, checker, graph.program))
							return node.forEachChild(collectFn);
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
				node.forEachChild(collectFn);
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
			const exact = callee?.declarations?.some((handle) => {
				const source = handle.resolve();
				return (
					source !== undefined &&
					((ts.isFunctionDeclaration(source) && source === declaration) ||
						(isConstDeclarationFn(source) && source.initializer === declaration))
				);
			});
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
			const declaration = signature.declaration?.resolve();
			if (
				declaration === undefined ||
				!ts.isSignatureDeclaration(declaration) ||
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
			const inferred = readResolvedTypeArgumentsFn(checker, node, declaration, signature);
			for (const { parameterIndex, name, mode } of members) {
				const type = inferred?.[parameterIndex];
				if (type !== undefined && !type.isTypeParameter())
					recordFn(propertiesNamedFn(checker, type, name), mode, node);
			}
		};

		const canonical = new Map<Symbol, readonly SymbolUsage[]>();
		const resolveUsageFn = (symbol: Symbol): readonly SymbolUsage[] => {
			const cached = canonical.get(symbol);
			if (cached !== undefined) return cached;
			const resolved =
				symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
			if (!candidateNames.has(resolved.name)) return [];
			const targets = new Set<SymbolUsage>();
			for (const source of [
				resolved,
				...readRootSymbolsFn(checker, resolved),
			]) {
				const usage = usages.get(source);
				if (usage !== undefined) targets.add(usage);
				const member = satisfiedMemberFn(checker, source);
				if (member === undefined) continue;
				for (const declaration of [
					member,
					...readRootSymbolsFn(checker, member),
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
			symbol: Symbol,
			path: string,
			file: ts.SourceFile,
			node: ts.Node,
		) => {
			const resolved = resolveAliasFn(checker, symbol);
			for (const declaration of resolved?.declarations ?? []) {
				const declarationFile = declaration.resolve()?.getSourceFile();
				if (declarationFile === undefined) continue;
				const source = graph.relativePathFn(declarationFile.fileName);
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
				symbols: readonly (Symbol | undefined)[],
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
				node.forEachChild((child) => scanFn(child, owner));
			};
			file.forEachChild((child) => scanFn(child));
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
			compilerVersion: graph.compilerVersion,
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
}, Effect.scoped);
