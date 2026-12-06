import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { canSeeProject } from '$lib/server/auth';

export const GET: RequestHandler = async ({ params, platform, locals, cookies }) => {
	const kv = platform?.env?.SUBMISSIONS;
	if (!kv) {
		throw error(503, 'Service unavailable');
	}

	const data = await kv.get(`submission:${params.id}`);
	if (!data) {
		throw error(404, 'Project not found');
	}

	const submission = JSON.parse(data);

	if (!canSeeProject(submission, locals, cookies)) {
		throw error(404, 'Project not found');
	}

	return json({
		status: submission.status,
		messages: submission.messages || [],
		assessment: submission.assessment,
		githubRepo: submission.githubRepo || null,
	});
};

export const PATCH: RequestHandler = async ({ params, request, platform, locals }) => {
	if (!locals.admin) {
		throw error(403, 'Admin access required');
	}

	const kv = platform?.env?.SUBMISSIONS;
	if (!kv) {
		throw error(503, 'Service unavailable');
	}

	const data = await kv.get(`submission:${params.id}`);
	if (!data) {
		throw error(404, 'Project not found');
	}

	const submission = JSON.parse(data);
	const updates = await request.json();

	if (updates.githubRepo !== undefined) {
		submission.githubRepo = updates.githubRepo;
	}
	if (updates.messages !== undefined) {
		submission.messages = updates.messages;
	}
	if (updates.status !== undefined) {
		submission.status = updates.status;
	}

	await kv.put(`submission:${params.id}`, JSON.stringify(submission), { expirationTtl: 60 * 60 * 24 * 90 });
	return json({ success: true });
};
