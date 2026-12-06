import type { Handle } from '@sveltejs/kit';
import { accessEmail, isAdminEmail } from '$lib/server/auth';

// No user accounts. Admin identity comes from Cloudflare Access (which also guards /admin
// at the edge); enquirers reach their project with its secret link. See $lib/server/auth.
// Old account pages: send old links and bookmarks to the enquiry form.
const RETIRED = ['/sign-in', '/sign-up', '/projects'];

export const handle: Handle = async ({ event, resolve }) => {
	if (RETIRED.includes(event.url.pathname.replace(/\/+$/, ''))) {
		return new Response(null, { status: 301, headers: { location: '/start' } });
	}
	const token = event.request.headers.get('cf-access-jwt-assertion') || event.cookies.get('CF_Authorization');
	const email = await accessEmail(token);
	event.locals.adminEmail = isAdminEmail(email) ? email : null;
	event.locals.admin = !!event.locals.adminEmail;

	// Defence in depth: /admin is meant to be behind Access; refuse it here too.
	if (event.url.pathname.startsWith('/admin') && !event.locals.admin) {
		return new Response('Admin only. Sign in through Cloudflare Access.', { status: 403 });
	}
	return resolve(event);
};
