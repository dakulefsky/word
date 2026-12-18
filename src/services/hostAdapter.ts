import type {
  BackupSnapshot,
  OpenFileResult,
  PageSize,
  PersistedWorkspace,
  RecoveryJournal,
  SaveFileResult,
  OtzariaBridgeInfo,
  OtzariaSelectionPayload,
} from '../types/ktav';

const DB_NAME = 'ktav_word_processor_db';
const DB_VERSION = 1;
const STORE_KV = 'kv';
const STORE_BACKUPS = 'backups';
const MAX_BACKUPS = 40;
const MAX_IMPORT_BYTES = 100 * 1024 * 1024;
const SUPPORTED_IMPORT_EXTENSIONS = new Set(['docx', 'ktav', 'html', 'htm', 'txt']);

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (cachedDbPromise) return cachedDbPromise;
  cachedDbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
      if (!db.objectStoreNames.contains(STORE_BACKUPS)) {
        const store = db.createObjectStore(STORE_BACKUPS, { keyPath: 'id' });
        store.createIndex('savedAt', 'savedAt');
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => {
        cachedDbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        cachedDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedDbPromise = null;
      reject(req.error);
    };
  });
  return cachedDbPromise;
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readonly');
    const req = tx.objectStore(STORE_KV).get(key);
    req.onsuccess = () => resolve((req.result as T) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export class WorkspaceConflict extends Error {}

// Each tab owns the revision it actually loaded. Read both keys together so
// another tab cannot commit between reading the documents and their revision.
let loadedRevision: number | undefined;

async function loadBrowserWorkspace(): Promise<PersistedWorkspace | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readonly');
    const store = tx.objectStore(STORE_KV);
    const workspace = store.get('workspace');
    const revision = store.get('revision');
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => {
      loadedRevision = revision.result ?? 0;
      resolve(workspace.result ?? null);
    };
  });
}

async function commitBrowserChanges(write: (store: IDBObjectStore) => void): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readwrite');
    const store = tx.objectStore(STORE_KV);
    const revision = store.get('revision');
    tx.onabort = () => reject(tx.error);
    revision.onsuccess = () => {
      const current = revision.result ?? 0;
      if (current !== loadedRevision) {
        reject(new WorkspaceConflict('Another tab saved this workspace.'));
        tx.abort();
        return;
      }
      try {
        write(store);
        store.put(current + 1, 'revision');
        tx.oncomplete = () => {
          loadedRevision = current + 1;
          resolve();
        };
      } catch (error) {
        reject(error);
        tx.abort();
      }
    };
  });
}

async function idbGetAllBackups(): Promise<BackupSnapshot[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BACKUPS, 'readonly');
    const req = tx.objectStore(STORE_BACKUPS).getAll();
    req.onsuccess = () => {
      const list = (req.result as BackupSnapshot[]) || [];
      list.sort((a, b) => b.savedAt - a.savedAt);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

async function idbSaveBackup(snapshot: BackupSnapshot): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_BACKUPS, 'readwrite');
    tx.objectStore(STORE_BACKUPS).put(snapshot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  // Enforce rolling retention cap
  const all = await idbGetAllBackups();
  if (all.length > MAX_BACKUPS) {
    const excess = all.slice(MAX_BACKUPS);
    const db2 = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db2.transaction(STORE_BACKUPS, 'readwrite');
      const store = tx.objectStore(STORE_BACKUPS);
      excess.forEach((b) => store.delete(b.id));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}

async function idbDeleteBackup(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_BACKUPS, 'readwrite');
    tx.objectStore(STORE_BACKUPS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx + 1).toLowerCase() : '';
}

function getMimeForFormat(format: 'docx' | 'ktav' | 'html' | 'txt' | 'pdf'): string {
  switch (format) {
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'ktav':
      return 'application/json';
    case 'html':
      return 'text/html;charset=utf-8';
    case 'txt':
      return 'text/plain;charset=utf-8';
    case 'pdf':
      return 'application/pdf';
  }
}

function sanitizeFilename(name: string): string {
  return (name || 'Untitled')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .trim()
    .slice(0, 120) || 'Untitled';
}

