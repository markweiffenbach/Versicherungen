// Zentrale App-Daten: Verträge und Dokumente (entschlüsselt nur im Speicher, solange die App entsperrt ist).
// Original-PDFs liegen getrennt, je Dokument verschlüsselt („file:<id>“), damit die Datenbank klein bleibt.
import { b64, decryptExchange, encryptExchange, unb64 } from '../core/exchange';
import { todayISO } from '../core/dates';
import { ingest, IngestResult, relinkCatalog } from '../core/ingest';
import { mergeData, MergeStats } from '../core/merge';
import { COLLECTIONS, Collection, Contract, InsDocument, InsuranceData, Rec, TermsDoc, alive, emptyData, isInsuranceData, uid } from '../core/model';
import { type ParsedDocument, parseDocument } from '../core/parse';
import { readTableFile } from '../core/table';
import type { Profile } from '../core/gaps';
import type { Trip } from '../core/trip';
import { type TableImportResult, importTable, overwrittenSince } from '../core/tableimport';
import { exportXlsx } from '../core/tableexport';
import { isContractOverview, parseContractOverview } from '../core/overview';
import { Vault } from '../shared/vault';
import { setPrivateTerms } from '../core/catalog';
import { type TermsPack, decodeTerms, encodeTerms } from '../core/termspack';

type Listener = () => void;
interface Prefs {
  exchangePassword?: string; lastExchange?: number; profile?: Profile; trip?: Trip;
  /** Zeitpunkt der letzten Sicherung (gesendete oder gespeicherte Austauschdatei) */
  lastBackup?: number;
  /** Erinnerung an die Sicherung nach so vielen Tagen (0 = aus) */
  backupDays?: number;
  /** Zeitpunkt des letzten Abgleichs mit der Excel-Datei (übernommen oder gesichert) */
  lastExcelSync?: number;
}
export const DEFAULT_BACKUP_DAYS = 30;

export class InsuranceStore {
  readonly vault = new Vault();
  data: InsuranceData | null = null;
  prefs: Prefs = {};
  /** Private Bedingungsdatei (gespeichert unter „terms-pack“). */
  termsPack: TermsPack | null = null;
  private pageTexts = new Map<string, string[]>();
  private listeners = new Set<Listener>();
  private saving: Promise<void> = Promise.resolve();

  subscribe(fn: Listener) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { for (const l of this.listeners) l(); }

  async load() {
    const d = await this.vault.getJSON<InsuranceData>('db');
    this.data = d && isInsuranceData(d) ? d : emptyData();
    this.prefs = (await this.vault.getJSON<Prefs>('prefs')) ?? {};
    await this.loadTermsPack();
    // Neue App-Version mit weiteren Bedingungen: bereits gespeicherte Verträge automatisch zuordnen
    if (relinkCatalog(this.data, todayISO()) > 0) await this.persist();
    this.emit();
  }

  unload() {
    this.data = null;
    this.prefs = {};
    this.pageTexts.clear();
    this.useTermsPack(null);
  }

  // ---------- Private Bedingungsdatei ----------

  private useTermsPack(p: TermsPack | null) { this.termsPack = p; setPrivateTerms(p); }

  private async loadTermsPack() {
    // Eine unlesbare Bedingungsdatei darf die Verträge nicht blockieren
    try {
      const raw = await this.vault.getJSON<string>('terms-pack');
      this.useTermsPack(raw ? decodeTerms(raw) : null);
    } catch (e) { console.error(e); this.useTermsPack(null); }
  }

  /** Speichert die Bedingungsdatei verschlüsselt (ersetzt eine vorhandene) und ordnet passende Verträge zu. */
  async saveTermsPack(pack: TermsPack): Promise<void> {
    if (!this.data) throw new Error('gesperrt');
    await this.vault.putJSON('terms-pack', encodeTerms(pack));
    this.useTermsPack(pack);
    relinkCatalog(this.data, todayISO());
    await this.persist();
    this.emit();
  }

