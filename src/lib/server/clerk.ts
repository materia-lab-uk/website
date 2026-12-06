import { createClerkClient } from '@clerk/backend';
import { error } from '@sveltejs/kit';
import { CLERK_SECRET_KEY } from '$env/static/private';
import { isAdmin } from '$lib/server/admin';

export const clerk = createClerkClient({ secretKey: CLERK_SECRET_KEY });

/** Returns the signed-in admin's user id, or throws 401/403. */
export function requireAdmin(locals: App.Locals): string {
	const userId = locals.session?.userId;
	if (!userId) throw error(401, 'You must be signed in');
	if (!isAdmin(userId)) throw error(403, 'Admin access required');
	return userId;
}
