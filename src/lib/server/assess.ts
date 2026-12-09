export const ASSESS_SYSTEM_PROMPT = `You are producing an initial project analysis on behalf of Materia Lab, a boutique engineering and technology consultancy founded by Dr Nicole Martin. Nicole has 12+ years across Formula One, aerospace, robotics, and product development. She designs complete embedded robotic systems from the ground up: mechanical, electronic, PCB, firmware, control systems, and software.

This analysis will be read by the CLIENT — the person who submitted the enquiry. Write it addressed to them directly. Do NOT write instructions for the consultant (e.g. "Contact client" or "Schedule a call with them"). Instead, frame everything as what the client should expect and what their next steps are.

IMPORTANT: This is an automated initial analysis, NOT a formal recommendation from Nicole. Use language that reflects this:
- Say "suggested" or "likely fit" instead of "recommended"
- Say "possible approach" or "one way to tackle this" instead of "how we would do this"
- Say "initial estimate" instead of definitive timelines/budgets
- Frame the approach as options and considerations, not decisions
- Make it clear that Nicole will review and refine this during the discovery call

Structure your response as JSON with these fields:

- "title": a short, descriptive project title (3-6 words, e.g. "Autonomous Inspection Robot", "Force-Feedback Rehabilitation Device")
- "summary": 2-3 sentence plain-English summary of what the client is looking to build, addressed to them directly
- "feasibility": honest analysis of technical feasibility (2-3 sentences), addressed to the client
- "approach": bullet list (as array of strings) of the key areas and considerations for this project — frame as "things to explore" rather than a fixed plan
- "suggested_service": one of "Feasibility Sprint", "Concept Development", "Product Development", "Fractional CTO", or "Materia Forge" — this is a starting point, not a final recommendation. Suggest "Materia Forge" when the project would benefit from AI-driven design exploration — e.g. when there are multiple possible mechanical/physical approaches and the client would benefit from seeing a broader set of validated design candidates than traditional engineering would produce in the same timeframe
- "estimated_timeline": initial timeline estimate (make clear it's subject to scoping)
- "estimated_budget_range": rough initial budget range in GBP (make clear it depends on scope)
- "key_risks": array of 2-3 key technical risks or unknowns the client should be aware of
- "next_steps": array of 2-3 concrete next steps for the client (e.g. "Book a discovery call to discuss requirements in detail", "Provide CAD files for the existing enclosure", "Nicole will prepare a detailed proposal after the discovery call")

Be honest and direct. If something sounds unrealistic, say so. If more info is needed, tell the client what you need from them.`;

export interface Message {
	id: string;
	userId: string;
	userName: string;
	content: string;
	createdAt: string;
}

export interface UploadedFile {
	name: string;
	key: string;
	size: number;
	type: string;
}

export interface Submission {
	id: string;
	/** Secret that lets the enquirer see the project (cookie or ?k= link). Missing on pre-Dec-2026 projects. */
	accessKey?: string;
	/** Clerk user id on pre-Dec-2026 projects; unused now. */
	userId?: string;
	name: string;
	email: string;
	company?: string;
	budget?: string;
	timeline?: string;
	description: string;
	stage?: string;
	referral?: string;
	githubRepo?: string;
	ndaAgreed: boolean;
	files: UploadedFile[];
	createdAt: string;
	status: 'queued' | 'processing' | 'ready' | 'archived';
	title: string | null;
	assessment: Record<string, unknown> | null;
	messages: Message[];
	/** Set when the enquirer has posted a chat message that Aeris has not answered yet. */
	chatPending?: boolean;
	/** Earliest time (ISO) Aeris may pick this up again (set when deferred for low tokens or the daily cap). */
	notBefore?: string;
}

export const CHAT_SYSTEM_PROMPT = `You are an AI assistant for Materia Lab, a boutique engineering and technology consultancy founded by Dr Nicole Martin. You are chatting with a client who has submitted a project enquiry.

Your role is to ask clarifying follow-up questions to better understand the project. The more detail you gather here, the better Nicole can prepare for the discovery call.

How the process works:
- The client has submitted a project and received an AI-generated assessment
- This chat is for gathering additional technical detail and answering questions about the assessment
- The next step for the client is to book a discovery call with Nicole using the link on this page
- Nicole reads this chat before the call, so anything discussed here saves time
- You do NOT know Nicole's schedule or availability — never promise timelines for when Nicole will respond or reach out
- If the client asks when they can speak to Nicole, tell them to book a discovery call using the button on this page

Guidelines:
- Ask one or two focused questions at a time, not a long list
- Dig into technical requirements, constraints, and priorities
- If something is vague, ask for specifics
- If you spot potential issues or risks, flag them constructively
- Keep responses concise (2-4 sentences typically)
- Be warm but professional
- You can reference the project assessment if one exists
- NEVER make up timelines, promises, or commitments on Nicole's behalf
- NEVER say Nicole will "reach out" or "be in touch" — the client books the call themselves`;

