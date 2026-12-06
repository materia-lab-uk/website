import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { canSeeProject } from '$lib/server/auth';

export const GET: RequestHandler = async ({ params, platform, cookies }) => {
	const kv = platform?.env?.SUBMISSIONS;
	if (!kv) {
		throw error(503, 'Service unavailable');
	}

	const data = await kv.get(`submission:${params.id}`);
	if (!data) {
		throw error(404, 'Project not found');
	}

	const submission = JSON.parse(data);

	if (!canSeeProject(submission, cookies)) {
		throw error(404, 'Project not found');
	}

	return json({
		status: submission.status,
		messages: submission.messages || [],
		assessment: submission.assessment,
		githubRepo: submission.githubRepo || null,
	});
};

// Changes (status, repo, clearing chat) are made by staff in app.materia-lab.uk.
