import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { clerk, requireAdmin } from '$lib/server/clerk';

// Clients are Clerk Organizations. Invitations are sent by Clerk; the invitee signs up
// through /sign-up and is added to the organization automatically.

const ROLES = ['org:member', 'org:admin'];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);
	try {
		const { data: orgs } = await clerk.organizations.getOrganizationList({
			limit: 100,
			includeMembersCount: true,
			orderBy: 'name',
		});
		const clients = await Promise.all(
			orgs.map(async (o) => {
				const [members, invites] = await Promise.all([
					clerk.organizations.getOrganizationMembershipList({ organizationId: o.id, limit: 100 }),
					clerk.organizations.getOrganizationInvitationList({ organizationId: o.id, status: ['pending'], limit: 100 }),
				]);
				return {
					id: o.id,
					name: o.name,
					members: members.data.map((m) => ({
						userId: m.publicUserData?.userId ?? '',
						email: m.publicUserData?.identifier ?? '',
						name: [m.publicUserData?.firstName, m.publicUserData?.lastName].filter(Boolean).join(' '),
						role: m.role,
					})),
					invites: invites.data.map((i) => ({ id: i.id, email: i.emailAddress, role: i.role })),
				};
			}),
		);
		return { clients, clerkError: null as string | null };
	} catch (err) {
		// Most likely: Organizations is not enabled in the Clerk dashboard yet.
		return { clients: [], clerkError: err instanceof Error ? err.message : 'Could not reach Clerk' };
	}
};

async function run(fn: () => Promise<unknown>, what: string) {
	try {
		await fn();
		return { ok: true as const };
	} catch (err: any) {
		const msg = err?.errors?.[0]?.longMessage || err?.errors?.[0]?.message || err?.message || 'unknown error';
		return fail(400, { error: `Could not ${what}: ${msg}` });
	}
}

export const actions: Actions = {
	createClient: async ({ request, locals }) => {
		const adminId = requireAdmin(locals);
		const name = String((await request.formData()).get('name') ?? '').trim();
		if (!name) return fail(400, { error: 'Enter a client name' });
		return run(() => clerk.organizations.createOrganization({ name, createdBy: adminId }), 'create the client');
	},

	invite: async ({ request, locals, url }) => {
		const adminId = requireAdmin(locals);
		const f = await request.formData();
		const organizationId = String(f.get('organizationId') ?? '');
		const emailAddress = String(f.get('email') ?? '').trim().toLowerCase();
		const role = String(f.get('role') ?? 'org:member');
		if (!organizationId) return fail(400, { error: 'Missing client' });
		if (!EMAIL.test(emailAddress)) return fail(400, { error: 'Enter a valid email address' });
		if (!ROLES.includes(role)) return fail(400, { error: 'Unknown role' });
		return run(
			() =>
				clerk.organizations.createOrganizationInvitation({
					organizationId,
					emailAddress,
					role,
					inviterUserId: adminId,
					redirectUrl: `${url.origin}/sign-up`,
				}),
			'send the invitation',
		);
	},

	revoke: async ({ request, locals }) => {
		const adminId = requireAdmin(locals);
		const f = await request.formData();
		const organizationId = String(f.get('organizationId') ?? '');
		const invitationId = String(f.get('invitationId') ?? '');
		if (!organizationId || !invitationId) return fail(400, { error: 'Missing invitation' });
		return run(
			() => clerk.organizations.revokeOrganizationInvitation({ organizationId, invitationId, requestingUserId: adminId }),
			'revoke the invitation',
		);
	},

	removeMember: async ({ request, locals }) => {
		const adminId = requireAdmin(locals);
		const f = await request.formData();
		const organizationId = String(f.get('organizationId') ?? '');
		const userId = String(f.get('userId') ?? '');
		if (!organizationId || !userId) return fail(400, { error: 'Missing member' });
		if (userId === adminId) return fail(400, { error: "You can't remove yourself here" });
		return run(() => clerk.organizations.deleteOrganizationMembership({ organizationId, userId }), 'remove the member');
	},
};
