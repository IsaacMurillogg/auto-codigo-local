import type { EmailCandidate } from './otp-parser';

const MAX_INBOX_ROWS = 3;

function readText(el: Element | null | undefined): string {
  if (!el) return '';
  const visible = 'innerText' in el ? (el as HTMLElement).innerText : '';
  return (visible || el.textContent || '').trim();
}

function extractOpenEmail(doc: Document): EmailCandidate | null {
  const bodies = doc.querySelectorAll('div.a3s');
  const latestBody = bodies[bodies.length - 1];
  if (!latestBody) {
    return null;
  }

  const body = readText(latestBody);
  if (!body) {
    return null;
  }

  const subject = readText(doc.querySelector('h2.hP'));
  const senderElements = doc.querySelectorAll('span.gD');
  const latestSender = senderElements[senderElements.length - 1];
  const senderName = latestSender?.getAttribute('name') ?? readText(latestSender);
  const senderEmail = latestSender?.getAttribute('email') ?? '';
  const sender =
    senderName && senderEmail && !senderName.includes('@')
      ? `${senderName} <${senderEmail}>`
      : senderName || senderEmail;

  return { sender, subject, body };
}

function extractInboxRows(doc: Document): EmailCandidate[] {
  const rows = doc.querySelectorAll('tr.zA');
  const candidates: EmailCandidate[] = [];

  for (let i = 0; i < Math.min(rows.length, MAX_INBOX_ROWS); i++) {
    const row = rows[i];
    if (!row) continue;

    const senderEl = row.querySelector('.yW span[email], .yW .zF, .yW .yP');
    const senderName = readText(senderEl);
    const senderEmail = senderEl?.getAttribute('email') ?? '';
    const sender =
      senderName && senderEmail && !senderName.includes('@')
        ? `${senderName} <${senderEmail}>`
        : senderName || senderEmail;

    const subject = readText(row.querySelector('.bog, .bqe'));
    const snippet = readText(row.querySelector('.y2'));
    const body = snippet || readText(row);

    if (subject || body) {
      candidates.push({ sender, subject, body });
    }
  }

  return candidates;
}

export function extractGmailCandidates(doc: Document): EmailCandidate[] {
  const candidates: EmailCandidate[] = [];

  const openEmail = extractOpenEmail(doc);
  if (openEmail) {
    candidates.push(openEmail);
  }

  candidates.push(...extractInboxRows(doc));
  return candidates;
}