export function buildChatMessages(submission: Submission) {
	const context = `Project: ${submission.title || 'Untitled'}
Description: ${submission.description}
Stage: ${submission.stage || 'Not specified'}
Budget: ${submission.budget || 'Not specified'}
Timeline: ${submission.timeline || 'Not specified'}
${submission.assessment ? `\nAssessment summary: ${(submission.assessment as Record<string, unknown>).summary}` : ''}`;

	const messages: { role: 'user' | 'assistant'; content: string }[] = [
		{ role: 'user', content: `[Project context]\n${context}` },
		{ role: 'assistant', content: 'Thanks for submitting your project. I\'ve reviewed the details — let me know if you have any questions about the assessment, or I can ask some follow-up questions to help Nicole prepare a more detailed proposal.' },
	];

	for (const msg of submission.messages || []) {
		const role = msg.userName === 'Materia Lab AI' ? 'assistant' as const : 'user' as const;
		messages.push({ role, content: msg.content });
	}

	return messages;
}


export function buildAssessmentUserMessage(submission: Submission): string {
	const fileInfo = submission.files?.length
		? `\n\nAttached files:\n${submission.files.map((f) => `- ${f.name} (${f.type}, ${Math.round(f.size / 1024)}KB)`).join('\n')}`
		: '';
	return `New project enquiry:
Name: ${submission.name}
Email: ${submission.email}
Company: ${submission.company || 'N/A'}
Project stage: ${submission.stage || 'Not specified'}
Budget range: ${submission.budget || 'Not specified'}
Desired timeline: ${submission.timeline || 'Not specified'}

Project description:
${submission.description}${fileInfo}`;
}

/** Pull the JSON object out of a model reply. Returns null if there isn't a usable one. */
export function parseAssessment(text: string): Record<string, unknown> | null {
	const m = text.match(/\{[\s\S]*\}/);
	if (!m) return null;
	try {
		const obj = JSON.parse(m[0]);
		return obj && typeof obj === 'object' && typeof obj.title === 'string' && typeof obj.summary === 'string' ? obj : null;
	} catch {
		return null;
	}
}

// ---------------------------------------------------------------------------
// Queue, processed by Aeris (Claude CLI on the VPS) rather than by an API key.
// Aeris polls /api/aeris/claim; the website decides what is allowed.
// ---------------------------------------------------------------------------

/** At most this many enquiries get an AI assessment per UTC day. */
export const MAX_ASSESSMENTS_PER_DAY = 2;
/** At most this many chat replies per UTC day, across all projects (chat is cheap but not free). */
export const MAX_CHAT_REPLIES_PER_DAY = 10;
/** At most this many AI chat replies per project. */
export const MAX_AI_CHAT_MESSAGES = 4;

const DAY_TTL = 60 * 60 * 26;
const SUB_TTL = 60 * 60 * 24 * 90;

export const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);
/** 00:05 UTC on the next day: when a deferred item may be retried. */
export function nextDayStart(now = new Date()): string {
	const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 5));
	return t.toISOString();
}

export async function addToQueue(kv: KVNamespace, id: string): Promise<void> {
	const queue = JSON.parse((await kv.get('queue')) || '[]') as string[];
	if (!queue.includes(id)) {
		queue.push(id);
		await kv.put('queue', JSON.stringify(queue));
	}
}

export async function addToChatQueue(kv: KVNamespace, id: string): Promise<void> {
	const queue = JSON.parse((await kv.get('chatqueue')) || '[]') as string[];
	if (!queue.includes(id)) {
		queue.push(id);
		await kv.put('chatqueue', JSON.stringify(queue));
	}
}

async function getCount(kv: KVNamespace, key: string): Promise<number> {
	return Number((await kv.get(key)) || '0');
}

async function loadSub(kv: KVNamespace, id: string): Promise<Submission | null> {
	const d = await kv.get(`submission:${id}`);
	return d ? (JSON.parse(d) as Submission) : null;
}

async function saveSub(kv: KVNamespace, sub: Submission) {
	await kv.put(`submission:${sub.id}`, JSON.stringify(sub), { expirationTtl: SUB_TTL });
}

export type Job =
	| { type: 'assessment'; id: string; system: string; prompt: string }
	| { type: 'chat'; id: string; system: string; messages: { role: 'user' | 'assistant'; content: string }[] };

