// Lücken-Check: Was fehlt – je nach Lebenslage –, was ist im eigenen Tarif nicht versichert, und reichen die Summen?
// Bewusst als Hinweis formuliert: Ob sich eine Versicherung lohnt, hängt von der persönlichen Lage ab.
import { LINES, activeModules, benefitCovered, contractProduct, coverageByTopic } from './catalog';
import { euro } from './facts';
import type { Contract, InsDocument, LineId } from './model';

export interface Profile {
  /** Wohnsituation */
  home?: 'miete' | 'wohnung' | 'haus';
  car?: boolean;
  animal?: 'keins' | 'katze' | 'hund' | 'pferd';
  working?: boolean;
  /** Hängt jemand finanziell von Ihnen ab, oder läuft ein Kredit (z. B. Immobilie)? */
  dependants?: boolean;
  travel?: boolean;
}

export type GapLevel = 'wichtig' | 'pruefen' | 'ok';
export interface Gap { level: GapLevel; title: string; text: string; contract?: Contract }

const amountOf = (s: string | undefined): number | undefined => {
  if (!s) return undefined;
  const m = /(\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?)\s*(Mio\.?)?/i.exec(s);
  if (!m) return undefined;
  const n = Number(m[1].replace(/\./g, '').replace(',', '.'));
  return m[2] ? n * 1_000_000 : n;
};

