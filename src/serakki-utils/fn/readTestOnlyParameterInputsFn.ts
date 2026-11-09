import * as ts from "@typescript/native/ast";
import { type Checker, type Program, type Symbol, SymbolFlags } from "@typescript/native/sync";

export namespace readTestOnlyParameterInputsFn {
	export interface Input {
		readonly path: string;
		readonly line: number;
		readonly input: string;
		readonly productionOmissions: number;
		readonly testSupplies: number;
		readonly evidence: readonly string[];
	}
}

interface Props {
	readonly program: Program;
	readonly sourceFiles: readonly ts.SourceFile[];
	readonly productionFiles: ReadonlySet<string>;
	readonly testFiles: ReadonlySet<string>;
	readonly relativePathFn: (fileName: string) => string;
	readonly inScopeFn: (path: string) => boolean;
}

interface Slot {
	readonly index: number;
	readonly key?: string;
	readonly node: ts.Node;
	readonly label: string;
	productionOmissions: number;
	testSupplies: number;
	unsafe: boolean;
	readonly omittedAt: Set<string>;
	readonly suppliedAt: Set<string>;
}

type CallableDeclaration = ts.FunctionDeclaration | ts.VariableDeclaration;

interface Callable {
	readonly name: ts.Identifier;
	readonly slots: readonly Slot[];
	escaped: boolean;
}

const objectPrototypeKeys = new Set([
	"__defineGetter__",
	"__defineSetter__",
	"__lookupGetter__",
	"__lookupSetter__",
	"__proto__",
	"constructor",
	"hasOwnProperty",
	"isPrototypeOf",
	"propertyIsEnumerable",
	"toLocaleString",
	"toString",
	"valueOf",
]);

const unaliasFn = (checker: Checker, symbol: Symbol | undefined) =>
	symbol !== undefined && (symbol.flags & SymbolFlags.Alias) !== 0
		? checker.getAliasedSymbol(symbol)
		: symbol;

const resolveSymbolFn = (checker: Checker, node: ts.Node) =>
	unaliasFn(checker, checker.getSymbolAtLocation(node));

const isConstFn = (node: ts.VariableDeclaration) => (node.parent.flags & ts.NodeFlags.Const) !== 0;

const readEffectBodyFn = (call: ts.CallExpression, checker: Checker) => {
	if (call.arguments.length !== 1) return undefined;
	const body = call.arguments[0];
	if (!ts.isArrowFunction(body) && !ts.isFunctionExpression(body)) return undefined;
	const callee = call.expression;
	const traced = ts.isCallExpression(callee);
	if (
		traced &&
		(callee.arguments.length !== 1 || !ts.isStringLiteralLikeNode(callee.arguments[0]))
	)
		return undefined;
	const factory = resolveSymbolFn(checker, traced ? callee.expression : callee);
	if (
		factory === undefined ||
		(factory.name !== "fn" && (traced || factory.name !== "fnUntraced"))
	)
		return undefined;
	return factory.declarations?.some((declaration) =>
		declaration
			.resolve()
			?.getSourceFile()
			.fileName.replaceAll("\\", "/")
			.includes("/node_modules/effect/"),
	)
		? body
		: undefined;
};

const readBodyFn = (
	node: CallableDeclaration,
	checker: Checker,
): ts.FunctionLikeDeclaration | undefined => {
	if (ts.isFunctionDeclaration(node)) return node.body === undefined ? undefined : node;
	if (!isConstFn(node) || node.type !== undefined) return undefined;
	const value = node.initializer;
	if (value === undefined) return undefined;
	if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) return value;
	return ts.isCallExpression(value) ? readEffectBodyFn(value, checker) : undefined;
};

const makeSlotFn = (index: number, node: ts.Node, label: string, key?: string): Slot => ({
	index,
	key,
	node,
	label,
	productionOmissions: 0,
	testSupplies: 0,
	unsafe: false,
	omittedAt: new Set(),
	suppliedAt: new Set(),
});

