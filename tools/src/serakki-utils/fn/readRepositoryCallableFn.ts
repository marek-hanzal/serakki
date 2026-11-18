import * as ts from "@typescript/native/ast";
import { type Checker, SymbolFlags } from "@typescript/native/sync";

export const readRepositoryCallableFn = (declaration: ts.Node, checker: Checker) => {
	if (ts.isFunctionDeclaration(declaration))
		return declaration.body === undefined ? undefined : declaration;
	if (!ts.isVariableDeclaration(declaration) || declaration.type !== undefined) return;
	if ((declaration.parent.flags & ts.NodeFlags.Const) === 0) return;
	const value = declaration.initializer;
	if (value === undefined) return;
	if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) return value;
	if (!ts.isCallExpression(value) || value.arguments.length !== 1) return;
	const [body] = value.arguments;
	if (!ts.isArrowFunction(body) && !ts.isFunctionExpression(body)) return;
	const callee = value.expression;
	const traced = ts.isCallExpression(callee);
	if (
		traced &&
		(callee.arguments.length !== 1 || !ts.isStringLiteralLikeNode(callee.arguments[0]))
	)
		return;
	const symbol = checker.getSymbolAtLocation(traced ? callee.expression : callee);
	if (symbol === undefined) return;
	const factory = symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
	if (factory.name !== "fn" && (traced || factory.name !== "fnUntraced")) return;
	return factory.declarations.some((handle) =>
		handle
			.resolve()
			?.getSourceFile()
			.fileName.replaceAll("\\", "/")
			.includes("/node_modules/effect/"),
	)
		? body
		: undefined;
};
