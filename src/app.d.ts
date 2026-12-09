// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		interface Platform {
			env: {
				SUBMISSIONS: KVNamespace;
				UPLOADS: R2Bucket;
				AERIS_SECRET: string;
				EMAIL_RELAY_TOKEN: string;
			};
		}
	}
}

export {};
