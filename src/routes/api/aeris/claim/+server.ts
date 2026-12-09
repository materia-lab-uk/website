import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { claimNext } from '$lib/server/assess';
import { isAeris } from '$lib/server/aeris';

// Aeris polls this. It returns one job (an assessment or a chat reply) or { job: null, reason }.
// The website enforces the daily cap and any "not before" delay, so Aeris only decides about tokens.
export const POST: RequestHandler = async ({ request, platform }) => {
	const kv = platform?.env?.SUBMISSIONS;
	if (!isAeris(request, platform?.env?.AERIS_SECRET)) return json({ error: 'Unauthorized' }, { status: 401 });
	if (!kv) return json({ error: 'Missing configuration' }, { status: 503 });
	return json(await claimNext(kv));
};
