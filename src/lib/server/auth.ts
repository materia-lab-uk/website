// No user accounts on the website. Enquirers reach their project with its secret
// accessKey (cookie set when they submitted, or the ?k= link emailed to them).
// Staff manage enquiries in app.materia-lab.uk, behind Cloudflare Access.

import type { Cookies } from '@sveltejs/kit';

// ---------------------------------------------------------------------------
// Project access keys
// ---------------------------------------------------------------------------

export function randomId(bytes = 8): string {
	return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const newAccessKey = () => randomId(24);

const cookieName = (projectId: string) => `ml_p_${projectId}`;

export function rememberProject(cookies: Cookies, projectId: string, key: string) {
	cookies.set(cookieName(projectId), key, {
		path: '/',
		httpOnly: true,
		secure: true,
		sameSite: 'lax',
		maxAge: 60 * 60 * 24 * 90,
	});
}

function sameKey(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

/**
 * True if the request holds this project's key (cookie or ?k=).
 * A valid ?k= is stored as a cookie so the emailed link only needs opening once.
 */
export function canSeeProject(
	sub: { id: string; accessKey?: string },
	cookies: Cookies,
	url?: URL,
): boolean {
	if (!sub.accessKey) return false; // pre-Dec-2026 projects: staff only, in the app
	const fromCookie = cookies.get(cookieName(sub.id));
	if (fromCookie && sameKey(fromCookie, sub.accessKey)) return true;
	const fromUrl = url?.searchParams.get('k');
	if (fromUrl && sameKey(fromUrl, sub.accessKey)) {
		rememberProject(cookies, sub.id, sub.accessKey);
		return true;
	}
	return false;
}
