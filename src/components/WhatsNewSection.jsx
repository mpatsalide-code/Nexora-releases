import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { getActiveAnnouncements } from '../services/announcementService.js';
import { supabase } from '../auth/supabaseClient.js';
export default function WhatsNewSection() {
  const [state, setState] = useState({ loading: true, data: [], error: false });
  const mounted = useRef(true);
  const load = useCallback(async () => {
    const result = await getActiveAnnouncements();
    if (mounted.current) setState({ loading: false, data: result.data || [], error: Boolean(result.error) });
  }, []);
  useEffect(() => {
    mounted.current = true;
    void load();
    const refresh = () => { void load(); };
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    let channel;
    if (supabase) {
      channel = supabase.channel('nexora-announcements').on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, refresh).subscribe();
    }
    return () => { mounted.current = false; window.removeEventListener('focus', refresh); window.removeEventListener('online', refresh); if (channel) void supabase.removeChannel(channel); };
  }, [load]);
  if (state.loading) return <section className="whats-new-page"><div className="section-loading" aria-busy="true">Loading announcements…</div></section>;
  if (state.error) return <section className="whats-new-page"><div className="section-error" role="alert">Couldn't load announcements. <button type="button" onClick={load}>Retry</button></div></section>;
  return <section className="whats-new-page"><div className="section-heading"><div><span className="eyebrow">NEXORA UPDATES</span><h1>Announcements</h1><p>Product updates and important service information.</p></div></div>{!state.data.length ? <div className="whats-new-empty"><Bell size={22}/><strong>No announcements right now</strong><p>Published updates will appear here when available.</p></div> : <div className="whats-new-list">{state.data.map(item => <article className={`whats-new-card priority-${item.priority >= 70 ? 'high' : 'normal'}`} key={item.id}><div className="whats-new-card-head"><span className="badge">{item.type}</span><time>{new Date(item.starts_at).toLocaleDateString()}</time></div><h2>{item.title}</h2><p>{item.message}</p></article>)}</div>}</section>;
}