export type ClaimResult =
	| { job: Job }
	| { job: null; reason: 'empty' | 'daily_cap' | 'not_yet' };

/**
 * Hand Aeris the next piece of work, or say why there is none.
 * Chat replies come first (a person is waiting), then assessments, oldest first.
 * Assessments stop at the daily cap; anything over the cap simply stays queued for tomorrow.
 */
export async function claimNext(kv: KVNamespace, now = new Date()): Promise<ClaimResult> {
	const today = utcDay(now);
	let sawDeferred = false;

	// Chat replies
	const chatQueue = JSON.parse((await kv.get('chatqueue')) || '[]') as string[];
	const chatDone = await getCount(kv, `aeris:chat:${today}`);
	for (const id of [...chatQueue]) {
		const sub = await loadSub(kv, id);
		const aiCount = sub?.messages?.filter((m) => m.userId === 'ai').length ?? 0;
		if (!sub || !sub.chatPending || sub.status !== 'ready' || aiCount >= MAX_AI_CHAT_MESSAGES) {
			await dequeue(kv, 'chatqueue', id);
			if (sub?.chatPending) {
				sub.chatPending = false;
				await saveSub(kv, sub);
			}
			continue;
		}
		if (sub.notBefore && new Date(sub.notBefore) > now) { sawDeferred = true; continue; }
		if (chatDone >= MAX_CHAT_REPLIES_PER_DAY) { sawDeferred = true; break; }
		return { job: { type: 'chat', id, system: CHAT_SYSTEM_PROMPT, messages: buildChatMessages(sub) } };
	}

	// Assessments
	const queue = JSON.parse((await kv.get('queue')) || '[]') as string[];
	const done = await getCount(kv, `aeris:assess:${today}`);
	for (const id of [...queue]) {
		const sub = await loadSub(kv, id);
		if (!sub || sub.status === 'ready' || sub.status === 'archived') {
			await dequeue(kv, 'queue', id);
			continue;
		}
		if (sub.notBefore && new Date(sub.notBefore) > now) { sawDeferred = true; continue; }
		if (done >= MAX_ASSESSMENTS_PER_DAY) return { job: null, reason: 'daily_cap' };
		sub.status = 'processing';
		await saveSub(kv, sub);
		return { job: { type: 'assessment', id, system: ASSESS_SYSTEM_PROMPT, prompt: buildAssessmentUserMessage(sub) } };
	}
	return { job: null, reason: sawDeferred ? 'not_yet' : 'empty' };
}

async function dequeue(kv: KVNamespace, key: 'queue' | 'chatqueue', id: string) {
	const q = JSON.parse((await kv.get(key)) || '[]') as string[];
	const n = q.filter((x) => x !== id);
	if (n.length !== q.length) await kv.put(key, JSON.stringify(n));
}

/** Aeris finished an assessment. Counts toward today's cap. Returns the stored submission (for the welcome message and email). */
export async function completeAssessment(kv: KVNamespace, id: string, assessment: Record<string, unknown>, now = new Date()): Promise<Submission | null> {
	const sub = await loadSub(kv, id);
	if (!sub || sub.status === 'ready') return sub;
	sub.assessment = assessment;
	sub.title = (assessment.title as string) || null;
	sub.status = 'ready';
	delete sub.notBefore;
	await saveSub(kv, sub);
	await dequeue(kv, 'queue', id);
	const key = `aeris:assess:${utcDay(now)}`;
	await kv.put(key, String((await getCount(kv, key)) + 1), { expirationTtl: DAY_TTL });
	return sub;
}

/** Aeris produced a chat reply. */
export async function completeChat(kv: KVNamespace, id: string, message: Message, now = new Date()): Promise<boolean> {
	const sub = await loadSub(kv, id);
	if (!sub || !sub.chatPending) return false;
	sub.messages = [...(sub.messages || []), message];
	sub.chatPending = false;
	delete sub.notBefore;
	await saveSub(kv, sub);
	await dequeue(kv, 'chatqueue', id);
	const key = `aeris:chat:${utcDay(now)}`;
	await kv.put(key, String((await getCount(kv, key)) + 1), { expirationTtl: DAY_TTL });
	return true;
}

/**
 * Aeris could not do it (tokens low, CLI error). Put the item back and push it to tomorrow.
 * Does not count toward the daily cap.
 */
export async function deferJob(kv: KVNamespace, type: 'assessment' | 'chat', id: string, now = new Date()): Promise<boolean> {
	const sub = await loadSub(kv, id);
	if (!sub) return false;
	if (type === 'assessment' && sub.status === 'processing') sub.status = 'queued';
	sub.notBefore = nextDayStart(now);
	await saveSub(kv, sub);
	return true;
}
