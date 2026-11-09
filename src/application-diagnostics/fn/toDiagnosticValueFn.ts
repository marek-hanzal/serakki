import { type DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { toDiagnosticValueResultFn } from "~/application-diagnostics/fn/toDiagnosticValueResultFn";
import { DiagnosticValueSerializedLengthLimit } from "~/application-diagnostics/constant/DiagnosticValueSerializedLengthLimit";
export const toDiagnosticValueFn = (value: unknown): DiagnosticValueSchema.Type =>
	toDiagnosticValueResultFn(value, DiagnosticValueSerializedLengthLimit).value;
