import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import type { Submission, Message } from '$lib/server/assess';
import { MAX_AI_CHAT_MESSAGES, addToChatQueue } from '$lib/server/assess';
import { canSeeProject, randomId } from '$lib/server/auth';

export const POST: RequestHandler = async ({ request, platform, cookies }) => {
	const kv = platform?.env?.SUBMISSIONS;
	if (!kv) {
		throw error(503, 'Service unavailable');
	}

	const { projectId, content } = await request.json();

	if (!projectId || !content) {
		return json({ error: 'Missing required fields' }, { status: 400 });
	}
	if (String(content).length > 10000) {
		return json({ error: 'Message is too long' }, { status: 400 });
	}

	const data = await kv.get(`submission:${projectId}`);
	if (!data) {
		throw error(404, 'Project not found');
	}

	const submission: Submission = JSON.parse(data);

	// Only the enquirer (holding the project's key); staff reply from app.materia-lab.uk
	if (!canSeeProject(submission, cookies)) {
		throw error(404, 'Project not found');
	}

	// Save user message
	const message: Message = {
		id: randomId(),
		userId: 'client',
		userName: submission.name || 'Client',
		content: String(content),
		createdAt: new Date().toISOString(),
	};

	if (!submission.messages) submission.messages = [];
	submission.messages.push(message);

	// The reply is written by Aeris (Claude CLI), not here. Flag it and queue it; the client
	// page polls for it. Skipped once the project has had its quota of AI replies.
	const aiMessageCount = submission.messages.filter((m: Message) => m.userId === 'ai').length;
	const awaitingReply = submission.status === 'ready' && aiMessageCount < MAX_AI_CHAT_MESSAGES;
	if (awaitingReply) {
		submission.chatPending = true;
		delete submission.notBefore;
	}
	await kv.put(`submission:${projectId}`, JSON.stringify(submission), { expirationTtl: 60 * 60 * 24 * 90 });
	if (awaitingReply) await addToChatQueue(kv, projectId);

	return json({ success: true, message, aiMessage: null, awaitingReply });
};
