import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';
import { canSeeProject } from '$lib/server/auth';

export const load: PageServerLoad = async ({ params, platform, locals, cookies, url }) => {
	const kv = platform?.env?.SUBMISSIONS;
	if (!kv) {
		throw error(503, 'Service unavailable');
	}

	const data = await kv.get(`submission:${params.id}`);
	if (!data) {
		throw error(404, 'Project not found');
	}

	const submission = JSON.parse(data);

	// Only the enquirer (holding the project's key) or admin can view. 404 so ids can't be probed.
	if (!canSeeProject(submission, locals, cookies, url)) {
		throw error(404, 'Project not found');
	}

	const { accessKey: _key, userId: _uid, ...safe } = submission;
	return { submission: { ...safe, githubRepo: submission.githubRepo || null }, isAdmin: locals.admin };
};
