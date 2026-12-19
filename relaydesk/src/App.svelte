<script lang="ts">
  import { onMount } from 'svelte';
  import { session, bootstrap, signOut } from './lib/session.svelte';
  import { router, initRouter, go } from './lib/router.svelte';
  import { displayNameFor, initials } from './lib/domain';
  import Icon from './components/Icon.svelte';
  import ToastHost from './components/ToastHost.svelte';
  import FeedbackFormModal from './components/FeedbackFormModal.svelte';
  import Login from './routes/Login.svelte';
  import Overview from './routes/Overview.svelte';
  import Roadmap from './routes/Roadmap.svelte';
  import FeedbackList from './routes/FeedbackList.svelte';
  import FeedbackDetail from './routes/FeedbackDetail.svelte';
  import Clients from './routes/Clients.svelte';
  import Projects from './routes/Projects.svelte';
  import type { Feedback } from './flxbl/_generated';

  let newFeedbackOpen = $state(false);

  const nav = [
    { key: 'overview', label: 'Overview', icon: 'overview', path: '/overview' },
    { key: 'roadmap', label: 'Roadmap', icon: 'roadmap', path: '/roadmap' },
    { key: 'feedback', label: 'Feedback', icon: 'feedback', path: '/feedback' },
    { key: 'clients', label: 'Clients', icon: 'clients', path: '/clients' },
    { key: 'projects', label: 'Projects', icon: 'projects', path: '/projects' },
  ];

  const me = $derived(session.me);
  const userName = $derived(displayNameFor(me?.email));
  const tenantLabel = $derived(me?.tenant?.name ?? 'Workspace');
  const tenantInitials = $derived(initials(tenantLabel));

  const pageTitles: Record<string, string> = {
    overview: 'Overview',
    roadmap: 'Roadmap',
    feedback: 'Feedback',
    'feedback-detail': 'Feedback detail',
    clients: 'Clients',
    projects: 'Projects',
  };

  onMount(() => {
    initRouter();
    void bootstrap();
  });

  $effect(() => {
    const name = router.current.name;
    const ws = session.me?.tenant?.name;
    document.title = ws ? `${pageTitles[name] ?? 'RelayDesk'} · ${ws} · RelayDesk` : 'RelayDesk — client feedback & roadmap';
  });

  function isActive(key: string): boolean {
    if (key === 'feedback') return router.current.name === 'feedback' || router.current.name === 'feedback-detail';
    return router.current.name === key;
  }

  function switchWorkspace() {
    newFeedbackOpen = false;
    signOut('Workspace switched. Choose a workspace below to sign in.');
    go('/overview');
  }

  function handleCreated(fb: Feedback) {
    newFeedbackOpen = false;
    go(`/feedback/${fb.id}`);
  }
</script>

{#if session.status === 'loading'}
  <div class="boot-screen">
    <span class="boot-mark" aria-hidden="true">R<span class="brand-dot"></span></span>
    <div>
      <p class="boot-title">RelayDesk</p>
      <p class="boot-sub">Opening your workspace…</p>
    </div>
  </div>
{:else if session.status === 'anonymous'}
  <Login />
{:else}
  <div class="shell">
    <aside class="sidebar">
      <a class="brand" href="#/overview" aria-label="RelayDesk — overview">
        <span class="brand-mark" aria-hidden="true">R<span class="brand-dot"></span></span>
        <span class="brand-word">Relay<span>Desk</span></span>
      </a>

      <div class="ws-block" data-testid="workspace-name">
        <span class="ws-eyebrow">Workspace</span>
        <span class="ws-name">{tenantLabel}</span>
        <span class="ws-plan">{tenantInitials} · FLXBL tenant · v2 schema</span>
      </div>

      <button class="sidebar-new" type="button" data-testid="new-feedback" onclick={() => (newFeedbackOpen = true)}>
        <Icon name="plus" size={16} /> New feedback
      </button>

      <nav class="nav" aria-label="Primary navigation">
        {#each nav as item (item.key)}
          <a
            class="nav-item"
            class:active={isActive(item.key)}
            href={'#' + item.path}
            aria-current={isActive(item.key) ? 'page' : undefined}
            data-testid={'nav-' + item.key}
          >
            <Icon name={item.icon} size={17} />
            <span>{item.label}</span>
          </a>
        {/each}
        <div class="nav-spacer"></div>
        <p class="nav-quote">“A vote is a signal, not a verdict. Read the comments.”</p>
      </nav>

      <div class="sidebar-foot">
        <div class="user-chip">
          <span class="avatar" aria-hidden="true">{initials(userName)}</span>
          <span class="user-chip-text">
            <strong>{userName}</strong>
            <span class="user-email" title={me?.email ?? ''}>{me?.email}</span>
          </span>
        </div>
        <button class="btn-side" type="button" data-testid="switch-workspace" onclick={switchWorkspace}>
          <Icon name="switch" size={15} /> Switch workspace
        </button>
      </div>
    </aside>

    <main class="main" id="main">
      {#if router.current.name === 'overview'}
        <Overview onnew={() => (newFeedbackOpen = true)} />
      {:else if router.current.name === 'roadmap'}
        <Roadmap onnew={() => (newFeedbackOpen = true)} />
      {:else if router.current.name === 'feedback'}
        {#key router.current.raw}
          <FeedbackList
            initialProject={router.current.query.project ?? ''}
            initialStatus={router.current.query.status ?? ''}
            initialPriority={router.current.query.priority ?? ''}
            initialSearch={router.current.query.search ?? ''}
            onnew={() => (newFeedbackOpen = true)}
          />
        {/key}
      {:else if router.current.name === 'feedback-detail'}
        {#key router.current.id}
          <FeedbackDetail id={router.current.id ?? ''} />
        {/key}
      {:else if router.current.name === 'clients'}
        <Clients />
      {:else if router.current.name === 'projects'}
        <Projects />
      {/if}
    </main>

    <ToastHost />
  </div>

  <FeedbackFormModal
    open={newFeedbackOpen}
    mode="create"
    onclose={() => (newFeedbackOpen = false)}
    oncreated={handleCreated}
  />
{/if}

<style>
  .boot-screen {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 14px;
  }
  .boot-mark {
    position: relative;
    width: 46px;
    height: 46px;
    border-radius: 13px;
    background: var(--forest);
    color: #f4efe4;
    font-family: var(--font-display);
    font-weight: 700;
    font-size: 28px;
    display: grid;
    place-items: center;
    padding-bottom: 2px;
  }
  .boot-title {
    font-family: var(--font-display);
    font-size: 21px;
    font-weight: 600;
  }
  .boot-sub {
    font-size: 12px;
    color: var(--muted);
  }
</style>
