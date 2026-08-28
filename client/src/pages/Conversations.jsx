import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { dt } from '../lib/format.js';
import { Spinner, ErrorNote, Empty, Pill } from '../components/Bits.jsx';

export default function Conversations() {
  const [items, setItems] = useState([]);
  const [selected, setSelected] = useState(null);
  const [messages, setMessages] = useState([]);
  const [reply, setReply] = useState('');
  const [onlyHandoff, setOnlyHandoff] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadList = async () => {
    try {
      const { items } = await api.conversations(onlyHandoff);
      setItems(items);
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  const loadMessages = async (waId) => {
    try {
      const { items } = await api.messages(waId);
      setMessages(items);
    } catch (err) { setError(err.message); }
  };

  useEffect(() => { loadList(); }, [onlyHandoff]);

  useEffect(() => {
    if (!selected) return;
    loadMessages(selected.waId);
    const t = setInterval(() => loadMessages(selected.waId), 10000);
    return () => clearInterval(t);
  }, [selected]);

  const send = async () => {
    if (!reply.trim()) return;
    setBusy(true);
    try {
      await api.reply(selected.waId, reply);
      setReply('');
      await loadMessages(selected.waId);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  if (loading) return <Spinner label="Loading chats" />;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyHandoff} onChange={(e) => setOnlyHandoff(e.target.checked)} />
          Only chats waiting for a person
        </label>
        <span className="text-sm text-slateish ml-auto">{items.length} chats</span>
      </div>

      <ErrorNote message={error} />

      <div className="grid lg:grid-cols-3 gap-5">
        <div className="card overflow-hidden max-h-[70vh] overflow-y-auto">
          {items.length === 0 ? (
            <Empty title="No chats" hint="Conversations show up here as people message the bot." />
          ) : (
            items.map((c) => (
              <button
                key={c.waId}
                onClick={() => setSelected(c)}
                className={`w-full text-left px-4 py-3 border-b border-line hover:bg-canvas ${
                  selected?.waId === c.waId ? 'bg-brand-light' : ''
                }`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm">{c.profileName || `+${c.waId}`}</span>
                  {c.handoffToAgent && <Pill tone="bg-amber-50 text-amber-800">Needs a person</Pill>}
                </div>
                <div className="text-xs text-slateish mt-0.5 font-mono">{c.state}</div>
                <div className="text-xs text-slateish">{dt(c.lastInboundAt)}</div>
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-2 card flex flex-col max-h-[70vh]">
          {!selected ? (
            <div className="grid place-items-center h-64 text-sm text-slateish">
              Pick a chat to read it.
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-line flex items-center gap-3">
                <div>
                  <p className="font-medium text-sm">{selected.profileName || `+${selected.waId}`}</p>
                  <p className="text-xs text-slateish font-mono">+{selected.waId} · {selected.state}</p>
                </div>
                {selected.handoffToAgent && (
                  <button
                    className="btn-ghost ml-auto"
                    onClick={async () => {
                      await api.releaseChat(selected.waId);
                      await loadList();
                      setSelected({ ...selected, handoffToAgent: false });
                    }}
                  >
                    Hand back to bot
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-canvas">
                {messages.map((m, i) => (
                  <div key={i} className={`flex ${m.direction === 'OUT' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[75%] rounded-xl px-3 py-2 text-sm whitespace-pre-wrap ${
                      m.direction === 'OUT' ? 'bg-brand text-white' : 'bg-white border border-line'
                    }`}>
                      {m.body || <em className="opacity-70">{m.type}</em>}
                      <div className={`text-[10px] mt-1 ${m.direction === 'OUT' ? 'text-white/70' : 'text-slateish'}`}>
                        {dt(m.createdAt)}{m.status ? ` · ${m.status}` : ''}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3 border-t border-line flex gap-2">
                <input
                  className="input flex-1"
                  placeholder="Reply on WhatsApp"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && send()}
                />
                <button className="btn-primary" disabled={busy || !reply.trim()} onClick={send}>
                  {busy ? 'Sending…' : 'Send'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