  async removeTermsPack() {
    await this.vault.remove('terms-pack');
    this.useTermsPack(null);
    this.emit();
  }

  // ---------- Eigene Bedingungs-PDFs ----------

  get termsDocs(): TermsDoc[] { return this.data ? alive(this.data.terms) : []; }
  termsOf(contractId: string) { return this.termsDocs.filter((t) => t.contractId === contractId); }

  async addTermsDoc(contractId: string, name: string, pages: string[], bytes: Uint8Array): Promise<TermsDoc> {
    if (!this.data) throw new Error('gesperrt');
    const t: TermsDoc = { id: uid(), updatedAt: Date.now(), contractId, name, pages: pages.length, added: todayISO() };
    await this.vault.put('file:' + t.id, bytes);
    await this.vault.putJSON('pages:' + t.id, pages);
    this.put('terms', t);
    await this.persist();
    this.emit();
    return t;
  }

  /** Seitentexte eines Bedingungs-PDFs (bleiben bis zum Sperren im Speicher, damit die Suche flott ist). */
  async termsPages(id: string): Promise<string[]> {
    const have = this.pageTexts.get(id);
    if (have) return have;
    const pages = (await this.vault.getJSON<string[]>('pages:' + id)) ?? [];
    if (this.data) this.pageTexts.set(id, pages);
    return pages;
  }

  async removeTermsDoc(id: string) {
    if (!this.data) return;
    this.markDeleted('terms', id, Date.now());
    await this.dropFiles(id);
    await this.persist();
    this.emit();
  }

  private async dropFiles(id: string) {
    await this.vault.remove('file:' + id);
    await this.vault.remove('pages:' + id);
    this.pageTexts.delete(id);
  }

  private persist() {
    const snapshot = this.data;
    const prefs = this.prefs;
    this.saving = this.saving.then(async () => {
      if (!snapshot || !this.vault.isUnlocked) return;
      await this.vault.putJSON('db', snapshot);
      await this.vault.putJSON('prefs', prefs);
    }).catch((e) => { console.error(e); alert('Speichern fehlgeschlagen: ' + (e instanceof Error ? e.message : e)); });
    return this.saving;
  }

  get contracts(): Contract[] { return this.data ? alive(this.data.contracts) : []; }
  get documents(): InsDocument[] { return this.data ? alive(this.data.documents) : []; }
  contract(id: string | undefined) { return this.contracts.find((c) => c.id === id); }
  document(id: string | undefined) { return this.documents.find((d) => d.id === id); }
  docsOf(contractId: string) { return this.documents.filter((d) => d.contractId === contractId); }

  async updateContract(id: string, patch: Partial<Contract>) {
    if (!this.data) throw new Error('gesperrt');
    const i = this.data.contracts.findIndex((c) => c.id === id);
    if (i < 0) return;
    this.data.contracts[i] = { ...this.data.contracts[i], ...patch, id, updatedAt: Date.now() };
    await this.persist();
    this.emit();
  }

  /** Übernimmt ein ausgewertetes Dokument (legt ggf. den Vertrag an) und speichert das Original verschlüsselt. */
  async addDocument(parsed: ParsedDocument, text: string, file: { name?: string; pages?: number; bytes?: Uint8Array }): Promise<IngestResult> {
    if (!this.data) throw new Error('gesperrt');
    const r = ingest(this.data, parsed, text, { name: file.name, pages: file.pages, hasFile: !!file.bytes });
    this.put('contracts', r.contract);
    this.put('documents', r.document);
    if (file.bytes) await this.vault.put('file:' + r.document.id, file.bytes);
    await this.persist();
    this.emit();
    return r;
  }