const readOptionsSlotsFn = (
	parameter: ts.ParameterDeclaration,
	index: number,
	checker: Checker,
) => {
	if (parameter.type === undefined) return [];
	const type = checker.getTypeFromTypeNode(parameter.type);
	if (
		type.isUnionType() ||
		type.isIntersectionType() ||
		checker.getIndexInfosOfType(type).length > 0
	)
		return [];
	return checker.getPropertiesOfType(type).flatMap((symbol) => {
		const member = symbol.declarations[0]?.resolve();
		if (
			symbol.declarations?.length !== 1 ||
			member === undefined ||
			!ts.isPropertySignatureDeclaration(member) ||
			member.getSourceFile().isDeclarationFile ||
			member.postfixToken?.kind !== ts.SyntaxKind.QuestionToken ||
			member.type?.kind === ts.SyntaxKind.NeverKeyword ||
			(!ts.isIdentifier(member.name) && !ts.isStringLiteral(member.name))
		)
			return [];
		const key = member.name.text;
		if (objectPrototypeKeys.has(key)) return [];
		return [
			makeSlotFn(index, parameter, `arg ${index + 1}.${key}`, key),
		];
	});
};

const referenceSymbolFn = (checker: Checker, name: ts.Identifier) =>
	ts.isShorthandPropertyAssignment(name.parent)
		? unaliasFn(checker, checker.getShorthandAssignmentValueSymbol(name.parent))
		: resolveSymbolFn(checker, name);

const isTypeReferenceFn = (name: ts.Identifier) => {
	let reference: ts.EntityName = name;
	while (ts.isQualifiedName(reference.parent)) reference = reference.parent;
	const parent = reference.parent;
	if (ts.isExpressionWithTypeArguments(parent)) {
		const heritage = parent.parent;
		return (
			ts.isHeritageClause(heritage) &&
			(!ts.isClassLikeDeclaration(heritage.parent) ||
				heritage.token === ts.SyntaxKind.ImplementsKeyword)
		);
	}
	return ts.isTypeNode(parent);
};

const readSlotsFn = (body: ts.FunctionLikeDeclaration, checker: Checker) => {
	if (
		body.typeParameters !== undefined ||
		body.parameters.some(
			({ dotDotDotToken, name }) =>
				dotDotDotToken !== undefined ||
				(ts.isIdentifier(name) && name.text === "this") ||
				ts.isArrayBindingPattern(name) ||
				(ts.isObjectBindingPattern(name) &&
					name.elements.some(
						(element) =>
							element.dotDotDotToken !== undefined ||
							element.name === undefined ||
							!ts.isIdentifier(element.name),
					)),
		)
	)
		return [];
	return body.parameters.flatMap((parameter, index) => [
		...(ts.isIdentifier(parameter.name) &&
		(parameter.questionToken !== undefined || parameter.initializer !== undefined)
			? [
					makeSlotFn(index, parameter, parameter.name.text),
				]
			: []),
		...readOptionsSlotsFn(parameter, index, checker),
	]);
};

const readLiteralKeysFn = (argument: ts.Expression | undefined) => {
	if (argument === undefined || !ts.isObjectLiteralExpression(argument)) return undefined;
	const keys = new Set<string>();
	for (const member of argument.properties) {
		if (ts.isSpreadAssignment(member)) return undefined;
		const name = member.name;
		if (
			(!ts.isIdentifier(name) && !ts.isStringLiteral(name) && !ts.isNumericLiteral(name)) ||
			name.text === "__proto__"
		)
			return undefined;
		keys.add(name.text);
	}
	return keys;
};

const lineFn = (node: ts.Node) => {
	const file = node.getSourceFile();
	return file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1;
};

const locationFn = (path: string, node: ts.Node) => `${path}:${lineFn(node)}`;

