import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import Mi from '../Mi.jsx';
import ChatList from '../chat/ChatList.jsx';
import ChatThread from '../chat/ChatThread.jsx';
import ChatComposer from '../chat/ChatComposer.jsx';
import ChatLeadPane from '../chat/ChatLeadPane.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { senderDisplayTag } from '../../lib/senderTag.js';
import { getDB, getLead } from '../../lib/db.js';
import { pushNotify } from '../../lib/pushNotify.js';
import useChanged from '../../hooks/useChanged.js';
import useLeadBook from '../../hooks/useLeadBook.js';
import { avc, ini } from '../../lib/helpers.js';
import {
  waLoadConversations, waLoadMessages, waMarkRead, waSendMessage, waRetry, waFetchAvatar,
  waSubscribe, matchLead, mergeStatus, isChatAdmin, waSeesAllChats, waSeesMetaChats, isLeadAssignedOrForwardedTo, waAiState,
} from '../../lib/wa.js';
import { groupByNumber, mergeThreads } from '../../lib/waGroup.js';
import '../booking/ShopBooking.css';
import './Conversations.css';

// How many missing avatars to backfill right after the list loads, enough to
// cover what's on screen without hammering the relay (Wasender is rate-limited).
const AVATAR_PREFETCH = 8;
// A thread needs a (new) photo when it has none, or still holds a WhatsApp link,
// which expires within days; the relay now saves a stable copy instead.
const needsAvatar = (c) => !!c.phone && (!c.avatarUrl || /whatsapp.net/.test(c.avatarUrl));

