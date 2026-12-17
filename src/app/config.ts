// Kennungen dieser App für die gemeinsamen Bausteine (src/shared/). Nie ändern: Daten, Schlüssel
// und ältere Austauschdateien hängen daran.
import type { AppConfig } from '../shared/app';

export const APP: AppConfig = {
  db: 'versicherungen',
  name: 'Versicherungen',
  passkeyInfo: 'versicherungen-passkey',
  exchange: { format: 'versicherungen-austausch', label: 'der Versicherungs-App' },
};
