// Alle bekannten Bedingungen. Sie stehen nicht im Programmcode, sondern kommen aus der privaten Bedingungsdatei und
// liegen nur im Speicher, solange die App entsperrt ist (src/app/store.ts setzt und leert sie).
import { TOPICS, type Topic } from './topics';
import type { Product, Publisher } from './types';

export interface PrivateTerms { products: Product[]; publishers: Publisher[]; topicAdvice: Record<string, string> }

let own: PrivateTerms | null = null;

export function setPrivateTerms(t: PrivateTerms | null) { own = t; }

export const products = (): Product[] => own?.products ?? [];
export const publishers = (): Publisher[] => own?.publishers ?? [];

/** Sucht eine Tarifstufe im Text: die Namen der bekannten Produkte (auch „AktivPlus“ als „Aktiv Plus“) und die üblichen Wörter. */
export function findVariant(text: string, usual: string): string | undefined {
  const names = products().flatMap((p) => p.variants.map((v) => v.name)).sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[- ]/g, '[- ]?').replace(/([a-zäöüß])(?=[A-ZÄÖÜ])/g, '$1[- ]?'));
  return new RegExp(`\\b(${[...names, usual].join('|')})\\b`, 'i').exec(text)?.[1];
}

const withAdvice = (t: Topic): Topic => (own?.topicAdvice[t.id] ? { ...t, advice: own.topicAdvice[t.id] } : t);
export const topics = (): Topic[] => TOPICS.map(withAdvice);
export function topicById(id: string): Topic | undefined {
  const t = TOPICS.find((x) => x.id === id);
  return t && withAdvice(t);
}