export function findGaps(contracts: Contract[], docsOf: (id: string) => InsDocument[], pr: Profile): Gap[] {
  const out: Gap[] = [];
  const has = (l: LineId) => contracts.some((c) => c.line === l);

  // 1. Sparten nach Lebenslage
  if (!has('haftpflicht')) out.push({ level: 'wichtig', title: 'Keine Privathaftpflicht', text: 'Die wichtigste Versicherung überhaupt: Wer anderen einen Schaden zufügt, haftet unbegrenzt – bei Personenschäden schnell mit Millionen. Kostet meist unter 100 € im Jahr.' });
  if (!has('hausrat')) out.push({ level: 'pruefen', title: 'Keine Hausratversicherung', text: 'Lohnt sich, wenn Sie Ihre Einrichtung nach einem Brand, Wasserschaden oder Einbruch nicht ohne Weiteres selbst ersetzen könnten.' });
  if (pr.home === 'haus' && !has('wohngebaeude')) out.push({ level: 'wichtig', title: 'Keine Wohngebäudeversicherung in der App', text: 'Für ein eigenes Haus unverzichtbar (Feuer, Leitungswasser, Sturm; am besten mit Elementar). Falls vorhanden: Dokument hinzufügen.' });
  if (pr.home === 'wohnung' && !has('wohngebaeude')) out.push({ level: 'ok', title: 'Wohngebäude über die Eigentümergemeinschaft', text: 'Bei einer Eigentumswohnung versichert die Gemeinschaft das Gebäude. Prüfen Sie, ob Elementarschäden eingeschlossen sind.' });
  if (pr.car && !has('kfz')) out.push({ level: 'pruefen', title: 'Kfz-Versicherung nicht in der App', text: 'Die Kfz-Haftpflicht ist Pflicht und sicher vorhanden – als Dokument hinzugefügt erscheinen auch ihre Fristen (Kündigung meist bis 30.11.) und der Schutzbrief im Vergleich.' });
  if ((pr.animal === 'hund' || pr.animal === 'pferd') && !has('tier')) out.push({ level: 'wichtig', title: `Keine Tierhalter-Haftpflicht (${pr.animal === 'hund' ? 'Hund' : 'Pferd'})`, text: 'Schäden durch Hunde und Pferde zahlt die Privathaftpflicht nicht. In mehreren Bundesländern ist die Hundehaftpflicht Pflicht.' });
  if (pr.animal === 'katze') out.push({ level: 'ok', title: 'Katze über die Privathaftpflicht', text: 'Schäden durch Katzen und andere zahme Kleintiere sind in der Privathaftpflicht mitversichert.' });
  if (pr.working && !has('bu')) out.push({ level: 'wichtig', title: 'Keine Berufsunfähigkeitsversicherung in der App', text: 'Solange Sie vom Arbeitseinkommen leben, ist die Absicherung der Arbeitskraft eine der wichtigsten Versicherungen. Die gesetzliche Erwerbsminderungsrente reicht selten. Falls vorhanden (auch über den Arbeitgeber): Dokument hinzufügen.' });
  if (pr.dependants && !has('leben')) out.push({ level: 'wichtig', title: 'Keine Risikolebensversicherung in der App', text: 'Wenn Partner oder Kinder finanziell von Ihnen abhängen oder ein Kredit läuft, sichert sie die Hinterbliebenen ab.' });
  if (!has('rechtsschutz')) out.push({ level: 'pruefen', title: 'Keine Rechtsschutzversicherung', text: 'Sinnvoll vor allem für Arbeits-, Miet- und Verkehrsrecht. Kein Muss, wenn Sie Prozesskosten notfalls selbst tragen können.' });

  // 2. Reisen
  const cov = coverageByTopic(contracts, docsOf);
  const abroad = cov.find((t) => t.topic.id === 'auslandskranken');
  if (pr.travel !== false) {
    if (!abroad?.contracts && !has('reise') && !has('kranken')) out.push({ level: 'wichtig', title: 'Kein Auslandskrankenschutz', text: 'Eine Auslandsreise-Krankenversicherung kostet nur wenige Euro im Jahr und zahlt Behandlung und Rücktransport – außerhalb Europas zahlt die gesetzliche Krankenversicherung nichts.' });
    if (contracts.some((c) => c.catalogId === 'mlp-platinum')) out.push({ level: 'pruefen', title: 'Reisen über 42 Tage', text: 'Die MLP-Karte schützt nur die ersten 42 Tage einer Reise. Für längere Reisen (z. B. lange Kreuzfahrten) eine eigene Langzeit-Reisekrankenversicherung abschließen.' });
    if (contracts.some((c) => c.catalogId === 'amex-platinum')) out.push({ level: 'pruefen', title: 'Amex-Reiseschutz nur bei Zahlung mit der Karte', text: 'Krankheit, Storno, Gepäck und Mietwagen der Amex gelten nur für Reisen, die mit der Platinum Card bezahlt wurden – und nur nachrangig.' });
  }

  // 3. Im eigenen Vertrag nicht versichert
  for (const c of contracts) {
    const p = contractProduct(c);
    if (!p) continue;
    const modules = activeModules(p, docsOf(c.id));
    for (const m of p.modules) {
      if (modules.includes(m.id) || m.id === 'hr') continue;
      out.push({ level: 'pruefen', contract: c, title: `${m.name} nicht im Vertrag`, text: `${m.summary} Lohnt sich, wenn Ihnen dieses Risiko wichtig ist – meist als günstiger Zusatzbaustein.` });
    }
    if (c.variant && p.variants.length > 1) {
      const missing = p.benefits.filter((b) => !b.modules?.length && benefitCovered(p, b, c.variant, modules) === 'nein');
      if (missing.length) {
        const better = p.variants[p.variants.length - 1];
        const stufe = p.variants.find((v) => v.id === c.variant)?.name ?? c.variant;
        const names = missing.map((b) => b.title);
        const list = names.length > 2 ? `${names.slice(0, 2).join(', ')} und ${names.length - 2} weitere` : names.join(' und ');
        out.push({ level: 'pruefen', contract: c, title: `${LINES[p.line].name}, Stufe „${stufe}“: nicht versichert sind ${list}`, text: `${missing.map((b) => b.title).join(', ')}. Diese Leistungen gibt es erst in einer höheren Stufe (z. B. ${better.name}).` });
      }
    }

    // 4. Summen
    if (c.line === 'haftpflicht') {
      const sum = amountOf(c.facts?.find((f) => f.label === 'Deckungssumme')?.value) ?? (c.variant === 'basis' ? 5_000_000 : undefined);
      if (sum !== undefined && sum < 10_000_000) out.push({ level: 'wichtig', contract: c, title: `Deckungssumme nur ${euro(sum)}`, text: 'Empfohlen sind mindestens 10 Mio. € pauschal – schwere Personenschäden können teurer werden.' });
      else if (sum !== undefined) out.push({ level: 'ok', contract: c, title: `Deckungssumme ${euro(sum)}`, text: 'Mehr als die empfohlenen 10 Mio. €.' });
    }
    if (c.line === 'hausrat') {
      const sum = amountOf(c.facts?.find((f) => f.label === 'Versicherungssumme')?.value);
      const area = amountOf(c.facts?.find((f) => f.label === 'Wohnfläche')?.value);
      if (sum && area) {
        const per = Math.round(sum / area);
        out.push(per >= 650
          ? { level: 'ok', contract: c, title: `Versicherungssumme ${euro(sum)} (${euro(per)} je m²)`, text: 'Übliche Faustregel: mindestens 650 € je m². Stimmt die Wohnfläche im Vertrag, verzichtet der Versicherer ohnehin auf eine Kürzung wegen Unterversicherung. Nach einem Umzug die neue Fläche melden.' }
          : { level: 'wichtig', contract: c, title: `Mögliche Unterversicherung (${euro(per)} je m²)`, text: 'Faustregel: mindestens 650 € je m². Liegt der Wert Ihrer Einrichtung höher als die Versicherungssumme, wird im Schadenfall gekürzt. Wohnfläche und Summe prüfen.' });
      }
    }
  }
  const order: Record<GapLevel, number> = { wichtig: 0, pruefen: 1, ok: 2 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

export const PROFILE_QUESTIONS = [
  { key: 'home', label: 'Wohnen', options: [['miete', 'zur Miete'], ['wohnung', 'Eigentumswohnung'], ['haus', 'eigenes Haus']] },
  { key: 'car', label: 'Eigenes Auto', options: [['ja', 'ja'], ['nein', 'nein']] },
  { key: 'animal', label: 'Haustier', options: [['keins', 'keins'], ['katze', 'Katze/Kleintier'], ['hund', 'Hund'], ['pferd', 'Pferd']] },
  { key: 'working', label: 'Berufstätig', options: [['ja', 'ja'], ['nein', 'nein / in Rente']] },
  { key: 'dependants', label: 'Hängt jemand finanziell von Ihnen ab oder läuft ein Kredit?', options: [['ja', 'ja'], ['nein', 'nein']] },
  { key: 'travel', label: 'Reisen ins Ausland', options: [['ja', 'ja'], ['nein', 'selten/nie']] },
] as const;
