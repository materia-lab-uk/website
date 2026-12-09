/** Constant-time check of the shared secret that Aeris (on the VPS) sends as a Bearer token. */
export function isAeris(request: Request, secret: string | undefined): boolean {
	if (!secret || secret.length < 24) return false;
	const a = request.headers.get('authorization') || '';
	const b = `Bearer ${secret}`;
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}