export default function ConversationsView() {
  const { user, waSettings, chatOk, setWaUnread, openModal, dbVersion, showToast } = useApp();

  const [convs, setConvs] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [connState, setConnState] = useState('connecting');
  const [loadErr, setLoadErr] = useState('');
  // The right rail sits beside the chat on wide screens; below 1320px it is a drawer over the
  // chat (Conversations.css), so it starts closed there and opens from the info button.
  const [showPane, setShowPane] = useState(() => typeof window === 'undefined' || window.innerWidth > 1320);
  const [aiState, setAiState] = useState(null);
  // Where the rail is a drawer (<= 1320px), a tap outside it closes it.
  useEffect(() => {
    if (!showPane) return undefined;
    const onDown = (e) => {
      if (window.innerWidth > 1320) return;
      const t = e.target;
      if (!(t instanceof Element)) return;
      if (t.closest('.wa-pane') || t.closest('.wa-info-btn') || t.closest('.modal, [role="dialog"]')) return;
      setShowPane(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [showPane]);
  // Message-history pagination (older batches) and conversation-rail pagination.
  const [olderCursor, setOlderCursor] = useState(null);
  const [olderId, setOlderId] = useState(null);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [canLoadMore, setCanLoadMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // Realtime callbacks are registered once, so they read live values via refs
  // rather than closing over stale state.
  const activeIdRef = useRef(null);
  const visibleRef = useRef(true);
  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);

  // Someone who sees only their own leads' chats needs those leads on hand to match threads
  // to them (db.leads is only a cache of what has been looked at).
  const seesAll = waSeesAllChats(user);
  const metaAll = waSeesMetaChats(user); // 'Meta chats' grant: every Meta thread, not the other numbers
  useLeadBook(!seesAll);
  const leads = useMemo(() => {
    void dbVersion; // recompute when a mutation bumps the DB version
    return getDB().leads || [];
  }, [dbVersion]);
  // The CRM lead behind a thread: its linked lead, else the one with the same number.
  const leadFor = (c) => (c.leadId ? getLead(c.leadId) || matchLead(c, leads) : matchLead(c, leads));
  // For non-admin agents: only show conversations for leads forwarded or assigned to this agent
  // One row per customer: the phone thread and the LID thread of the same number are
  // folded together (lib/waGroup.js). The stored threads stay separate.
  const visibleConvs = useMemo(() => {
    const allowed = seesAll ? convs : convs.filter(c => (metaAll && c.account === 'meta') || isLeadAssignedOrForwardedTo(leadFor(c), user));
    return groupByNumber(allowed);
  }, [convs, user, leads, seesAll, metaAll]); // eslint-disable-line react-hooks/exhaustive-deps -- leadFor reads `leads`

  // The open customer, whichever of their threads the id names.
  const active = useMemo(() => visibleConvs.find(c => c.id === activeId || c.memberIds.includes(activeId)) || null, [visibleConvs, activeId]);
  // Every thread id of the open customer, for realtime and read marks.
  const activeMembersRef = useRef(new Set());
  useEffect(() => { activeMembersRef.current = new Set(active?.memberIds || (activeId ? [activeId] : [])); }, [active, activeId]);

  // AI reply / takeover state for the open thread (switch + ai_handoffs).
  // Nothing is set synchronously here; the result is tagged with the thread id
  // and only rendered while it matches the open conversation.
  useEffect(() => {
    if (!active) return;
    let live = true;
    waAiState(active.id)
      .then(s => { if (live) setAiState({ convId: active.id, ...s }); })
      .catch(() => {});
    return () => { live = false; };
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // dbVersion is a dependency so a lead created elsewhere re-resolves the link.
  const lead = useMemo(
    () => (active ? (active.leadId ? getLead(active.leadId) || matchLead(active, leads) : matchLead(active, leads)) : null),
    [active, leads, dbVersion] // eslint-disable-line react-hooks/exhaustive-deps -- db mutates in place; dbVersion is the change signal
  );

  // ── initial load ──────────────────────────────────────────────────────────
  // The fetch alone; reload() and the chatOk switch below put up the spinner.
  // Fill in missing profile photos, one request at a time with a short gap. Each
  // thread is tried once per visit; most keep the fetched URL on the thread.
  const triedAvatars = useRef(new Set());
  const backfillAvatars = useCallback(async (list) => {
    const targets = list.filter(c => needsAvatar(c) && !triedAvatars.current.has(c.id)).slice(0, AVATAR_PREFETCH);
    for (const c of targets) {
      triedAvatars.current.add(c.id);
      const res = await waFetchAvatar(c);
      if (res.ok) setConvs(prev => prev.map(x => (x.id === c.id ? { ...x, avatarUrl: res.avatarUrl } : x)));
      await new Promise(r => setTimeout(r, 1200));
    }
  }, []);
  const fetchConvs = useCallback(() => waLoadConversations()
    .then(list => { setConvs(list); setCanLoadMore(list.length >= 200); backfillAvatars(list); }, e => setLoadErr(e.message || 'Could not load conversations.'))
    .finally(() => setLoadingConvs(false)), [backfillAvatars]);
  const reload = useCallback(() => {
    setLoadingConvs(true);
    setLoadErr('');
    return fetchConvs();
  }, [fetchConvs]);

  if (useChanged(chatOk) && chatOk) { setLoadingConvs(true); setLoadErr(''); }
  useEffect(() => { if (chatOk) fetchConvs(); }, [chatOk, fetchConvs]);

  // Publish the unread total so the sidebar badge stays in step.
  useEffect(() => {
    setWaUnread(visibleConvs.reduce((s, c) => s + (c.unreadCount || 0), 0));
  }, [visibleConvs, setWaUnread]);

  useEffect(() => {
    const h = () => { visibleRef.current = document.visibilityState === 'visible'; };
    document.addEventListener('visibilitychange', h);
    return () => document.removeEventListener('visibilitychange', h);
  }, []);

  // ── realtime ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!chatOk) return;

    const unsub = waSubscribe({
      onState: setConnState,

      onMessage: (m) => {
        // Thread currently open → merge into the visible transcript.
        if (activeMembersRef.current.has(m.conversationId)) {
          setMsgs(prev => {
            const i = prev.findIndex(x => x.id === m.id);
            if (i === -1) return [...prev, m].sort((a, b) => new Date(a.waTimestamp) - new Date(b.waTimestamp));
            const next = prev.slice();
            next[i] = { ...m, status: mergeStatus(prev[i].status, m.status) };
            return next;
          });
          if (m.direction === 'IN') waMarkRead(m.conversationId);
        }

        // Keep the rail's preview/order correct even for threads that aren't open.
        setConvs(prev => {
          const i = prev.findIndex(c => c.id === m.conversationId);
          if (i === -1) { reload(); return prev; }   // first message of a brand-new thread
          const c = prev[i];
          const isNewInbound = m.direction === 'IN';
          const bumped = {
            ...c,
            lastMessageAt: m.waTimestamp,
            lastMessagePreview: m.type === 'text' ? m.body : (m.mediaName || m.type),
            lastMessageDir: m.direction,
            unreadCount: isNewInbound && !activeMembersRef.current.has(m.conversationId)
              ? (c.unreadCount || 0) + 1
              : (activeMembersRef.current.has(m.conversationId) ? 0 : c.unreadCount),
          };
          const next = prev.slice();
          next[i] = bumped;
          return next;
        });

        // Instant notification for inbound messages the agent isn't looking at.
        if (m.direction === 'IN') {
          const suppress = visibleRef.current && activeMembersRef.current.has(m.conversationId);
          pushNotify(
            { id: 'wa-' + m.id, message: `${senderDisplayTag(m.senderName) || m.phone}: ${m.type === 'text' ? (m.body || '') : m.type}`.slice(0, 140) },
            { suppress, onClick: () => { setActiveId(m.conversationId); window.focus(); } }
          );
        }
      },

      onConversation: (c) => {
        setConvs(prev => {
          const i = prev.findIndex(x => x.id === c.id);
          if (i === -1) return [c, ...prev];
          const next = prev.slice();
          // Don't let a stale broadcast resurrect a badge on the open thread.
          next[i] = { ...c, unreadCount: activeMembersRef.current.has(c.id) ? 0 : c.unreadCount };
          return next;
        });
      },
    });

    return unsub;
  }, [chatOk, reload]);

  // ── open a thread ─────────────────────────────────────────────────────────
  const openConv = useCallback(async (c) => {
    setActiveId(c.id);
    // The thread being read gets its photo even if it was past the first batch.
    if (needsAvatar(c) && !triedAvatars.current.has(c.id)) {
      triedAvatars.current.add(c.id);
      waFetchAvatar(c).then(res => { if (res.ok) setConvs(prev => prev.map(x => (x.id === c.id ? { ...x, avatarUrl: res.avatarUrl } : x))); });
    }
    setLoadingMsgs(true);
    setMsgs([]);
    try {
      // A customer who reached us on two threads reads as one conversation.
      const ids = c.memberIds?.length ? c.memberIds : [c.id];
      const lists = await Promise.all(ids.map(id => waLoadMessages(id)));
      const list = mergeThreads(lists);
      setMsgs(list);
      const oldest = list[0] || null;
      setOlderCursor(oldest?.waTimestamp || null);
      setOlderId(oldest?.id || null);
      setHasOlder(lists.some(l => l.length >= 300));
      if (c.unreadCount > 0) {
        await Promise.all(ids.map(id => waMarkRead(id)));
        setConvs(prev => prev.map(x => (ids.includes(x.id) ? { ...x, unreadCount: 0 } : x)));
      }
    } catch {
      showToast('Could not load that conversation.', 'err');
    } finally {
      setLoadingMsgs(false);
    }
  }, [showToast]);

  // ── send / retry ──────────────────────────────────────────────────────────
  const handleSend = async (payload) => {
    if (!active) return;
    const res = await waSendMessage(waSettings, { conversation: active, user, ...payload });
    if (res.optimistic) {
      setMsgs(prev => (prev.some(m => m.id === res.optimistic.id) ? prev : [...prev, res.optimistic]));
      setConvs(prev => prev.map(c => (c.id === active.id
        ? { ...c, lastMessageAt: res.optimistic.waTimestamp, lastMessageDir: 'OUT', lastMessagePreview: payload.type === 'text' ? payload.body : (payload.mediaName || payload.type) }
        : c)));
    }
    if (!res.ok) {
      setMsgs(prev => prev.map(m => (m.id === res.optimistic?.id ? { ...m, status: 'FAILED', error: res.error } : m)));
      showToast(res.error || 'Message failed to send.', 'err');
    }
  };

  const loadOlder = useCallback(async () => {
    if (!active || !olderCursor || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const ids = active.memberIds?.length ? active.memberIds : [active.id];
      const pages = await Promise.all(ids.map(id => waLoadMessages(id, { before: olderCursor, beforeId: olderId })));
      const older = mergeThreads(pages);
      setMsgs(prev => mergeThreads([older, prev]));
      const prevOldest = older[0] || null;
      if (prevOldest) { setOlderCursor(prevOldest.waTimestamp); setOlderId(prevOldest.id); }
      if (!prevOldest || !pages.some(p => p.length >= 300)) setHasOlder(false);
    } finally { setLoadingOlder(false); }
  }, [active, olderCursor, olderId, loadingOlder]);

  const loadMoreConvs = useCallback(async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const more = await waLoadConversations({ offset: convs.length });
      setConvs(prev => [...prev, ...more]);
      if (more.length < 200) setCanLoadMore(false);
    } catch (e) { showToast(e.message || 'Could not load more conversations.', 'err'); }
    finally { setLoadingMore(false); }
  }, [convs.length, loadingMore, showToast]);

  const handleRetry = async (msg) => {
    if (!active) return;
    setMsgs(prev => prev.filter(m => m.id !== msg.id));
    const res = await waRetry(waSettings, msg, active, user);
    if (res.optimistic) setMsgs(prev => [...prev, res.optimistic]);
    if (!res.ok) showToast(res.error || 'Retry failed.', 'err');
  };

  // ── gates ─────────────────────────────────────────────────────────────────
  if (!chatOk) {
    return (
      <div className="wa-gate">
        <Mi>lock</Mi>
        <h3>Chats are not enabled for your account</h3>
        <p>Ask an administrator to grant chat access from Chat Settings.</p>
      </div>
    );
  }

  // The send endpoint is fixed at build time (WA_RELAY_URL), so it is never missing.
  const disabledReason = !waSettings?.enabled
    ? 'Chat is switched off in Chat Settings.'
    : !active
      ? 'Select a conversation to reply.'
      : '';

  return (
    <div className="wa-wrap bk cvx">
      <div className="wa-bar">
        <div className="wa-bar-l">
          <h2 className="wa-bar-t">Chats</h2>
          <span className="wa-bar-sub">WhatsApp · {visibleConvs.length} thread{visibleConvs.length === 1 ? '' : 's'}</span>
        </div>
        <div className="wa-bar-r">
          {connState !== 'online' && (
            <span className="wa-offline">
              <Mi>cloud_off</Mi>
              {connState === 'connecting' ? 'Connecting…'
                : connState === 'error' ? 'Realtime rejected. Check the console'
                : 'Reconnecting…'}
            </span>
          )}
          <button className="btn btn-g" onClick={reload} title="Reload" aria-label="Reload"><Mi>refresh</Mi></button>
          {isChatAdmin(user) && (
            <button className="btn btn-g" onClick={() => openModal('chat-settings')} title="Chat Settings"><Mi>settings</Mi>Chat Settings</button>
          )}
        </div>
      </div>

      {loadErr && (
        <div className="wa-err">
          <Mi>error_outline</Mi>
          <span>{loadErr}</span>
          <button className="btn btn-g" onClick={reload}>Retry</button>
        </div>
      )}

      {/* wa-grid-list keeps the rail (not the transcript) on screen on phones
          while no thread is open. */}
      <div className={`wa-grid${showPane && active ? '' : ' wa-grid-2'}${active ? '' : ' wa-grid-list'}`}>
        <ChatList
          conversations={visibleConvs}
          activeId={activeId}
          onSelect={openConv}
          connState={connState}
          loading={loadingConvs}
          canLoadMore={canLoadMore}
          loadingMore={loadingMore}
          onLoadMore={loadMoreConvs}
        />

        <section className="wa-main">
          {!active && (
            <div className="wa-empty">
              <Mi>forum</Mi>
              <h3>Select a conversation</h3>
              <p>Pick a chat on the left to read the history and reply.</p>
            </div>
          )}

          {active && (
            <>
              <header className="wa-head">
                <button className="wa-back" title="Back to chats" aria-label="Back to chats" onClick={() => setActiveId(null)}><Mi aria-hidden="true">arrow_back</Mi></button>
                {active.avatarUrl
                  ? <img className="cvh-av" src={active.avatarUrl} alt="" />
                  : <span className="cvh-av" style={{ '--av': avc(active.name || active.phone) }}>{ini(active.name || active.phone)}</span>}
                <div className="wa-head-id">
                  <div className="wa-head-name">{lead?.name || active.name || active.phone}</div>
                  <div className="wa-head-sub">
                    WhatsApp · <span className="wa-head-ph">{active.phone}</span>
                    {active.source === 'AD' && <span className="wa-src-chip"><Mi>campaign</Mi>From ad</span>}
                  </div>
                </div>
                {aiState && aiState.convId === active.id && (aiState.takeover || aiState.repliesOn !== undefined && aiState.repliesOn !== null) && (
                  <span className={`cvh-ai${aiState.takeover || aiState.repliesOn === false ? '' : ' on'}`}>
                    {aiState.takeover ? 'You are replying'
                      : aiState.repliesOn === false ? 'AI replies off'
                      : aiState.repliesOn ? (aiState.trainerTest ? 'AI trainer on' : 'AI is replying')
                      : 'AI: default'}
                  </span>
                )}
                <button
                  className={`wa-cbtn wa-info-btn${showPane ? ' on' : ''}`}
                  title={showPane ? 'Hide details' : 'Show details'}
                  onClick={() => setShowPane(v => !v)}
                >
                  <Mi>info</Mi>
                </button>
              </header>

              <ChatThread messages={msgs} loading={loadingMsgs} onRetry={handleRetry}
                hasOlder={hasOlder} loadingOlder={loadingOlder} onLoadOlder={loadOlder} />

              <ChatComposer
                disabled={!!disabledReason}
                disabledReason={disabledReason}
                onSend={handleSend}
              />
            </>
          )}
        </section>

        {showPane && active && (
          <ChatLeadPane
            conv={active}
            lead={lead}
            onSend={handleSend}
            sendDisabled={!!disabledReason}
            onLinked={(id) => setConvs(prev => prev.map(c => (c.id === active.id ? { ...c, leadId: id } : c)))}
          />
        )}
      </div>
    </div>
  );
}