function triggerBrowserDownload(bytes: Uint8Array, fileName: string, mime: string): void {
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const blob = new Blob([buffer], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Unified standalone storage & OS bridge.
 * Uses Electron secure IPC when running on Windows desktop,
 * and IndexedDB + File System Access API in the browser preview.
 * Zero Otzaria dependencies.
 */
export const KtavHost = {
  isElectron(): boolean {
    return typeof window !== 'undefined' && Boolean(window.ktavElectron?.isElectron);
  },

  getRuntimeLabel(): string {
    if (this.isElectron()) {
      return `Windows Desktop · v${window.ktavElectron?.appVersion || 'unknown'}`;
    }
    return 'Standalone Offline Mode';
  },

  async loadWorkspace(): Promise<PersistedWorkspace | null> {
    if (window.ktavElectron) {
      return window.ktavElectron.loadWorkspace();
    }
    return loadBrowserWorkspace();
  },

  async saveWorkspace(data: PersistedWorkspace): Promise<void> {
    if (window.ktavElectron) {
      await window.ktavElectron.saveWorkspace(data);
      return;
    }
    await commitBrowserChanges((store) => {
      store.put(data, 'workspace');
      store.put({
        cleanShutdown: false,
        timestamp: data.savedAt ?? Date.now(),
        activeDocId: data.activeDocId,
        documents: data.documents,
      } satisfies RecoveryJournal, 'recovery');
    });
  },

  async loadBackups(): Promise<BackupSnapshot[]> {
    if (window.ktavElectron) {
      return window.ktavElectron.loadBackups();
    }
    return idbGetAllBackups();
  },

  async saveBackup(snapshot: BackupSnapshot): Promise<void> {
    if (window.ktavElectron) {
      await window.ktavElectron.saveBackup(snapshot);
      return;
    }
    await idbSaveBackup(snapshot);
  },

  async deleteBackup(id: string): Promise<void> {
    if (window.ktavElectron) {
      await window.ktavElectron.deleteBackup(id);
      return;
    }
    await idbDeleteBackup(id);
  },

  async readRecovery(): Promise<RecoveryJournal | null> {
    if (window.ktavElectron) {
      return window.ktavElectron.readRecovery();
    }
    return idbGet<RecoveryJournal>('recovery');
  },

  async writeRecovery(journal: RecoveryJournal): Promise<void> {
    if (window.ktavElectron) {
      await window.ktavElectron.writeRecovery(journal);
      return;
    }
    await commitBrowserChanges((store) => store.put(journal, 'recovery'));
  },

  async clearRecovery(): Promise<void> {
    if (window.ktavElectron) {
      await window.ktavElectron.clearRecovery();
      return;
    }
    await commitBrowserChanges((store) => store.delete('recovery'));
  },

  async openFile(): Promise<OpenFileResult> {
    if (window.ktavElectron) {
      return window.ktavElectron.openFileDialog();
    }

    // Standard browser file picker (works reliably inside iframes & desktop browsers)
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.docx,.ktav,.html,.htm,.txt';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) {
          resolve({ canceled: true });
          return;
        }
        try {
          const extension = getExtension(file.name);
          if (!SUPPORTED_IMPORT_EXTENSIONS.has(extension)) throw new Error('Unsupported document type.');
          if (file.size > MAX_IMPORT_BYTES) throw new Error('The selected document exceeds Ktav’s 100 MB import limit.');
          const buf = await file.arrayBuffer();
          const data = new Uint8Array(buf);
          const text =
            extension === 'docx' ? undefined : new TextDecoder('utf-8').decode(data);
          resolve({
            canceled: false,
            fileName: file.name,
            filePath: null,
            extension,
            data,
            text,
          });
        } catch (error) {
          reject(error);
        }
      };
      input.oncancel = () => resolve({ canceled: true });
      input.click();
    });
  },

  async readDroppedFile(file: File): Promise<OpenFileResult> {
    const extension = getExtension(file.name);
    if (!SUPPORTED_IMPORT_EXTENSIONS.has(extension)) {
      throw new Error('Unsupported file type. Drop a DOCX, Ktav, HTML, or TXT document.');
    }
    if (file.size > MAX_IMPORT_BYTES) {
      throw new Error('The selected document exceeds Ktav’s 100 MB import limit.');
    }
    const buf = await file.arrayBuffer();
    const data = new Uint8Array(buf);
    const text =
      extension === 'docx' ? undefined : new TextDecoder('utf-8').decode(data);
    return {
      canceled: false,
      fileName: file.name,
      filePath: null,
      extension,
      data,
      text,
    };
  },

  async saveFile(opts: {
    defaultName: string;
    format: 'docx' | 'ktav' | 'html' | 'txt' | 'pdf';
    data: Uint8Array;
    existingPath?: string | null;
    forceDialog?: boolean;
  }): Promise<SaveFileResult> {
    const safeBase = sanitizeFilename(opts.defaultName);
    const fileName = safeBase.toLowerCase().endsWith('.' + opts.format)
      ? safeBase
      : `${safeBase}.${opts.format}`;

    if (window.ktavElectron) {
      return window.ktavElectron.saveFileDialog({
        defaultName: fileName,
        format: opts.format,
        data: opts.data,
        existingPath: opts.forceDialog ? null : opts.existingPath,
      });
    }

    const mime = getMimeForFormat(opts.format);
    triggerBrowserDownload(opts.data, fileName, mime);
    return { canceled: false, fileName, filePath: null };
  },

  async printDocument(): Promise<void> {
    if (window.ktavElectron) {
      await window.ktavElectron.printDocument();
      return;
    }
    window.print();
  },

  async printToPdf(pageSize: PageSize): Promise<Uint8Array> {
    if (!window.ktavElectron) {
      throw new Error('PDF file export is available in the installed Ktav desktop app.');
    }
    return window.ktavElectron.printToPdf({ pageSize });
  },

  async openKitveiHakodesh(): Promise<string> {
    if (!window.ktavElectron) {
      throw new Error('Kitvei Hakodesh is available in the installed Ktav desktop app.');
    }
    return window.ktavElectron.openKitveiHakodesh();
  },

  async openOtzariaReference(reference: string): Promise<boolean> {
    if (window.ktavElectron) return window.ktavElectron.openOtzariaReference(reference);
    return false;
  },

  async getOtzariaBridgeInfo(): Promise<OtzariaBridgeInfo> {
    if (window.ktavElectron) return window.ktavElectron.getOtzariaBridgeInfo();
    return { available: false, port: 43127, paired: false, pairingCode: null };
  },

  async resetOtzariaBridge(): Promise<OtzariaBridgeInfo> {
    if (window.ktavElectron) return window.ktavElectron.resetOtzariaBridge();
    return { available: false, port: 43127, paired: false, pairingCode: null };
  },

  onOtzariaSelection(callback: (selection: OtzariaSelectionPayload) => void): () => void {
    if (window.ktavElectron) return window.ktavElectron.onOtzariaSelection(callback);
    return () => {};
  },

};
