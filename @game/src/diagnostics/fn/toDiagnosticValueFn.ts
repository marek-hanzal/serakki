import { type DiagnosticValueSchema } from "~/diagnostics/schema/DiagnosticValueSchema";
import { toDiagnosticValueResultFn } from "~/diagnostics/fn/toDiagnosticValueResultFn";
import { DiagnosticValueSerializedLengthLimit } from "~/diagnostics/constant/DiagnosticValueSerializedLengthLimit";
export const toDiagnosticValueFn = (value: unknown): DiagnosticValueSchema.Type =>
	toDiagnosticValueResultFn(value, DiagnosticValueSerializedLengthLimit).value;
