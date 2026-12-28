import { useEffect, useState } from 'react';
import { getNotices } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { Notice } from '../types';

function text(n: Notice): string {
  const visible = n.hiddenMayShow ? ' Services that you had hidden may be visible now.' : '';
  if (n.kind === 'unmatched-hidden') {
    const list = n.copy
      ? ` They are listed in ${n.copy} in the data directory; remove that file when you are done.`
      : '';
    return `Some services were hidden for a container that no longer exists. Check that nothing is visible that should be hidden; they can also be left over from earlier updates.${list}`;
  }
  const copy = n.copy
    ? ` Its content is kept in ${n.copy} in the data directory; remove that copy when you are done.`
    : ' It could not be copied, so changes to it are refused.';
  return `The saved file ${n.file} was damaged and could not be read completely.${visible}${copy}`;
}

/** Editors only: problems with the saved files. The owner ends a notice by removing the copy. */
export default function Notices() {
  const { canEdit } = useAuth();
  const [notices, setNotices] = useState<Notice[]>([]);

  useEffect(() => {
    if (!canEdit) return setNotices([]);
    let active = true;
    getNotices()
      .then((result) => {
        if (active) setNotices(result);
      })
      .catch(() => {
        /* the log has them too */
      });
    return () => {
      active = false;
    };
  }, [canEdit]);

  if (notices.length === 0) return null;
  return (
    <aside
      aria-label="Notices"
      className="bg-amber-500/15 border-b border-amber-500/30 text-sm text-amber-200"
    >
      <ul className="max-w-screen-2xl mx-auto px-4 py-2 space-y-1 break-words">
        {notices.map((n) => (
          <li key={`${n.kind} ${n.copy ?? n.file}`}>{text(n)}</li>
        ))}
      </ul>
    </aside>
  );
}
