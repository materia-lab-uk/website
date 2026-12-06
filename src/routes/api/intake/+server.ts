import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { addToQueue } from '$lib/server/assess';
import type { Submission } from '$lib/server/assess';
import { sendEmail, newSubmissionEmail, projectLinkEmail } from '$lib/server/email';
import { randomId, newAccessKey, rememberProject } from '$lib/server/auth';

// Public endpoint (no accounts). Each enquiry starts a paid AI assessment, so limit
// submissions per IP and drop anything that fills the hidden honeypot field.
const MAX_PER_IP_PER_DAY = 3;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const POST: RequestHandler = async ({ request, platform, cookies, getClientAddress }) => {
	const kv = platform?.env?.SUBMISSIONS;
	const r2 = platform?.env?.UPLOADS;
	const relayToken = platform?.env?.EMAIL_RELAY_TOKEN;

	const formData = await request.formData();
	const name = formData.get('name') as string;
	const email = formData.get('email') as string;
	const company = formData.get('company') as string;
	const budget = formData.get('budget') as string;
	const timeline = formData.get('timeline') as string;
	const description = formData.get('description') as string;
	const stage = formData.get('stage') as string;
	const referral = formData.get('referral') as string;
	const githubRepo = formData.get('githubRepo') as string;
	const ndaAgreed = formData.get('ndaAgreed') === 'true';

	if (formData.get('website')) {
		// Honeypot: humans never see this field. Pretend success, store nothing.
		return json({ success: true, id: randomId(), status: 'queued' });
	}

	if (!name || !email || !description) {
		return json({ error: 'Missing required fields' }, { status: 400 });
	}
	if (!EMAIL.test(email.trim())) {
		return json({ error: 'Enter a valid email address' }, { status: 400 });
	}
	if (description.length > 20000 || name.length > 200) {
		return json({ error: 'That is too long' }, { status: 400 });
	}

	if (kv) {
		const ip = request.headers.get('cf-connecting-ip') || getClientAddress();
		const day = new Date().toISOString().slice(0, 10);
		const rateKey = `ratelimit:intake:${day}:${ip}`;
		const count = Number((await kv.get(rateKey)) || '0');
		if (count >= MAX_PER_IP_PER_DAY) {
			return json({ error: 'Too many enquiries today. Please email nic@materia-lab.uk instead.' }, { status: 429 });
		}
		await kv.put(rateKey, String(count + 1), { expirationTtl: 60 * 60 * 26 });
	}

	if (!ndaAgreed) {
		return json({ error: 'You must agree to the mutual NDA' }, { status: 400 });
	}

	// Handle file uploads
	const uploadedFiles: { name: string; key: string; size: number; type: string }[] = [];
	const files = formData.getAll('files') as File[];

	if (r2 && files.length > 0) {
		for (const file of files) {
			if (file.size === 0) continue;
			if (file.size > 10 * 1024 * 1024) continue; // 10MB limit per file

			const key = `projects/${randomId()}/${file.name}`;
			const buffer = await file.arrayBuffer();
			await r2.put(key, buffer, {
				httpMetadata: { contentType: file.type },
				customMetadata: { originalName: file.name },
			});
			uploadedFiles.push({ name: file.name, key, size: file.size, type: file.type });
		}
	}

	const id = randomId();
	const accessKey = newAccessKey();
	const submission: Submission = {
		id,
		accessKey,
		name,
		email,
		company,
		budget,
		timeline,
		description,
		stage,
		referral,
		githubRepo: githubRepo?.trim() || undefined,
		ndaAgreed,
		files: uploadedFiles,
		createdAt: new Date().toISOString(),
		status: 'queued',
		title: null,
		assessment: null,
		messages: [],
	};

	// Save immediately and queue for async assessment generation
	if (kv) {
		await kv.put(`submission:${id}`, JSON.stringify(submission), { expirationTtl: 60 * 60 * 24 * 90 });
		await addToQueue(kv, id);
	}

	// The submitter's browser keeps the key; the emailed link lets them come back from elsewhere.
	rememberProject(cookies, id, accessKey);

	// Send email notification (fire-and-forget)
	if (relayToken) {
		sendEmail(newSubmissionEmail(name, id, description), relayToken).catch(() => {});
		sendEmail(projectLinkEmail(name, email.trim(), id, accessKey), relayToken).catch(() => {});
	}

	return json({ success: true, id, status: 'queued' });
};
