// Who is looking, without user accounts.
//
// - Admin: Cloudflare Access protects /admin (email one-time PIN, team royal-limit-4cb6).
//   Access leaves a signed CF_Authorization cookie; we verify it here and check the email
//   against ADMIN_EMAILS. Configure ADMIN_ACCESS_AUD (the Access application's AUD tag).
// - Enquirers: each project has a secret accessKey. Whoever holds it (from the cookie set
//   when they submitted, or from the ?k= link emailed to them) can see that project.

import { env } from '$env/dynamic/private';
import type { Cookies } from '@sveltejs/kit';

const TEAM_DOMAIN = 'royal-limit-4cb6.cloudflareaccess.com';

let certCache: { keys: (JsonWebKey & { kid?: string })[]; fetched: number } | null = null;

async function accessKeys(refresh = false) {
	if (!refresh && certCache && Date.now() - certCache.fetched < 3600_000) return certCache.keys;
	const res = await fetch(`https://${TEAM_DOMAIN}/cdn-cgi/access/certs`);
	if (!res.ok) return [];
	const body = (await res.json()) as { keys: (JsonWebKey & { kid?: string })[] };
	certCache = { keys: body.keys, fetched: Date.now() };
	return body.keys;
}

function b64urlDecode(s: string): Uint8Array<ArrayBuffer> {
	const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
	return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/** The verified Access email, or null. Never throws. */
export async function accessEmail(token: string | null | undefined): Promise<string | null> {
	const aud = env.ADMIN_ACCESS_AUD;
	if (!token || !aud) return null;
	try {
		const [h, p, s] = token.split('.');
		if (!h || !p || !s) return null;
		const header = JSON.parse(new TextDecoder().decode(b64urlDecode(h)));
		const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(p)));
		let jwk = (await accessKeys()).find((k) => k.kid === header.kid);
		if (!jwk) jwk = (await accessKeys(true)).find((k) => k.kid === header.kid);
		if (!jwk) return null;
		const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
		const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlDecode(s), new TextEncoder().encode(`${h}.${p}`));
		if (!ok) return null;
		const auds: string[] = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
		if (!auds.includes(aud) || payload.iss !== `https://${TEAM_DOMAIN}`) return null;
		if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) return null;
		return payload.email ? String(payload.email).toLowerCase() : null;
	} catch {
		return null;
	}
}

export function isAdminEmail(email: string | null): boolean {
	if (!email) return false;
	const admins = (env.ADMIN_EMAILS || 'nic@materia-lab.uk').split(',').map((e) => e.trim().toLowerCase());
	return admins.includes(email);
}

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
 * True if the request may see this project: admin, or holding its key (cookie or ?k=).
 * A valid ?k= is stored as a cookie so the emailed link only needs opening once.
 */
export function canSeeProject(
	sub: { id: string; accessKey?: string },
	locals: App.Locals,
	cookies: Cookies,
	url?: URL,
): boolean {
	if (locals.admin) return true;
	if (!sub.accessKey) return false; // older projects: admin only
	const fromCookie = cookies.get(cookieName(sub.id));
	if (fromCookie && sameKey(fromCookie, sub.accessKey)) return true;
	const fromUrl = url?.searchParams.get('k');
	if (fromUrl && sameKey(fromUrl, sub.accessKey)) {
		rememberProject(cookies, sub.id, sub.accessKey);
		return true;
	}
	return false;
}
