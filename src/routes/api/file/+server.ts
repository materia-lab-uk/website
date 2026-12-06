import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { canSeeProject } from '$lib/server/auth';

export const GET: RequestHandler = async ({ url, platform, locals, cookies }) => {
	const r2 = platform?.env?.UPLOADS;
	const kv = platform?.env?.SUBMISSIONS;
	if (!r2 || !kv) {
		throw error(503, 'Service unavailable');
	}

	const key = url.searchParams.get('key');
	const projectId = url.searchParams.get('project');
	if (!key || !projectId) {
		throw error(400, 'Missing key or project');
	}

	// Verify access
	const data = await kv.get(`submission:${projectId}`);
	if (!data) {
		throw error(404, 'Project not found');
	}
	const submission = JSON.parse(data);
	if (!canSeeProject(submission, locals, cookies)) {
		throw error(404, 'Project not found');
	}
	// Only files that belong to this project.
	if (!(submission.files || []).some((f: { key: string }) => f.key === key)) {
		throw error(404, 'File not found');
	}

	const object = await r2.get(key);
	if (!object) {
		throw error(404, 'File not found');
	}

	const filename = key.split('/').pop() || 'download';

	return new Response(object.body, {
		headers: {
			'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
			'Content-Disposition': `attachment; filename="${filename}"`,
		},
	});
};
