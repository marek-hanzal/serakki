import type { ReactNode } from "react";
import type { z } from "zod";

export interface StudioValueControlProps {
	/** Overrides the field's own description only where the UI must say something else. */
	readonly description?: ReactNode;
	readonly error?: string;
	/** The owning schema field: its description is the ⓘ text, see `readFieldMetaFn`. */
	readonly field?: z.core.$ZodType;
	readonly label: string;
	readonly required?: boolean;
}

export namespace StudioValueControlProps {
	export interface Named extends StudioValueControlProps {
		readonly name?: string;
	}
}