const recordCallFn = (callable: Callable, call: ts.CallExpression, path: string, test: boolean) => {
	const keys = new Map<number, ReadonlySet<string> | undefined>();
	for (const slot of callable.slots) {
		if (slot.unsafe) continue;
		const argument = call.arguments[slot.index];
		let supplied = argument !== undefined;
		if (slot.key !== undefined && argument !== undefined) {
			if (!keys.has(slot.index)) keys.set(slot.index, readLiteralKeysFn(argument));
			const known = keys.get(slot.index);
			if (known === undefined) {
				slot.unsafe = true;
				continue;
			}
			supplied = known.has(slot.key);
		}
		if (!test && supplied) {
			slot.unsafe = true;
		} else if (test && supplied) {
			slot.testSupplies++;
			if (slot.suppliedAt.size < 2) slot.suppliedAt.add(locationFn(path, argument ?? call));
		} else if (!test) {
			slot.productionOmissions++;
			if (slot.omittedAt.size < 2) slot.omittedAt.add(locationFn(path, call));
		}
	}
};

const readCallableDeclarationsFn = (statement: ts.Statement): readonly CallableDeclaration[] => {
	if (ts.isFunctionDeclaration(statement))
		return [
			statement,
		];
	if (ts.isVariableStatement(statement)) return statement.declarationList.declarations;
	return [];
};

const collectCallablesFn = (
	{ sourceFiles, productionFiles, relativePathFn, inScopeFn }: Props,
	checker: Checker,
) => {
	const callables = new Map<Symbol, Callable>();
	for (const file of sourceFiles) {
		const path = relativePathFn(file.fileName);
		if (file.isDeclarationFile || !productionFiles.has(path) || !inScopeFn(path)) continue;
		for (const statement of file.statements) {
			for (const declaration of readCallableDeclarationsFn(statement)) {
				const name = declaration.name;
				if (name === undefined || !ts.isIdentifier(name)) continue;
				const body = readBodyFn(declaration, checker);
				if (body === undefined || body.parameters.length === 0) continue;
				const symbol = resolveSymbolFn(checker, name);
				if (
					symbol === undefined ||
					symbol.declarations.filter(
						(declaration) => declaration.kind === ts.SyntaxKind.FunctionDeclaration,
					).length !== (ts.isFunctionDeclaration(declaration) ? 1 : 0)
				)
					continue;
				const slots = readSlotsFn(body, checker);
				if (slots.length === 0) continue;
				callables.set(symbol, {
					name,
					slots,
					escaped: false,
				});
			}
		}
	}
	return callables;
};

const readRuntimeModuleReferenceFn = (node: ts.Node) => {
	if (ts.isExternalModuleReference(node)) return node.expression;
	if (
		ts.isExportDeclaration(node) &&
		!node.isTypeOnly &&
		node.exportClause !== undefined &&
		ts.isNamespaceExport(node.exportClause)
	)
		return node.moduleSpecifier;
	if (!ts.isCallExpression(node)) return undefined;
	const callee = node.expression;
	return callee.kind === ts.SyntaxKind.ImportKeyword ||
		(ts.isIdentifier(callee) && callee.text === "require")
		? node.arguments[0]
		: undefined;
};

const recordReferenceFn = (
	name: ts.Identifier,
	checker: Checker,
	callables: ReadonlyMap<Symbol, Callable>,
	path: string,
	test: boolean,
) => {
	const symbol = referenceSymbolFn(checker, name);
	const callable = symbol === undefined ? undefined : callables.get(symbol);
	if (callable === undefined || callable.escaped) return;
	const parent = name.parent;
	// Import declarations and type namespaces do not expose a second runtime callable.
	if (
		callable.name === name ||
		ts.isImportSpecifier(parent) ||
		ts.isImportClause(parent) ||
		(ts.isModuleDeclaration(parent) && parent.name === name)
	)
		return;
	if (
		ts.isCallExpression(parent) &&
		parent.expression === name &&
		parent.questionDotToken === undefined &&
		!parent.arguments.some(ts.isSpreadElement) &&
		checker.getTypeAtLocation(name).getCallSignatures().length === 1
	)
		recordCallFn(callable, parent, path, test);
	else callable.escaped = true;
};

