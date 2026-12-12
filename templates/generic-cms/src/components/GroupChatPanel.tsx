import { useEffect, useState } from 'react';
import { copyText } from '../lib/clipboard.js';
import { parseQortalUseGroupLink } from '../lib/links.js';
import { hasQortalBridge, joinGroup, readGroup } from '../lib/qortal.js';

/** Shown when Hub does not open a group link from a site: how to get to the group anyway. */
export function GroupChatPanel(props: { link: string; address: string; onClose: () => void }) {
  const { link, address } = props;
  const groupId = parseQortalUseGroupLink(link)?.groupId || 0;
  const [group, setGroup] = useState<{ name: string; member: boolean | null }>({ name: '', member: null });
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void readGroup(groupId, address).then((found) => { if (!cancelled) setGroup(found); });
    return () => { cancelled = true; };
  }, [groupId, address]);
  const name = group.name ? '“' + group.name + '”' : 'number ' + groupId;
  const join = async () => {
    setBusy(true); setNotice('');
    const result = await joinGroup(groupId);
    setBusy(false); setSent(result.ok);
    setNotice(result.ok ? 'Request sent. After the next block the group is in your group list in Qortal Hub.' : result.message);
  };
  return (
    <section className="chat-fallback" aria-label="Community chat">
      <p role="status">{group.member
        ? <>You are in this group. Open <strong>{name}</strong> from your group list in Qortal Hub.</>
        : <>The chat is the Qortal group <strong>{name}</strong>. {hasQortalBridge() ? 'Join it, then open it from your group list in Qortal Hub.' : 'Open this site in Qortal Hub to join it.'}</>}</p>
      <code>{link}</code>
      {hasQortalBridge() && !group.member && !sent ? <button type="button" className="button" disabled={busy} onClick={() => { void join(); }}>{busy ? 'Waiting for Hub…' : 'Join the group'}</button> : null}
      <button type="button" className="button button--ghost" onClick={() => { void copyText(link).then((done: boolean) => setNotice(done ? 'Community chat link copied.' : 'Copy the link shown above.')); }}>Copy chat link</button>
      <button type="button" className="button button--ghost" onClick={props.onClose}>Close</button>
      {notice ? <span className="muted" role="status">{notice}</span> : null}
    </section>
  );
}
