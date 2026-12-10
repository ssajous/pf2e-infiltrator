import { langKey } from '../foundry/i18n';
import { isRunJournal } from '../foundry/run-store';
import { openGmView } from './gm-view/gm-view';

/** A header control on a run journal that opens its GM view (`client/applications/api/application.mjs:760`). */
export function registerRunJournalControls(): void {
    Hooks.on('getHeaderControlsJournalEntrySheet', (app, controls) => {
        const entry = app.document;
        if (!game.user.isGM || !isRunJournal(entry)) return;
        controls.push({
            action: 'pf2eInfiltratorOpenGmView',
            icon: 'fa-solid fa-user-secret',
            label: langKey('GmView.Open'),
            onClick: () => openGmView(entry),
        });
    });
}
