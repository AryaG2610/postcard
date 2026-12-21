import React, { useEffect, useRef, useState } from 'react';
import { destinationsEqual, mergeDestinations, planNotebookSync } from './reconcile.js';
import { isValidUserId } from './identity.js';
import { hasNotebookForUser } from './notebook.js';
import { cloudNotebook, deleteUnreferencedNotebookPhotos, hydrateNotebookPhotos, retainLocalPhotoCache, uploadNotebookPhotos } from './photoStorage.js';

const TABLE = 'travel_notebooks';
const BACKUP_KEY = 'off-the-postcard-sync-conflict-backups-v1';
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseApiKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  || import.meta.env.VITE_SUPABASE_ANON_KEY
)?.trim();
const cloudSyncConfigured = Boolean(supabaseUrl && supabaseApiKey);

function readBase(userId) {
  try {
    return JSON.parse(localStorage.getItem(`off-the-postcard-sync-base-v1-${userId}`));
  } catch {
    return null;
  }
}

function writeBase(userId, row) {
  const base = { updatedAt: row.updated_at, destinations: row.destinations };
  localStorage.setItem(`off-the-postcard-sync-base-v1-${userId}`, JSON.stringify(base));
  return base;
}

function saveConflictBackup(userId, kind, destinations) {
  const prior = JSON.parse(localStorage.getItem(BACKUP_KEY) || '[]');
  const backups = [{
    createdAt: new Date().toISOString(),
    userId,
    kind,
    destinations
  }, ...prior];
  localStorage.setItem(BACKUP_KEY, JSON.stringify(backups));
}

function validDestinations(value) {
  return Array.isArray(value) && value.every((item) => item && typeof item.id === 'string' && typeof item.name === 'string');
}

