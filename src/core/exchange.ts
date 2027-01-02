// Austauschdatei zwischen zwei iPhones (z. B. per AirDrop): alle Verträge und Dokumente samt Original-PDFs,
// verschlüsselt mit dem Austausch-Passwort. Die Verschlüsselung steckt im gemeinsamen Baustein src/shared/sealed.ts.
import { ExchangeError, EXCHANGE_ROUNDS, b64, openJSON, sealJSON, unb64 } from '../shared/sealed';
import { InsuranceData, isInsuranceData } from './model';

export { ExchangeError, b64, unb64 };

/** Inhalt der Austauschdatei: alle Datensätze und die Original-PDFs (Base64, je Dokument-ID). */
export interface ExchangePayload {
  data: InsuranceData;
  files: Record<string, string>;
  /** Seitentexte der eigenen Bedingungs-PDFs (je ID). */
  pages?: Record<string, string[]>;
  /** Private Bedingungsdatei (Text, siehe termspack.ts). */
  termsPack?: string;
}

export function encryptExchange(payload: ExchangePayload, password: string, rounds = EXCHANGE_ROUNDS): Promise<string> {
  return sealJSON(payload, password, rounds);
}

export async function decryptExchange(text: string, password: string): Promise<ExchangePayload> {
  const payload = await openJSON(text, password) as ExchangePayload;
  if (!isInsuranceData(payload?.data) || typeof payload.files !== 'object') throw new ExchangeError('format');
  return payload;
}