  /**
   * Liest einen Text ein: Eine Vertragsübersicht wird in ihre Verträge zerlegt (je Vertrag ein Dokument),
   * alles andere ist ein Dokument für einen Vertrag. Das Original-PDF wird einmal gespeichert.
   */
  async addText(text: string, file: { name?: string; pages?: number; bytes?: Uint8Array }): Promise<IngestResult[]> {
    if (!this.data) throw new Error('gesperrt');
    const parts = isContractOverview(text) ? parseContractOverview(text, todayISO()) : [{ doc: parseDocument(text, todayISO()), text }];
    const results: IngestResult[] = [];
    for (const [i, part] of parts.entries()) {
      const r = ingest(this.data, part.doc, part.text, { name: file.name, pages: file.pages, hasFile: i === 0 && !!file.bytes });
      this.put('contracts', r.contract);
      this.put('documents', r.document);
      if (i === 0 && file.bytes) await this.vault.put('file:' + r.document.id, file.bytes);
      results.push(r);
    }
    await this.persist();
    this.emit();
    return results;
  }

  /** Tabelle (Excel/CSV) lesen und auswerten, ohne etwas zu ändern. */
  async planTable(bytes: Uint8Array): Promise<{ result: TableImportResult; overwritten: Contract[] }> {
    if (!this.data) throw new Error('gesperrt');
    const copy: InsuranceData = structuredClone(this.data);
    const result = importTable(copy, await readTableFile(bytes), todayISO());
    return { result, overwritten: overwrittenSince(this.data, result, this.prefs.lastExcelSync) };
  }

  /** Ausgewertete Tabelle übernehmen (nur neue und geänderte Verträge). */
  async applyTable(r: TableImportResult): Promise<void> {
    if (!this.data) throw new Error('gesperrt');
    for (const c of [...r.created, ...r.updated]) this.put('contracts', c);
    for (const d of r.documents) this.put('documents', d);
    this.prefs.lastExcelSync = Date.now();
    await this.persist();
    this.emit();
  }

  /** Vertrag ohne Dokument anlegen, z. B. eine Kreditkarte mit Versicherungspaket. */
  async addManualContract(productId: string, line: Contract['line'], fee?: number): Promise<Contract> {
    if (!this.data) throw new Error('gesperrt');
    const c: Contract = { id: uid(), updatedAt: Date.now(), number: 'ohne Nummer', line, catalogId: productId, fee };
    this.put('contracts', c);
    await this.persist();
    this.emit();
    return c;
  }

  async updateDocument(id: string, patch: Partial<InsDocument>) {
    const d = this.document(id);
    if (!d) return;
    this.put('documents', { ...d, ...patch, id, updatedAt: Date.now() });
    await this.persist();
    this.emit();
  }

  private put<T extends Rec>(c: Collection, rec: T) {
    const list = this.data![c] as unknown as T[];
    const i = list.findIndex((r) => r.id === rec.id);
    if (i >= 0) list[i] = rec; else list.push(rec);
  }

  private markDeleted(c: Collection, id: string, now: number) {
    const list = this.data![c] as Rec[];
    const i = list.findIndex((r) => r.id === id);
    // Nur ID und Löschvermerk behalten – die Inhalte werden entfernt
    if (i >= 0) list[i] = { id, updatedAt: now, deleted: true, ...('contractId' in list[i] ? { contractId: (list[i] as InsDocument).contractId } : {}) } as Rec;
  }

  async removeDocument(id: string) {
    if (!this.data) return;
    this.markDeleted('documents', id, Date.now());
    await this.vault.remove('file:' + id);
    await this.persist();
    this.emit();
  }

  async removeContract(id: string) {
    if (!this.data) return;
    const now = Date.now();
    for (const d of this.docsOf(id)) { this.markDeleted('documents', d.id, now); await this.vault.remove('file:' + d.id); }
    for (const t of this.termsOf(id)) { this.markDeleted('terms', t.id, now); await this.dropFiles(t.id); }
    this.markDeleted('contracts', id, now);
    await this.persist();
    this.emit();
  }

  file(id: string): Promise<Uint8Array | null> { return this.vault.get('file:' + id); }

  // ---------- Austausch ----------