export default function SupabaseSync({ destinations, onCloudApply, onNotebookOwnerChange, onReady, onAccountState }) {
  const [client, setClient] = useState(null);
  const localRef = useRef(destinations);
  const syncLock = useRef(false);
  const pendingSyncUser = useRef(null);
  const activeUserId = useRef(null);
  const hasLocalNotebook = useRef(false);
  const conflictRef = useRef(null);
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(!cloudSyncConfigured);
  const [clientLoadError, setClientLoadError] = useState('');
  const [authMode, setAuthMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [messageKind, setMessageKind] = useState('info');
  const [busy, setBusy] = useState(false);
  const [conflict, setConflictState] = useState(null);
  const [syncStatus, setSyncStatus] = useState('checking');
  const setConflict = (value) => {
    conflictRef.current = value;
    setConflictState(value);
  };

  localRef.current = destinations;

  const announce = (kind, text) => {
    setMessageKind(kind);
    setMessage(text);
    setSyncStatus(kind);
  };
  const markSynced = () => {
    setMessage('');
    setSyncStatus('success');
  };

  useEffect(() => {
    if (!cloudSyncConfigured) return undefined;
    let active = true;
    import('@supabase/supabase-js')
      .then(({ createClient }) => {
        if (active) setClient(createClient(supabaseUrl, supabaseApiKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
        }));
      })
      .catch((error) => {
        setAuthReady(true);
        setClientLoadError(error.message);
        announce('error', `Could not load cloud sync. ${error.message}`);
      });
    return () => { active = false; };
  }, []);

  const fetchRemote = async (userId) => {
    const { data, error } = await client
      .from(TABLE)
      .select('user_id,destinations,updated_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) throw error;
    if (data && !validDestinations(data.destinations)) throw new Error('The saved cloud notebook has an invalid data format. Your local notebook was left unchanged.');
    return data ? { ...data, destinations: await hydrateNotebookPhotos(client, data.destinations) } : data;
  };

  const saveRemote = async (userId, nextDestinations, expectedUpdatedAt) => {
    if (!expectedUpdatedAt) {
      const { data, error } = await client
        .from(TABLE)
        .insert({ user_id: userId, destinations: cloudNotebook(nextDestinations) })
        .select('user_id,destinations,updated_at')
        .single();
      if (error) throw error;
      return data;
    }

    const { data, error } = await client
      .from(TABLE)
      .update({ destinations: cloudNotebook(nextDestinations) })
      .eq('user_id', userId)
      .eq('updated_at', expectedUpdatedAt)
      .select('user_id,destinations,updated_at')
      .maybeSingle();
    if (error) throw error;
    return data;
  };

  const syncNow = async (user = session?.user) => {
    if (!client || !user) return;
    const userId = user.id;
    if (!isValidUserId(userId)) {
      announce('error', 'Cloud sync could not identify your signed-in account. Sign out and sign in again; your local notebook is safe.');
      return;
    }
    if (activeUserId.current !== userId) {
      onReady(false);
      try {
        const selected = onNotebookOwnerChange(userId);
        activeUserId.current = userId;
        hasLocalNotebook.current = selected.hasStoredNotebook;
        localRef.current = selected.destinations;
      } catch (error) {
        announce('error', `Could not load this account’s local notebook. ${error.message}`);
        onReady(true);
        return;
      }
    }
    if (syncLock.current) {
      pendingSyncUser.current = user;
      return;
    }
    syncLock.current = true;
    setBusy(true);
    setSyncStatus(navigator.onLine ? 'syncing' : 'offline');
    setConflict(null);
    try {
      const local = localRef.current;
      const remote = await fetchRemote(userId);
      if (activeUserId.current !== userId) return;
      const base = readBase(userId);
      const plan = planNotebookSync({
        local,
        remote,
        base,
        hasLocalNotebook: hasLocalNotebook.current || hasNotebookForUser(userId)
      });

      if (plan.action === 'current') {
        onCloudApply(retainLocalPhotoCache(local, remote.destinations), userId);
        markSynced();
      } else if (plan.action === 'adopt') {
        writeBase(userId, remote);
        onCloudApply(retainLocalPhotoCache(local, remote.destinations), userId);
        hasLocalNotebook.current = true;
        markSynced();
      } else if (plan.action === 'upload') {
        let saved;
        const { destinations: prepared, localOnlyCount } = await uploadNotebookPhotos(client, userId, local);
        if (activeUserId.current !== userId) return;
        try {
          saved = await saveRemote(userId, prepared, plan.expectedUpdatedAt);
        } catch (error) {
          if (error.code !== '23505') throw error;
          const currentRemote = await fetchRemote(userId);
          setConflict({ local, remote: currentRemote });
          announce('conflict', 'A cloud copy appeared at the same time. Choose how to keep both versions safe.');
          onReady(true);
          return;
        }
        if (activeUserId.current !== userId) return;
        if (!saved) {
          const currentRemote = await fetchRemote(userId);
          setConflict({ local, remote: currentRemote });
          announce('conflict', 'The cloud notebook changed on another device. Choose how to resolve the conflict.');
          onReady(true);
          return;
        }
        writeBase(userId, saved);
        onCloudApply(prepared, userId);
        hasLocalNotebook.current = true;
        let cleanupWarning = '';
        try {
          await deleteUnreferencedNotebookPhotos(client, userId, prepared);
        } catch (error) {
          cleanupWarning = ` Notebook synced, but old photo cleanup failed and removed files may remain in private storage. ${error.message}`;
        }
        if (cleanupWarning) announce('error', cleanupWarning.trim());
        else if (localOnlyCount) announce('info', `Notebook updated. ${localOnlyCount} older photo${localOnlyCount === 1 ? '' : 's'} could not be uploaded; re-add those images to sync them.`);
        else markSynced();
      } else {
        setConflict({ local, remote });
        announce('conflict', 'This device and the cloud both changed. Choose how to resolve the conflict.');
      }
      onReady(true);
    } catch (error) {
      if (activeUserId.current !== userId) return;
      announce('error', `Cloud sync failed; your local notebook is safe. ${error.message || 'Check your connection and Supabase setup.'}`);
      onReady(true);
    } finally {
      syncLock.current = false;
      setBusy(false);
      const nextUser = pendingSyncUser.current;
      pendingSyncUser.current = null;
      if (nextUser && !conflictRef.current && activeUserId.current === nextUser.id) {
        window.setTimeout(() => void syncNow(nextUser), 0);
      }
    }
  };

  useEffect(() => {
    if (!client) return undefined;
    let active = true;
    client.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) announce('error', `Could not restore your cloud session. ${error.message}`);
      setSession(data?.session || null);
      setAuthReady(true);
      if (data?.session) window.setTimeout(() => void syncNow(data.session.user), 0);
      else {
        activeUserId.current = null;
        hasLocalNotebook.current = false;
        onNotebookOwnerChange(null);
        onReady(false);
      }
    });
    const { data: listener } = client.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_IN' && nextSession && activeUserId.current !== nextSession.user.id) onReady(false);
      setSession(nextSession);
      if (event === 'SIGNED_IN' && nextSession) {
        setAuthReady(true);
        window.setTimeout(() => void syncNow(nextSession.user), 0);
      } else if (event === 'SIGNED_OUT') {
        activeUserId.current = null;
        hasLocalNotebook.current = false;
        pendingSyncUser.current = null;
        onNotebookOwnerChange(null);
        setConflict(null);
        announce('info', 'Signed out. Your notebook remains saved on this device.');
        onReady(false);
      }
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [client]);

  useEffect(() => {
    if (!session || !authReady || conflict) return undefined;
    const base = readBase(session.user.id);
    if (!base || destinationsEqual(destinations, base.destinations)) return undefined;
    const timer = setTimeout(() => void syncNow(session.user), 900);
    return () => clearTimeout(timer);
  }, [destinations, session, authReady, conflict]);

  useEffect(() => {
    if (!session) return undefined;
    const onOnline = () => void syncNow(session.user);
    const onOffline = () => setSyncStatus('offline');
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [session]);

  useEffect(() => {
    if (!client || !session) return undefined;
    const channel = client.channel(`notebook-${session.user.id}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: TABLE,
        filter: `user_id=eq.${session.user.id}`
      }, () => void syncNow(session.user))
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void syncNow(session.user);
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setSyncStatus(navigator.onLine ? 'error' : 'offline');
          announce('error', 'Live updates are temporarily unavailable. Automatic sync will retry when you reconnect.');
        }
      });
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void syncNow(session.user);
    };
    const refreshTimer = window.setInterval(() => {
      if (navigator.onLine && document.visibilityState === 'visible') void syncNow(session.user);
    }, 30000);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(refreshTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      void client.removeChannel(channel);
    };
  }, [client, session]);

  const submitAuth = async (event) => {
    event.preventDefault();
    if (!client || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = authMode === 'signin'
        ? await client.auth.signInWithPassword({ email: email.trim(), password })
        : await client.auth.signUp({ email: email.trim(), password });
      if (result.error) throw result.error;
      setPassword('');
      if (authMode === 'signup' && !result.data.session) {
        announce('info', 'Account created. If you are asked to confirm by email, turn off Confirm email in Supabase Auth settings, then sign in.');
        setAuthMode('signin');
      } else {
        setSession(result.data.session);
      }
    } catch (error) {
      announce('error', error.message || 'Could not authenticate with Supabase.');
    } finally {
      setBusy(false);
    }
  };

  const resolveConflict = async (choice) => {
    if (!conflict || !session || busy) return;
    setBusy(true);
    try {
      const remote = conflict.remote;
      const currentLocal = localRef.current;
      if (!remote) {
        setConflict(null);
        await syncNow(session.user);
        return;
      }
      if (choice === 'cloud') {
        saveConflictBackup(session.user.id, 'local-before-use-cloud', currentLocal);
        writeBase(session.user.id, remote);
        const hydrated = await hydrateNotebookPhotos(client, remote.destinations);
        if (activeUserId.current !== session.user.id) return;
        onCloudApply(retainLocalPhotoCache(localRef.current, hydrated), session.user.id);
        hasLocalNotebook.current = true;
        setConflict(null);
        announce('success', 'Loaded the cloud notebook. This device’s prior copy is saved as a local conflict backup.');
        return;
      }

      let next = conflict.local;
      if (choice === 'merge') {
        saveConflictBackup(session.user.id, 'cloud-before-merge', remote.destinations);
        next = mergeDestinations(currentLocal, remote.destinations);
      } else {
        saveConflictBackup(session.user.id, 'cloud-before-keep-local', remote.destinations);
        next = currentLocal;
      }

      const { destinations: prepared, localOnlyCount } = await uploadNotebookPhotos(client, session.user.id, next);
      if (activeUserId.current !== session.user.id) return;
      const saved = await saveRemote(session.user.id, prepared, remote.updated_at);
      if (activeUserId.current !== session.user.id) return;
      if (!saved) {
        const latest = await fetchRemote(session.user.id);
        setConflict({ local: localRef.current, remote: latest });
        announce('conflict', 'The cloud changed again while resolving. Review the newer version before syncing.');
        return;
      }
      writeBase(session.user.id, saved);
      const localChangedDuringResolution = !destinationsEqual(localRef.current, currentLocal);
      if (!localChangedDuringResolution) onCloudApply(prepared, session.user.id);
      hasLocalNotebook.current = true;
      let cleanupWarning = '';
      try {
        await deleteUnreferencedNotebookPhotos(client, session.user.id, prepared);
      } catch (error) {
        cleanupWarning = ` Notebook saved, but old photo cleanup failed and removed files may remain in private storage. ${error.message}`;
      }
      setConflict(null);
      announce(cleanupWarning ? 'error' : 'success', `${localChangedDuringResolution
        ? 'The chosen copy was saved. Newer edits made during resolution remain local and will sync next.'
        : choice === 'merge'
          ? 'Merged distinct destinations. Cloud versions are saved in a local conflict backup; matching IDs kept this device’s version.'
          : 'Kept this device’s notebook. The prior cloud copy is saved as a local conflict backup.'}${localOnlyCount ? ` ${localOnlyCount} older photo${localOnlyCount === 1 ? '' : 's'} could not be uploaded; re-add those images to sync them.` : ''}${cleanupWarning}`);
    } catch (error) {
      announce('error', `Conflict resolution failed; neither copy was discarded. ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  const signOut = async () => {
    if (!client) return;
    setBusy(true);
    const { error } = await client.auth.signOut();
    if (error) announce('error', `Could not sign out. ${error.message}`);
    setBusy(false);
  };

  useEffect(() => {
    onAccountState(session ? {
      email: session.user.email,
      statusLabel: !navigator.onLine
        ? 'Offline'
        : syncStatus === 'syncing' ? 'Syncing…'
          : syncStatus === 'success' ? ''
            : syncStatus === 'conflict' ? 'Needs attention'
              : syncStatus === 'error' ? 'Sync issue'
                : '',
      status: syncStatus,
      message,
      messageKind,
      conflict,
      busy,
      signOut,
      resolveConflict
    } : null);
  }, [session, syncStatus, message, messageKind, conflict, busy]);

  if (!cloudSyncConfigured) return <section className="postcard-auth">
    <div className="postcard-auth-card">
      <div className="postcard-auth-brand"><span className="postcard-mark" aria-hidden="true">P</span><p className="kicker">A field notebook for slow travel</p><h1>Postcard</h1><p>Keep the places you dream about, plan, and remember—together on every device.</p></div>
      <div className="postcard-auth-form"><p className="eyebrow">Almost there</p><h2>Cloud sync needs setup</h2><p>Add your Supabase project URL and publishable key to <code>.env.local</code>, apply <code>supabase/schema.sql</code>, then restart the app.</p></div>
    </div>
  </section>;

  if (!authReady) return <section className="postcard-auth"><div className="postcard-auth-card"><div className="postcard-auth-brand"><span className="postcard-mark" aria-hidden="true">P</span><p className="kicker">A field notebook for slow travel</p><h1>Postcard</h1><p>Keep the places you dream about, plan, and remember—together on every device.</p></div><div className="postcard-auth-form"><p role="status">Restoring your account…</p></div></div></section>;

  if (!session) return <section className="postcard-auth" aria-label="Sign in to Postcard">
    <div className="postcard-auth-card">
      <div className="postcard-auth-brand">
        <span className="postcard-mark" aria-hidden="true">P</span>
        <p className="kicker">A field notebook for slow travel</p>
        <h1>Postcard</h1>
        <p>Keep the places you dream about, plan, and remember—together on every device.</p>
      </div>
      <form className="postcard-auth-form" onSubmit={submitAuth}>
        <p className="eyebrow">{authMode === 'signin' ? 'Welcome back' : 'Start your notebook'}</p>
        <h2>{authMode === 'signin' ? 'Sign in to Postcard' : 'Create your account'}</h2>
        <p className="postcard-auth-intro">Your saved places and plans load after you sign in.</p>
        <label>Email address<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
        <label>Password<input type="password" autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'} minLength="6" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <button className="btn postcard-auth-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : authMode === 'signin' ? 'Sign in' : 'Create account'}</button>
        <button className="link postcard-auth-switch" type="button" onClick={() => { setAuthMode(authMode === 'signin' ? 'signup' : 'signin'); setMessage(''); }}>{authMode === 'signin' ? 'New to Postcard? Create an account' : 'Already have an account? Sign in'}</button>
        {message && <p className={`cloud-sync-status ${messageKind}`} role={messageKind === 'error' ? 'alert' : 'status'}>{message}</p>}
        {clientLoadError && <p className="cloud-sync-status error" role="alert">Could not load cloud sync: {clientLoadError}</p>}
      </form>
    </div>
  </section>;

  return null;
}
