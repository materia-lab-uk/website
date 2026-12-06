import type { Handle } from '@sveltejs/kit';

// No user accounts on the website: enquirers use their project's private link
// (see $lib/server/auth), and staff work in app.materia-lab.uk.

// Old account pages: send old links and bookmarks to the enquiry form.
const RETIRED = ['/sign-in', '/sign-up', '/projects'];
const APP_ENQUIRIES = 'https://app.materia-lab.uk/#/enquiries';

export const handle: Handle = async ({ event, resolve }) => {
	const path = event.url.pathname.replace(/\/+$/, '');
	if (RETIRED.includes(path)) {
		return new Response(null, { status: 301, headers: { location: '/start' } });
	}
	if (path === '/admin' || path.startsWith('/admin/')) {
		return new Response(null, { status: 302, headers: { location: APP_ENQUIRIES } });
	}
	return resolve(event);
};