  async exportExchange(password: string): Promise<string> {
    if (!this.data) throw new Error('gesperrt');
    const files: Record<string, string> = {};
    for (const d of this.documents) {
      if (!d.hasFile) continue;
      const f = await this.file(d.id);
      if (f) files[d.id] = b64(f);
    }
    const pages: Record<string, string[]> = {};
    for (const t of this.termsDocs) {
      const f = await this.file(t.id);
      if (f) files[t.id] = b64(f);
      pages[t.id] = await this.termsPages(t.id);
    }
    return encryptExchange({ data: this.data, files, pages, termsPack: this.termsPack ? encodeTerms(this.termsPack) : undefined }, password);
  }

  /** `terms`: Die private Bedingungsdatei des anderen Geräts war neuer und wurde übernommen; `termsFailed`: sie war nicht lesbar. */
  async importExchange(text: string, password: string): Promise<MergeStats & { terms: boolean; termsFailed: boolean }> {
    if (!this.data) throw new Error('gesperrt');
    const incoming = await decryptExchange(text, password);
    const { data, stats } = mergeData(this.data, incoming.data);
    for (const c of COLLECTIONS) for (const r of data[c] as Rec[]) if (r.deleted) await this.dropFiles(r.id);
    for (const [id, content] of Object.entries(incoming.files)) {
      const doc = [...alive(data.documents), ...alive(data.terms)].find((d) => d.id === id);
      if (doc && !(await this.file(id))) await this.vault.put('file:' + id, unb64(content));
    }
    for (const [id, pages] of Object.entries(incoming.pages ?? {})) {
      if (alive(data.terms).some((t) => t.id === id) && !(await this.termsPages(id)).length) {
        await this.vault.putJSON('pages:' + id, pages);
        this.pageTexts.delete(id);
      }
    }
    let terms = false, termsFailed = false;
    if (incoming.termsPack) {
      try {
        const pack = decodeTerms(incoming.termsPack);
        if (!this.termsPack || pack.created > this.termsPack.created) {
          await this.vault.putJSON('terms-pack', incoming.termsPack);
          this.useTermsPack(pack);
          terms = true;
        }
      } catch (e) { console.error(e); termsFailed = true; }
    }
    relinkCatalog(data, todayISO());
    this.data = data;
    this.prefs.lastExchange = Date.now();
    await this.persist();
    this.emit();
    return { ...stats, terms, termsFailed };
  }

  // ---------- Sicherung ----------

  get backupDays() { return this.prefs.backupDays ?? DEFAULT_BACKUP_DAYS; }

  /** Tage seit der letzten Sicherung (null = noch nie). */
  daysSinceBackup(now = Date.now()): number | null {
    return this.prefs.lastBackup ? Math.floor((now - this.prefs.lastBackup) / 86_400_000) : null;
  }

  /** Sicherung fällig? Nur wenn überhaupt Daten vorhanden sind und die Erinnerung eingeschaltet ist. */
  backupDue(now = Date.now()): boolean {
    if (!this.backupDays || !this.data) return false;
    if (!this.contracts.length && !this.documents.length) return false;
    const d = this.daysSinceBackup(now);
    return d === null || d >= this.backupDays;
  }

  /** Excel-Datei im Aufbau der Import-Tabelle (synchron, damit das Teilen-Menü noch im Tipp öffnet). */
  exportExcel(): Uint8Array {
    if (!this.data) throw new Error('gesperrt');
    return exportXlsx(this.data, todayISO());
  }
  async markExcelSynced() { this.prefs.lastExcelSync = Date.now(); await this.persist(); this.emit(); }

  async markBackedUp() { this.prefs.lastBackup = Date.now(); await this.persist(); this.emit(); }

  async setPrefs(patch: Partial<Prefs>) { Object.assign(this.prefs, patch); await this.persist(); }
  async rememberExchangePassword(pw: string | undefined) { this.prefs.exchangePassword = pw; await this.persist(); }

  async wipe() {
    this.unload();
    await this.vault.wipe();
    this.emit();
  }
}

export const store = new InsuranceStore();
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
