import { z } from "zod";

/** Server-only connection to the private account-data bucket. */
export const UserDataStorageConfigurationSchema = z.strictObject({
	endpoint: z.url().refine((value) => {
		const url = new URL(value);
		return (
			url.protocol === "https:" &&
			url.username === "" &&
			url.password === "" &&
			url.pathname === "/" &&
			url.search === "" &&
			url.hash === ""
		);
	}),
	region: z.string().min(1),
	bucket: z.string().min(1),
	accessKeyId: z.string().min(1),
	secretAccessKey: z.string().min(1),
});

export type UserDataStorageConfigurationSchema = typeof UserDataStorageConfigurationSchema;
export namespace UserDataStorageConfigurationSchema {
	export type Type = z.infer<UserDataStorageConfigurationSchema>;
}
