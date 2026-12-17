import type { Note, VaultData } from '../types';
import { htmlToMarkdown } from './noteHelpers';

const EMAIL_SCHEDULE_KEY = 'notaviva_email_schedule_v1';

export interface EmailBackupSchedule {
  enabled: boolean;
  recipientEmail: string;
  daysOfWeek: number[]; // 0=Dom, 1=Seg, 2=Ter, 3=Qua, 4=Qui, 5=Sex, 6=Sáb
  lastSentAt: string | null;
  dismissedForDate: string | null;
}

export function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function loadEmailBackupSchedule(defaultEmail = ''): EmailBackupSchedule {
  const fallback: EmailBackupSchedule = {
    enabled: true,
    recipientEmail: defaultEmail,
    daysOfWeek: [2, 5], // Terça e Sexta (2x por semana)
    lastSentAt: null,
    dismissedForDate: null,
  };

  try {
    const raw = localStorage.getItem(EMAIL_SCHEDULE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<EmailBackupSchedule>;
    const days = Array.isArray(parsed.daysOfWeek)
      ? parsed.daysOfWeek.filter((d) => typeof d === 'number' && d >= 0 && d <= 6)
      : fallback.daysOfWeek;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      recipientEmail:
        typeof parsed.recipientEmail === 'string' && parsed.recipientEmail.trim()
          ? parsed.recipientEmail.trim()
          : defaultEmail,
      daysOfWeek: days.length > 0 ? days : [2, 5],
      lastSentAt: typeof parsed.lastSentAt === 'string' ? parsed.lastSentAt : null,
      dismissedForDate: typeof parsed.dismissedForDate === 'string' ? parsed.dismissedForDate : null,
    };
  } catch {
    return fallback;
  }
}

export function saveEmailBackupSchedule(schedule: EmailBackupSchedule): void {
  try {
    localStorage.setItem(EMAIL_SCHEDULE_KEY, JSON.stringify(schedule));
  } catch {
    // Ignore storage quota errors
  }
}

export function isEmailBackupDue(schedule: EmailBackupSchedule, now = new Date()): boolean {
  if (!schedule.enabled) return false;
  const todayKey = getLocalDateKey(now);
  if (schedule.dismissedForDate === todayKey) return false;

  if (schedule.lastSentAt) {
    const lastDate = new Date(schedule.lastSentAt);
    if (!Number.isNaN(lastDate.getTime())) {
      if (getLocalDateKey(lastDate) === todayKey) return false;
      const diffDays = (now.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24);
      if (diffDays >= 4) return true;
    }
  }

  return schedule.daysOfWeek.includes(now.getDay());
}

function openMailtoLink(to: string, subject: string, body: string): void {
  const recipient = to.trim();
  const href = `mailto:${encodeURIComponent(recipient)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;
  const a = document.createElement('a');
  a.href = href;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export async function sendNoteByEmail(
  note: Note,
  notebookName: string,
  recipientEmail = ''
): Promise<{ usedClipboardFallback: boolean; usedNativeShare: boolean }> {
  const title = note.title.trim() || 'Nota sem título';
  const subject = `[NotaViva] ${title}`;
  const tagsLine = note.tags.length > 0 ? `Etiquetas: ${note.tags.map((t) => `#${t}`).join(' ')}\n` : '';
  const header = `Caderno: ${notebookName}\n${tagsLine}\n`;
  const fullBody = `${header}${note.contentText || ''}`.trim();

  // On mobile devices with native Web Share, let user share directly into Gmail/Mail
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (isMobile && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: subject,
        text: `${title}\n\n${fullBody}`,
      });
      return { usedClipboardFallback: false, usedNativeShare: true };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { usedClipboardFallback: false, usedNativeShare: true };
      }
      // Fall through to mailto
    }
  }

  let bodyToSend = fullBody;
  let usedClipboardFallback = false;
  if (encodeURIComponent(fullBody).length > 1500) {
    try {
      await navigator.clipboard.writeText(`${title}\n\n${fullBody}`);
      usedClipboardFallback = true;
      bodyToSend =
        `${fullBody.slice(0, 600)}...\n\n` +
        `[O texto completo desta nota foi copiado para a área de transferência. Cole aqui com Ctrl+V / Colar.]`;
    } catch {
      bodyToSend = fullBody.slice(0, 900);
    }
  }

  openMailtoLink(recipientEmail, subject, bodyToSend);
  return { usedClipboardFallback, usedNativeShare: false };
}

export async function buildBackupZipBlob(
  vault: VaultData
): Promise<{ blob: Blob; filename: string }> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  zip.file('vault.json', JSON.stringify(vault, null, 2));

  const mdFolder = zip.folder('notas_markdown');
  const nbMap = new Map(vault.notebooks.map((nb) => [nb.id, nb.name]));
  if (mdFolder) {
    for (const note of vault.notes) {
      const nbName = nbMap.get(note.notebookId) || 'Geral';
      const safeName = (note.title || 'nota')
        .replace(/[^a-z0-9\-_]+/gi, '-')
        .toLowerCase()
        .slice(0, 60);
      const md = htmlToMarkdown(note.title, note.contentHtml, note.tags, nbName);
      mdFolder.file(`${safeName}-${note.id.slice(0, 6)}.md`, md);
    }
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const filename = `NotaViva-Backup-${getLocalDateKey()}.zip`;
  return { blob, filename };
}

export async function sendFullBackupByEmail(
  vault: VaultData,
  recipientEmail: string
): Promise<'shared' | 'downloaded_and_mailto' | 'cancelled'> {
  const { blob, filename } = await buildBackupZipBlob(vault);
  const activeCount = vault.notes.filter((n) => !n.isTrashed).length;
  const dateLabel = new Date().toLocaleDateString('pt-BR');
  const subject = `[NotaViva] Backup completo (${dateLabel}) — ${activeCount} notas`;
  const body =
    `Olá,\n\n` +
    `Segue em anexo o backup completo do NotaViva gerado em ${dateLabel}:\n` +
    `- Arquivo: ${filename}\n` +
    `- Notas ativas: ${activeCount}\n` +
    `- Cadernos: ${vault.notebooks.length}\n\n` +
    `(Caso esteja no computador, anexe o arquivo ${filename} que acabou de ser baixado na sua pasta de Downloads.)`;

  const zipFile = new File([blob], filename, { type: 'application/zip' });
  const canShareFiles =
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [zipFile] });

  if (canShareFiles) {
    try {
      await navigator.share({
        title: subject,
        text: body,
        files: [zipFile],
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to download + mailto
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  openMailtoLink(recipientEmail, subject, body);
  return 'downloaded_and_mailto';
}
