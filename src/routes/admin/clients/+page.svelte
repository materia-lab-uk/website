<script lang="ts">
  import { enhance } from '$app/forms';

  let { data, form } = $props();
</script>

<svelte:head>
  <title>Clients — Admin — Materia Lab</title>
</svelte:head>

<section class="px-6 py-24">
  <div class="max-w-4xl mx-auto">
    <a href="/admin" class="text-sm text-text-muted hover:text-accent transition-colors">&larr; Admin</a>
    <p class="font-mono text-xs tracking-[0.3em] text-accent mt-6 mb-4 uppercase">Admin Dashboard</p>
    <h1 class="text-3xl font-light tracking-tight mb-10">Clients</h1>

    {#if form?.error}
      <div class="border border-red-500/40 text-red-400 rounded-lg p-4 mb-6 text-sm">{form.error}</div>
    {/if}

    {#if data.clerkError}
      <div class="border border-yellow-500/40 text-yellow-400 rounded-lg p-4 mb-6 text-sm">
        Clerk returned an error: {data.clerkError}<br />
        If Organizations isn't enabled yet, turn it on in the Clerk dashboard (Configure &rarr; Organizations).
      </div>
    {/if}

    <form method="POST" action="?/createClient" use:enhance class="flex gap-3 mb-12">
      <input name="name" required placeholder="New client name, e.g. Tharsus"
        class="flex-1 bg-transparent border border-surface-border rounded-lg px-4 py-2 text-sm" />
      <button class="border border-accent text-accent rounded-lg px-4 py-2 text-sm hover:bg-accent/10 transition-colors">Add client</button>
    </form>

    {#if data.clients.length === 0 && !data.clerkError}
      <div class="border border-surface-border rounded-lg p-8 text-center">
        <p class="text-text-muted">No clients yet.</p>
      </div>
    {/if}

    <div class="space-y-8">
      {#each data.clients as c (c.id)}
        <div class="border border-surface-border rounded-lg p-6">
          <h2 class="text-xl font-medium mb-4">{c.name}</h2>

          <p class="font-mono text-xs text-text-muted uppercase mb-2">Members</p>
          <ul class="mb-4 text-sm space-y-1">
            {#each c.members as m (m.userId)}
              <li class="flex justify-between items-center">
                <span>{m.name || m.email} <span class="text-text-muted">{m.name ? m.email : ''} &middot; {m.role.replace('org:', '')}</span></span>
                <form method="POST" action="?/removeMember" use:enhance
                  onsubmit={(e) => { if (!confirm(`Remove ${m.email} from ${c.name}?`)) e.preventDefault(); }}>
                  <input type="hidden" name="organizationId" value={c.id} />
                  <input type="hidden" name="userId" value={m.userId} />
                  <button class="text-xs text-text-muted hover:text-red-400 px-2 py-1 border border-surface-border rounded">Remove</button>
                </form>
              </li>
            {:else}
              <li class="text-text-muted">No members yet.</li>
            {/each}
          </ul>

          {#if c.invites.length}
            <p class="font-mono text-xs text-text-muted uppercase mb-2">Pending invitations</p>
            <ul class="mb-4 text-sm space-y-1">
              {#each c.invites as i (i.id)}
                <li class="flex justify-between items-center">
                  <span>{i.email} <span class="text-text-muted">&middot; {i.role.replace('org:', '')}</span></span>
                  <form method="POST" action="?/revoke" use:enhance>
                    <input type="hidden" name="organizationId" value={c.id} />
                    <input type="hidden" name="invitationId" value={i.id} />
                    <button class="text-xs text-text-muted hover:text-red-400 px-2 py-1 border border-surface-border rounded">Revoke</button>
                  </form>
                </li>
              {/each}
            </ul>
          {/if}

          <form method="POST" action="?/invite" use:enhance class="flex gap-3 mt-4">
            <input type="hidden" name="organizationId" value={c.id} />
            <input name="email" type="email" required placeholder="Email to invite"
              class="flex-1 bg-transparent border border-surface-border rounded-lg px-4 py-2 text-sm" />
            <select name="role" class="bg-transparent border border-surface-border rounded-lg px-3 py-2 text-sm">
              <option value="org:member">Member</option>
              <option value="org:admin">Client admin</option>
            </select>
            <button class="border border-accent text-accent rounded-lg px-4 py-2 text-sm hover:bg-accent/10 transition-colors">Send invite</button>
          </form>
        </div>
      {/each}
    </div>
  </div>
</section>
