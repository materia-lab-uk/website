import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { completeAssessment, completeChat, deferJob, parseAssessment } from '$lib/server/assess';
import type { Message } from '$lib/server/assess';
import { randomId } from '$lib/server/auth';
import { isAeris } from '$lib/server/aeris';
import { sendEmail, assessmentReadyEmail } from '$lib/server/email';

// Aeris posts the outcome of a claimed job here:
//   { id, type: 'assessment', text }   raw model reply, parsed here
//   { id, type: 'chat', text }
//   { id, type: 'defer' , of: 'assessment' | 'chat' }  tokens low or CLI failed: retry tomorrow
export const POST: RequestHandler = async ({ request, platform }) => {
	const kv = platform?.env?.SUBMISSIONS;
	if (!isAeris(request, platform?.env?.AERIS_SECRET)) return json({ error: 'Unauthorized' }, { status: 401 });
	if (!kv) return json({ error: 'Missing configuration' }, { status: 503 });

	const body = await request.json().catch(() => null);
	const id = typeof body?.id === 'string' ? body.id : '';
	const type = body?.type;
	if (!id || !['assessment', 'chat', 'defer'].includes(type)) return json({ error: 'Bad request' }, { status: 400 });

	if (type === 'defer') {
		const of = body.of === 'chat' ? 'chat' : 'assessment';
		return json({ ok: await deferJob(kv, of, id) });
	}

	const text = String(body.text || '');

	if (type === 'chat') {
		const content = text.trim().slice(0, 4000);
		if (!content) return json({ error: 'Empty reply' }, { status: 400 });
		const message: Message = { id: randomId(), userId: 'ai', userName: 'Materia Lab AI', content, createdAt: new Date().toISOString() };
		return json({ ok: await completeChat(kv, id, message) });
	}

	const assessment = parseAssessment(text);
	if (!assessment) return json({ error: 'Could not parse assessment' }, { status: 422 });
	const sub = await completeAssessment(kv, id, assessment);
	if (!sub) return json({ error: 'Not found' }, { status: 404 });

	// Welcome message and "your analysis is ready" email, as the old queue did.
	if (!sub.messages || sub.messages.length === 0) {
		const firstName = sub.name.split(' ')[0];
		const service = assessment.suggested_service || 'a possible approach';
		sub.messages = [{
			id: randomId(),
			userId: 'ai',
			userName: 'Materia Lab AI',
			content: `Hi ${firstName}! Your initial analysis is ready — we've suggested ${service} as a starting point. Have a read through and let me know if you have any questions. Nicole will review this ahead of your discovery call.`,
			createdAt: new Date().toISOString(),
		}];
		await kv.put(`submission:${id}`, JSON.stringify(sub), { expirationTtl: 60 * 60 * 24 * 90 });
	}
	const relayToken = platform?.env?.EMAIL_RELAY_TOKEN;
	if (relayToken && sub.title) {
		sendEmail(assessmentReadyEmail(sub.name, sub.email, id, sub.title, sub.accessKey), relayToken).catch(() => {});
	}
	return json({ ok: true });
};
