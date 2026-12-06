// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			admin: boolean;
			adminEmail: string | null;
		}
		// interface PageData {}
		// interface PageState {}
		interface Platform {
			env: {
				SUBMISSIONS: KVNamespace;
				UPLOADS: R2Bucket;
				ANTHROPIC_API_KEY: string;
				CRON_SECRET: string;
				EMAIL_RELAY_TOKEN: string;
				ADMIN_ACCESS_AUD?: string;
				ADMIN_EMAILS?: string;
			};
		}
	}
}

export {};