const scanCallSitesFn = (
	{ sourceFiles, productionFiles, testFiles, relativePathFn }: Props,
	checker: Checker,
	callables: ReadonlyMap<Symbol, Callable>,
) => {
	const candidateNames = new Set(
		[
			...callables.values(),
		].map(({ name }) => name.text),
	);
	const seenModules = new Set<Symbol>();
	const escapeNamespaceFn = (specifier: ts.Node) => {
		if (!ts.isStringLiteralLikeNode(specifier)) return;
		const module = resolveSymbolFn(checker, specifier);
		if (
			module === undefined ||
			(module.flags & SymbolFlags.Module) === 0 ||
			seenModules.has(module)
		)
			return;
		seenModules.add(module);
		for (const exported of checker.getExportsOfModule(module)) {
			const symbol = unaliasFn(checker, exported);
			const callable = symbol === undefined ? undefined : callables.get(symbol);
			if (callable !== undefined) callable.escaped = true;
		}
	};
	const scanFileFn = (file: ts.SourceFile, path: string, test: boolean) => {
		const importedNames = new Set<string>();
		const registerImportFn = (name: ts.Identifier) => {
			if (candidateNames.has(name.text)) return;
			const symbol = resolveSymbolFn(checker, name);
			if (symbol !== undefined && callables.has(symbol)) importedNames.add(name.text);
		};
		for (const statement of file.statements) {
			if (
				!ts.isImportDeclaration(statement) ||
				statement.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword
			)
				continue;
			const { name, namedBindings } = statement.importClause ?? {};
			if (name !== undefined) registerImportFn(name);
			if (namedBindings === undefined) continue;
			if (ts.isNamespaceImport(namedBindings)) escapeNamespaceFn(statement.moduleSpecifier);
			else
				for (const specifier of namedBindings.elements) {
					if (!specifier.isTypeOnly) registerImportFn(specifier.name);
				}
		}
		const scanFn = (node: ts.Node) => {
			const specifier = readRuntimeModuleReferenceFn(node);
			if (specifier !== undefined) escapeNamespaceFn(specifier);
			if (
				ts.isIdentifier(node) &&
				(candidateNames.has(node.text) || importedNames.has(node.text)) &&
				!isTypeReferenceFn(node)
			)
				recordReferenceFn(node, checker, callables, path, test);
			node.forEachChild(scanFn);
		};
		file.forEachChild(scanFn);
	};
	for (const file of sourceFiles) {
		const path = relativePathFn(file.fileName);
		const test = testFiles.has(path);
		if (file.isDeclarationFile || (!test && !productionFiles.has(path))) continue;
		scanFileFn(file, path, test);
	}
};

/** Finds optional inputs that exact production calls omit and exact test calls supply. */
export const readTestOnlyParameterInputsFn = (
	props: Props,
): readonly readTestOnlyParameterInputsFn.Input[] => {
	const checker = props.program.getProject().checker;
	const callables = collectCallablesFn(props, checker);
	if (callables.size === 0) return [];
	scanCallSitesFn(props, checker, callables);
	return [
		...callables.values(),
	].flatMap(({ name, slots, escaped }) => {
		if (escaped) return [];
		const path = props.relativePathFn(name.getSourceFile().fileName);
		return slots.flatMap((slot) =>
			slot.unsafe || slot.productionOmissions === 0 || slot.testSupplies === 0
				? []
				: [
						{
							path,
							line: lineFn(slot.node),
							input: `${name.text} · ${slot.label}`,
							productionOmissions: slot.productionOmissions,
							testSupplies: slot.testSupplies,
							evidence: [
								...[
									...slot.omittedAt,
								].map((site) => `production omission ${site}`),
								...[
									...slot.suppliedAt,
								].map((site) => `test supply ${site}`),
							],
						},
					],
		);
	});
};
