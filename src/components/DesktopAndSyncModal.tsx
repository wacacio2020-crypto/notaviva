import {
  Check,
  Copy,
  Cpu,
  Download,
  FolderArchive,
  HardDrive,
  Lock,
  Mail,
  RefreshCw,
  Server,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { getDesktopBundleFiles } from '../../desktopEngineFiles';
import { useEscapeKey } from '../hooks/useEscapeKey';
import type { VaultData } from '../types';
import {
  buildBackupZipBlob,
  type EmailBackupSchedule,
  getLocalDateKey,
} from '../utils/emailExport';
import {
  decryptBackupVault,
  encryptBackupVault,
  isEncryptedBackupPayload,
} from '../utils/noteCrypto';
import {
  parseEvernoteEnexFile,
  parseGoogleKeepFiles,
  parseGoogleKeepTakeoutZip,
  parseMarkdownOrNotionZip,
  parseUniversalImportFiles,
  parseWhatsAppChatText,
} from '../utils/importers';
import { formatFullDate } from '../utils/noteHelpers';
import { markBackupCompleted } from '../utils/workspacePowerTools';
import { PWAInstallButton } from './PWAInstallButton';

interface DesktopAndSyncModalProps {
  isOpen: boolean;
  initialTab?: 'android' | 'desktop' | 'selfhost' | 'backup' | 'import';
  onClose: () => void;
  vault: VaultData;
  userEmail?: string | null;
  emailSchedule: EmailBackupSchedule;
  onUpdateEmailSchedule: (next: EmailBackupSchedule) => void;
  onSendEmailBackupNow: () => Promise<'shared' | 'downloaded_and_mailto' | 'cancelled'>;
  syncServerUrl: string;
  onSaveSyncServerUrl: (url: string) => void;
  onSyncNow: () => Promise<void>;
  onImportVault: (imported: VaultData) => void;
  onImportTextFiles?: (files: FileList) => void;
}

const WEEKDAY_LABELS: Array<{ day: number; label: string }> = [
  { day: 0, label: 'Dom' },
  { day: 1, label: 'Seg' },
  { day: 2, label: 'Ter' },
  { day: 3, label: 'Qua' },
  { day: 4, label: 'Qui' },
  { day: 5, label: 'Sex' },
  { day: 6, label: 'Sáb' },
];

export const DesktopAndSyncModal: React.FC<DesktopAndSyncModalProps> = ({
  isOpen,
  initialTab = 'android',
  onClose,
  vault,
  userEmail,
  emailSchedule,
  onUpdateEmailSchedule,
  onSendEmailBackupNow,
  syncServerUrl,
  onSaveSyncServerUrl,
  onSyncNow,
  onImportVault,
  onImportTextFiles,
}) => {
  const [activeTab, setActiveTab] = useState<'android' | 'desktop' | 'selfhost' | 'backup' | 'import'>(initialTab);
  const [urlInput, setUrlInput] = useState(syncServerUrl || window.location.origin);
  const [savedUrlNotice, setSavedUrlNotice] = useState(false);
  const [copiedAppUrl, setCopiedAppUrl] = useState(false);
  const [syncStatusMsg, setSyncStatusMsg] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [extImportFeedback, setExtImportFeedback] = useState<string | null>(null);
  const [isImportingExt, setIsImportingExt] = useState(false);
  const [emailBackupFeedback, setEmailBackupFeedback] = useState<string | null>(null);
  const [isSendingEmailBackup, setIsSendingEmailBackup] = useState(false);
  const [isBuildingDesktopZip, setIsBuildingDesktopZip] = useState(false);
  const [backupPassword, setBackupPassword] = useState('');
  const [encryptedExportFeedback, setEncryptedExportFeedback] = useState<string | null>(null);
  const [isBuildingEncryptedBackup, setIsBuildingEncryptedBackup] = useState(false);
  const [pendingEncryptedText, setPendingEncryptedText] = useState<string | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [isDecryptingBackup, setIsDecryptingBackup] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textFilesInputRef = useRef<HTMLInputElement>(null);
  const enexInputRef = useRef<HTMLInputElement>(null);
  const obsidianZipInputRef = useRef<HTMLInputElement>(null);
  const notionZipInputRef = useRef<HTMLInputElement>(null);
  const universalInputRef = useRef<HTMLInputElement>(null);
  const keepFilesInputRef = useRef<HTMLInputElement>(null);
  const keepZipInputRef = useRef<HTMLInputElement>(null);
  const whatsappInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
      setEmailBackupFeedback(null);
      setEncryptedExportFeedback(null);
      setPendingEncryptedText(null);
      setRestorePassword('');
    }
  }, [isOpen, initialTab]);

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  const publicAppUrl = window.location.hostname.includes('github.io')
    ? `${window.location.origin}/notaviva/`
    : window.location.origin.includes('netlify.app')
    ? window.location.origin
    : 'https://wacacio2020-crypto.github.io/notaviva/';

  async function handleCopyPublicUrl() {
    try {
      await navigator.clipboard.writeText(publicAppUrl);
      setCopiedAppUrl(true);
      setTimeout(() => setCopiedAppUrl(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  async function handleDownloadDesktopBundle() {
    setIsBuildingDesktopZip(true);
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip();
      const folder = zip.folder('NotaViva-Desktop-Nativo');
      if (folder) {
        const files = getDesktopBundleFiles(window.location.origin);
        for (const file of files) {
          folder.file(file.path, file.content);
        }
      }
      const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'NotaViva-Desktop-Nativo.zip';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setIsBuildingDesktopZip(false);
    }
  }

  async function handleExportFullBackupZip() {
    const { blob, filename } = await buildBackupZipBlob(vault);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    markBackupCompleted();
  }

  function handleToggleScheduleDay(day: number) {
    const exists = emailSchedule.daysOfWeek.includes(day);
    let nextDays: number[];
    if (exists) {
      if (emailSchedule.daysOfWeek.length <= 1) return;
      nextDays = emailSchedule.daysOfWeek.filter((d) => d !== day);
    } else {
      nextDays = [...emailSchedule.daysOfWeek, day].sort((a, b) => a - b);
    }
    onUpdateEmailSchedule({ ...emailSchedule, daysOfWeek: nextDays });
  }

  async function handleTriggerEmailBackupNow() {
    setIsSendingEmailBackup(true);
    setEmailBackupFeedback(null);
    try {
      const outcome = await onSendEmailBackupNow();
      if (outcome === 'shared') {
        setEmailBackupFeedback('Backup compartilhado com sucesso para o seu app de e-mail.');
      } else if (outcome === 'downloaded_and_mailto') {
        setEmailBackupFeedback(
          'Arquivo .zip baixado e e-mail aberto — basta anexar o arquivo da pasta Downloads e enviar.'
        );
      }
    } finally {
      setIsSendingEmailBackup(false);
    }
  }

  async function handleExportEncryptedBackup() {
    setEncryptedExportFeedback(null);
    if (backupPassword.trim().length < 4) {
      setEncryptedExportFeedback('Digite uma senha com pelo menos 4 caracteres para criptografar.');
      return;
    }
    setIsBuildingEncryptedBackup(true);
    try {
      const payload = await encryptBackupVault(vault, backupPassword);
      const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `NotaViva-Backup-Seguro-${getLocalDateKey()}.nvbackup`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      markBackupCompleted();
      setBackupPassword('');
      setEncryptedExportFeedback(
        'Backup criptografado (.nvbackup) baixado com sucesso! Guarde a senha em segurança.'
      );
    } catch (err) {
      setEncryptedExportFeedback(
        err instanceof Error ? err.message : 'Não foi possível criptografar o backup.'
      );
    } finally {
      setIsBuildingEncryptedBackup(false);
    }
  }

  async function handleImportBackupFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPendingEncryptedText(null);
    setRestorePassword('');
    setImportFeedback(null);

    try {
      let jsonText = '';
      if (file.name.toLowerCase().endsWith('.zip') || file.type.includes('zip')) {
        const buffer = await file.arrayBuffer();
        const { default: JSZip } = await import('jszip');
        const zip = await JSZip.loadAsync(buffer);
        const encEntry = zip.file('vault.nvbackup') || zip.file(/(?:^|\/)vault\.nvbackup$/i)[0] || null;
        if (encEntry) {
          jsonText = await encEntry.async('string');
        } else {
          const vaultEntry =
            zip.file('vault.json') || zip.file(/(?:^|\/)vault\.json$/i)[0] || null;
          if (!vaultEntry) {
            setImportFeedback('Arquivo .zip inválido: vault.json não encontrado dentro do pacote.');
            return;
          }
          jsonText = await vaultEntry.async('string');
        }
      } else {
        jsonText = await file.text();
      }

      if (isEncryptedBackupPayload(jsonText)) {
        setPendingEncryptedText(jsonText);
        setImportFeedback('Este backup está protegido com AES-256. Digite a senha abaixo para restaurar.');
        return;
      }

      const parsed = JSON.parse(jsonText) as VaultData;
      if (!Array.isArray(parsed.notebooks) || !Array.isArray(parsed.notes)) {
        setImportFeedback('Backup inválido: estrutura de cadernos/notas não encontrada.');
        return;
      }
      onImportVault(parsed);
      setImportFeedback(
        `Cofre importado com sucesso (${parsed.notes.length} notas e ${parsed.notebooks.length} cadernos).`
      );
    } catch {
      setImportFeedback('Não foi possível ler o arquivo de backup (.nvbackup, .zip ou .json).');
    }
  }

  async function handleDecryptAndRestoreBackup(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingEncryptedText || !restorePassword.trim()) return;
    setIsDecryptingBackup(true);
    setImportFeedback(null);
    try {
      const parsed = await decryptBackupVault<VaultData>(pendingEncryptedText, restorePassword);
      if (!Array.isArray(parsed.notebooks) || !Array.isArray(parsed.notes)) {
        setImportFeedback('Backup descriptografado inválido.');
        return;
      }
      onImportVault(parsed);
      setPendingEncryptedText(null);
      setRestorePassword('');
      setImportFeedback(
        `Backup seguro restaurado com sucesso (${parsed.notes.length} notas e ${parsed.notebooks.length} cadernos).`
      );
    } catch (err) {
      setImportFeedback(
        err instanceof Error ? err.message : 'Senha incorreta ou backup corrompido.'
      );
    } finally {
      setIsDecryptingBackup(false);
    }
  }

  async function handleSaveAndTestSync(e: React.FormEvent) {
    e.preventDefault();
    onSaveSyncServerUrl(urlInput);
    setSavedUrlNotice(true);
    setTimeout(() => setSavedUrlNotice(false), 2000);
    setSyncStatusMsg('Sincronizando...');
    await onSyncNow();
    setSyncStatusMsg('Sincronização concluída!');
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title-desktop"
        className="w-full max-w-2xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2
              id="modal-title-desktop"
              className="font-display text-lg font-bold text-slate-900 dark:text-white"
            >
              App Android (APK), Desktop Nativo & Backup
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Use no celular Android, computador sem navegador ou exporte suas notas
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 px-6 pt-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('android')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'android'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Android (APK & App)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('desktop')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'desktop'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Desktop Nativo (Windows)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('selfhost')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'selfhost'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Sincronização
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'backup'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            E-mail & Backup
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap ${
              activeTab === 'import'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            Importar (Keep / WhatsApp / Evernote)
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-sm text-slate-700 dark:text-slate-300">
          {activeTab === 'android' && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 space-y-2.5">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <Smartphone className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Opção 1 (Instantânea): Instalar direto no Android</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Abra o site no Chrome do celular Android e toque em <strong>Instalar App no Celular</strong> (ou no menu ⋮ do Chrome → <em>Instalar aplicativo</em>). Ele funciona offline, em tela cheia sem barra do navegador e mantém seu login Google + Firestore 100% ativo.
                </p>
                <div className="pt-1">
                  <PWAInstallButton />
                </div>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-3">
                <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                  Opção 2: Gerar arquivo .APK instalável (sem Android Studio)
                </h3>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Como o NotaViva já está configurado como PWA completo (ícones, manifesto e Service Worker offline), você gera o <code className="font-mono">.apk</code> em 1 minuto usando o empacotador TWA (Trusted Web Activity), que é o único formato que preserva o Login Google sem bloqueios de WebView:
                </p>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={publicAppUrl}
                    className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={handleCopyPublicUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    {copiedAppUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedAppUrl ? 'Copiado!' : 'Copiar URL'}</span>
                  </button>
                </div>

                <ol className="text-xs space-y-1.5 text-slate-600 dark:text-slate-400 list-decimal pl-4">
                  <li>
                    Primeiro clique em <strong>Push changes to GitHub</strong> aqui no AI Studio para publicar automaticamente no GitHub Pages.
                  </li>
                  <li>
                    Acesse <code className="font-mono text-slate-800 dark:text-slate-200">pwabuilder.com</code> no navegador, cole a URL acima e clique em <strong>Start</strong>.
                  </li>
                  <li>
                    Clique em <strong>Package for stores → Android</strong>, abra <strong>All Settings</strong> e altere o campo <strong>Package ID</strong> para um identificador exclusivo (ex.: <code className="font-mono text-slate-800 dark:text-slate-200">io.github.wacacio2020_crypto.notaviva</code>) para não conflitar com outros apps do mesmo domínio. Depois clique em <strong>Download Package</strong> e instale o <code className="font-mono">.apk</code>.
                  </li>
                </ol>
              </div>
            </div>
          )}

          {activeTab === 'desktop' && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <Cpu className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Motor Nativo Qt6 (PySide6 C++) + SQLite — Zero Navegador</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Diferente de apps em Electron ou Tauri que usam Chromium/WebView, o pacote Desktop Nativo do NotaViva usa widgets C++ do Qt6, editor nativo <code className="font-mono">QTextDocument</code> e banco local <code className="font-mono">SQLite</code> em <code className="font-mono">~/.notaviva/vault.db</code>.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30">
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                    Pacote Completo + Script de Instalador Windows (.exe)
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                    Inclui <code className="font-mono">main.py</code>, <code className="font-mono">notaviva.spec</code>, <code className="font-mono">installer.iss</code> (Inno Setup) e scripts de build.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadDesktopBundle}
                  disabled={isBuildingDesktopZip}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>{isBuildingDesktopZip ? 'Gerando .zip...' : 'Baixar Pacote (.zip)'}</span>
                </button>
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                  Como compilar o executável e o instalador no seu computador
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Como o ambiente web na nuvem não compila binários <code className="font-mono">.exe</code> de Windows diretamente, basta extrair o ZIP no seu PC e rodar 1 comando:
                </p>
                <div className="rounded-lg bg-slate-900 text-slate-100 p-3.5 font-mono text-xs space-y-2 overflow-x-auto">
                  <div>
                    <span className="text-slate-400">Windows (gera NotaViva.exe + NotaViva-Setup-1.0.0.exe):</span>
                    <br />
                    <span>build_windows.bat</span>
                  </div>
                  <div className="pt-1 border-t border-slate-800">
                    <span className="text-slate-400">Linux / macOS (executar ou compilar binário nativo):</span>
                    <br />
                    <span>chmod +x build_linux_macos.sh && ./build_linux_macos.sh</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'selfhost' && (
            <div className="space-y-4">
              <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <Server className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Publicação no GitHub Pages + Cloud Firestore</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Este projeto já está configurado com fluxo automático em <code className="font-mono">.github/workflows/deploy-pages.yml</code> e integração completa com <strong>Firebase Auth + Cloud Firestore</strong>. Ao ativar o GitHub Pages, lembre-se apenas de adicionar <code className="font-mono">wacacio2020-crypto.github.io</code> em <em>Firebase Console → Authentication → Settings → Authorized domains</em> para o login Google funcionar em produção.
                </p>
              </div>

              <form onSubmit={handleSaveAndTestSync} className="space-y-3">
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  URL do Servidor de Sincronização (atual ou próprio)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="http://localhost:3000"
                    className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                  />
                  <button
                    type="submit"
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    {savedUrlNotice ? <Check className="w-3.5 h-3.5" /> : <RefreshCw className="w-3.5 h-3.5" />}
                    <span>Salvar e Sincronizar</span>
                  </button>
                </div>
                {syncStatusMsg && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">{syncStatusMsg}</p>
                )}
              </form>
            </div>
          )}

          {activeTab === 'backup' && (
            <div className="space-y-4">
              {/* Email Backup & 2x/Week Schedule */}
              <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                    <Mail className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Backup por E-mail (Agendamento 2x por semana)</span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={emailSchedule.enabled}
                      onChange={(e) =>
                        onUpdateEmailSchedule({ ...emailSchedule, enabled: e.target.checked })
                      }
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                    />
                    <span>Ativo</span>
                  </label>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Envie uma cópia completa das suas notas por e-mail quando quiser ou receba o aviso automático nos dias escolhidos para enviar em 1 clique.
                </p>

                <div className="space-y-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    E-mail de destino
                  </label>
                  <input
                    type="email"
                    value={emailSchedule.recipientEmail}
                    onChange={(e) =>
                      onUpdateEmailSchedule({
                        ...emailSchedule,
                        recipientEmail: e.target.value,
                      })
                    }
                    placeholder={userEmail || 'seuemail@gmail.com'}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Dias do lembrete semanal (padrão: Ter e Sex)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_LABELS.map(({ day, label }) => {
                      const active = emailSchedule.daysOfWeek.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => handleToggleScheduleDay(day)}
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                            active
                              ? 'bg-emerald-600 border-emerald-600 text-white'
                              : 'bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Último envio:{' '}
                    {emailSchedule.lastSentAt
                      ? formatFullDate(emailSchedule.lastSentAt)
                      : 'Nenhum envio registrado ainda'}
                  </span>
                  <button
                    type="button"
                    onClick={handleTriggerEmailBackupNow}
                    disabled={isSendingEmailBackup}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{isSendingEmailBackup ? 'Preparando...' : 'Enviar Backup por E-mail Agora'}</span>
                  </button>
                </div>

                {emailBackupFeedback && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">{emailBackupFeedback}</p>
                )}
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <Lock className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Backup Criptografado com Senha (AES-256)</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Gere um arquivo <code className="font-mono">.nvbackup</code> totalmente criptografado para salvar com segurança no Google Drive, pendrive ou e-mail.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="password"
                    value={backupPassword}
                    onChange={(e) => setBackupPassword(e.target.value)}
                    placeholder="Defina uma senha forte para o backup"
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                  />
                  <button
                    type="button"
                    disabled={isBuildingEncryptedBackup}
                    onClick={() => void handleExportEncryptedBackup()}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors shrink-0"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>{isBuildingEncryptedBackup ? 'Criptografando...' : 'Baixar Backup Seguro (.nvbackup)'}</span>
                  </button>
                </div>
                {encryptedExportFeedback && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">{encryptedExportFeedback}</p>
                )}
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <FolderArchive className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Backup Completo Portátil (JSON + Markdown)</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Baixe todas as suas {vault.notes.length} notas e {vault.notebooks.length} cadernos em um arquivo <code className="font-mono">.zip</code> contendo o cofre JSON e cada nota convertida em <code className="font-mono">.md</code>.
                </p>
                <button
                  type="button"
                  onClick={handleExportFullBackupZip}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 text-white text-xs font-semibold transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Baixar Backup Completo (.zip)</span>
                </button>
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                  <HardDrive className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Restaurar / Mesclar de um Backup (.nvbackup, .zip ou .json)</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Importe um backup criptografado <code className="font-mono">.nvbackup</code>, um pacote <code className="font-mono">.zip</code> ou <code className="font-mono">vault.json</code> para restaurar ou mesclar suas notas.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-900 text-xs font-semibold transition-colors"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Selecionar backup (.nvbackup / .zip / .json)</span>
                  </button>
                  {onImportTextFiles && (
                    <button
                      type="button"
                      onClick={() => textFilesInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-semibold transition-colors"
                    >
                      <Upload className="w-4 h-4" />
                      <span>Importar notas soltas (.txt / .md)</span>
                    </button>
                  )}
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".nvbackup,.zip,.json,application/zip,application/json"
                  onChange={handleImportBackupFile}
                  className="hidden"
                />
                {pendingEncryptedText && (
                  <form
                    onSubmit={handleDecryptAndRestoreBackup}
                    className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 space-y-2"
                  >
                    <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Senha do backup criptografado
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="password"
                        autoFocus
                        value={restorePassword}
                        onChange={(e) => setRestorePassword(e.target.value)}
                        placeholder="Digite a senha usada na exportação"
                        className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                      />
                      <button
                        type="submit"
                        disabled={isDecryptingBackup || !restorePassword.trim()}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                      >
                        {isDecryptingBackup ? 'Desbloqueando...' : 'Desbloquear e Restaurar'}
                      </button>
                    </div>
                  </form>
                )}
                {onImportTextFiles && (
                  <input
                    ref={textFilesInputRef}
                    type="file"
                    multiple
                    accept=".txt,.md,text/plain,text/markdown"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        const count = e.target.files.length;
                        onImportTextFiles(e.target.files);
                        setImportFeedback(`${count} arquivo(s) importado(s) como notas.`);
                      }
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                )}
                {importFeedback && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">{importFeedback}</p>
                )}
              </div>
            </div>
          )}

          {activeTab === 'import' && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Migre suas anotações diretamente de outros aplicativos preservando cadernos, checklists, cores, tags e tabelas.
              </p>

              {/* Universal Auto-Detect */}
              <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30 space-y-2.5">
                <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                  Importação Universal (Detecção Automática)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Selecione qualquer combinação de arquivos (<code className="font-mono">.json</code> do Google Keep ou NotaViva, <code className="font-mono">.txt</code> de conversa WhatsApp, <code className="font-mono">.enex</code>, <code className="font-mono">.zip</code>, <code className="font-mono">.md</code>, <code className="font-mono">.html</code> ou <code className="font-mono">.csv</code>) e o NotaViva identifica o formato sozinho.
                </p>
                <button
                  type="button"
                  disabled={isImportingExt}
                  onClick={() => universalInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isImportingExt ? 'Processando...' : 'Selecionar arquivos automaticamente'}</span>
                </button>
                <input
                  ref={universalInputRef}
                  type="file"
                  multiple
                  accept=".json,.txt,.md,.markdown,.html,.htm,.csv,.enex,.zip,application/json,application/zip,text/plain,text/markdown,text/html,text/csv"
                  className="hidden"
                  onChange={async (e) => {
                    const files = e.target.files;
                    if (!files || files.length === 0) return;
                    setIsImportingExt(true);
                    setExtImportFeedback(null);
                    try {
                      const imported = await parseUniversalImportFiles(files);
                      if (imported.notes.length === 0) {
                        setExtImportFeedback('Nenhuma nota compatível foi encontrada nos arquivos selecionados.');
                      } else {
                        onImportVault(imported);
                        setExtImportFeedback(
                          `Importação universal concluída: ${imported.notes.length} nota(s) adicionada(s)!`
                        );
                      }
                    } catch {
                      setExtImportFeedback('Não foi possível processar os arquivos selecionados.');
                    } finally {
                      setIsImportingExt(false);
                      e.target.value = '';
                    }
                  }}
                />
              </div>

              {/* Google Keep (.json / Takeout .zip) */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-2.5">
                <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                  1. Importar do Google Keep (.json ou Takeout .zip)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  No Google Takeout, exporte o Google Keep e selecione o <code className="font-mono">.zip</code> completo ou múltiplos arquivos <code className="font-mono">.json</code>. Preserva checklists, cores, etiquetas, fixadas e arquivo.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isImportingExt}
                    onClick={() => keepZipInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-emerald-500 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-semibold"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Takeout Keep (.zip)</span>
                  </button>
                  <button
                    type="button"
                    disabled={isImportingExt}
                    onClick={() => keepFilesInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold hover:border-emerald-500"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Notas Keep (.json / .html)</span>
                  </button>
                </div>
                <input
                  ref={keepZipInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setIsImportingExt(true);
                    setExtImportFeedback(null);
                    try {
                      const imported = await parseGoogleKeepTakeoutZip(file);
                      if (imported.notes.length === 0) {
                        setExtImportFeedback('Nenhuma nota do Google Keep encontrada no .zip.');
                      } else {
                        onImportVault(imported);
                        setExtImportFeedback(
                          `Google Keep importado: ${imported.notes.length} nota(s) adicionada(s)!`
                        );
                      }
                    } catch {
                      setExtImportFeedback('Falha ao ler pacote Takeout do Google Keep.');
                    } finally {
                      setIsImportingExt(false);
                    }
                  }}
                />
                <input
                  ref={keepFilesInputRef}
                  type="file"
                  multiple
                  accept=".json,.html,.htm,application/json,text/html"
                  className="hidden"
                  onChange={async (e) => {
                    const files = e.target.files ? Array.from(e.target.files) : [];
                    e.target.value = '';
                    if (files.length === 0) return;
                    setIsImportingExt(true);
                    setExtImportFeedback(null);
                    try {
                      const imported = await parseGoogleKeepFiles(files);
                      if (imported.notes.length === 0) {
                        setExtImportFeedback('Nenhuma nota válida do Google Keep foi encontrada.');
                      } else {
                        onImportVault(imported);
                        setExtImportFeedback(
                          `Google Keep importado: ${imported.notes.length} nota(s) adicionada(s)!`
                        );
                      }
                    } catch {
                      setExtImportFeedback('Falha ao ler arquivos do Google Keep.');
                    } finally {
                      setIsImportingExt(false);
                    }
                  }}
                />
              </div>

              {/* WhatsApp (.txt) */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-2.5">
                <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                  2. Importar conversa do WhatsApp (.txt)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  No WhatsApp, toque em <em>Exportar conversa → Sem mídia</em> e envie um ou mais arquivos <code className="font-mono">.txt</code>. Cada mensagem fica formatada com remetente, data e hora.
                </p>
                <button
                  type="button"
                  disabled={isImportingExt}
                  onClick={() => whatsappInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-emerald-500 text-xs font-semibold"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Selecionar conversa (.txt)</span>
                </button>
                <input
                  ref={whatsappInputRef}
                  type="file"
                  multiple
                  accept=".txt,text/plain"
                  className="hidden"
                  onChange={async (e) => {
                    const files = e.target.files ? Array.from(e.target.files) : [];
                    e.target.value = '';
                    if (files.length === 0) return;
                    setIsImportingExt(true);
                    setExtImportFeedback(null);
                    try {
                      const now = new Date().toISOString();
                      const nbId = `nb-wa-${crypto.randomUUID().slice(0, 8)}`;
                      const waNotes = await Promise.all(
                        files.slice(0, 50).map(async (file, idx) =>
                          parseWhatsAppChatText(await file.text(), file.name, nbId, idx * 10)
                        )
                      );
                      onImportVault({
                        notebooks: [
                          {
                            id: nbId,
                            name: 'Conversas WhatsApp',
                            color: '#16a34a',
                            icon: '💬',
                            isPinned: false,
                            createdAt: now,
                            updatedAt: now,
                          },
                        ],
                        notes: waNotes,
                        lastSyncedAt: now,
                      });
                      setExtImportFeedback(
                        `WhatsApp importado: ${waNotes.length} conversa(s) adicionada(s)!`
                      );
                    } catch {
                      setExtImportFeedback('Falha ao importar conversa do WhatsApp.');
                    } finally {
                      setIsImportingExt(false);
                    }
                  }}
                />
              </div>

              {/* Evernote (.enex) */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-2.5">
                <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                  3. Importar do Evernote (.enex)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  No Evernote, exporte um caderno como arquivo <code className="font-mono">.enex</code> e envie abaixo. Checklists e tags são preservados.
                </p>
                <button
                  type="button"
                  disabled={isImportingExt}
                  onClick={() => enexInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Selecionar arquivo .enex</span>
                </button>
                <input
                  ref={enexInputRef}
                  type="file"
                  accept=".enex,text/xml,application/xml"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setIsImportingExt(true);
                    setExtImportFeedback(null);
                    try {
                      const imported = await parseEvernoteEnexFile(file);
                      if (imported.notes.length === 0) {
                        setExtImportFeedback('Nenhuma nota encontrada dentro do arquivo .enex.');
                      } else {
                        onImportVault(imported);
                        setExtImportFeedback(
                          `Evernote importado: ${imported.notes.length} nota(s) adicionada(s)!`
                        );
                      }
                    } catch {
                      setExtImportFeedback('Falha ao ler arquivo .enex.');
                    } finally {
                      setIsImportingExt(false);
                    }
                  }}
                />
              </div>

              {/* Obsidian (.zip or .md) */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-2.5">
                <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                  4. Importar do Obsidian (.zip do cofre ou arquivos .md)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Compacte a pasta do seu cofre Obsidian em <code className="font-mono">.zip</code> para resolver automaticamente links internos <code className="font-mono">[[WikiLinks]]</code>, subpastas e tags YAML/hashtags.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isImportingExt}
                    onClick={() => obsidianZipInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-emerald-500 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-xs font-semibold"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Importar pacote Obsidian (.zip)</span>
                  </button>
                  {onImportTextFiles && (
                    <button
                      type="button"
                      disabled={isImportingExt}
                      onClick={() => textFilesInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-white dark:hover:bg-slate-900"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Arquivos .md avulsos</span>
                    </button>
                  )}
                </div>
                <input
                  ref={obsidianZipInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setIsImportingExt(true);
                    setExtImportFeedback(null);
                    try {
                      const imported = await parseMarkdownOrNotionZip(file, 'obsidian');
                      if (imported.notes.length === 0) {
                        setExtImportFeedback('Nenhum arquivo Markdown encontrado no .zip.');
                      } else {
                        onImportVault(imported);
                        setExtImportFeedback(
                          `Obsidian importado: ${imported.notes.length} nota(s) e ${imported.notebooks.length} caderno(s)!`
                        );
                      }
                    } catch {
                      setExtImportFeedback('Falha ao processar pacote Obsidian.');
                    } finally {
                      setIsImportingExt(false);
                    }
                  }}
                />
              </div>

              {/* Notion (.zip) */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 space-y-2.5">
                <h3 className="font-semibold text-slate-900 dark:text-white text-sm">
                  5. Importar do Notion (.zip Markdown & CSV)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  No Notion, use <em>Export → Markdown & CSV</em> e selecione o arquivo <code className="font-mono">.zip</code> gerado. Os sufixos hexadecimais de IDs são limpos e bancos <code className="font-mono">.csv</code> viram tabelas editáveis.
                </p>
                <button
                  type="button"
                  disabled={isImportingExt}
                  onClick={() => notionZipInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-emerald-500 text-xs font-semibold"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Importar exportação do Notion (.zip)</span>
                </button>
                <input
                  ref={notionZipInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setIsImportingExt(true);
                    setExtImportFeedback(null);
                    try {
                      const imported = await parseMarkdownOrNotionZip(file, 'notion');
                      if (imported.notes.length === 0) {
                        setExtImportFeedback('Nenhuma página compatível encontrada no .zip do Notion.');
                      } else {
                        onImportVault(imported);
                        setExtImportFeedback(
                          `Notion importado: ${imported.notes.length} nota(s) e ${imported.notebooks.length} caderno(s)!`
                        );
                      }
                    } catch {
                      setExtImportFeedback('Falha ao importar pacote do Notion.');
                    } finally {
                      setIsImportingExt(false);
                    }
                  }}
                />
              </div>

              {extImportFeedback && (
                <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {extImportFeedback}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
