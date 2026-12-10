import { infiltratorApi } from '../api/api';
import { localize } from '../foundry/i18n';
import { newDesign } from './editor/new-design';
import { openSubsystemsImport } from './subsystems-import/dialog';

type JournalEntry = foundry.documents.JournalEntry;

/** A button the module adds to the Journal sidebar's header: its marker attribute, icon, label key and action. */
interface HeaderButton {
    marker: string;
    icon: string;
    label: string;
    run: () => void | Promise<void>;
}

/**
 * The module's buttons beside Create Entry, GMs only: a blank design opened in the editor, a new design from the
 * starter, and an import from PF2e Subsystems.
 */
const BUTTONS: HeaderButton[] = [
    { marker: 'pf2eInfiltratorNewDesign', icon: 'fa-file-circle-plus', label: 'Editor.Ui.NewDesign', run: newDesign },
    { marker: 'pf2eInfiltratorStarter', icon: 'fa-user-secret', label: 'Starter.Button', run: createAndOpenStarter },
    {
        marker: 'pf2eInfiltratorSubsystemsImport',
        icon: 'fa-file-import',
        label: 'Import.Button',
        run: openSubsystemsImport,
    },
];

/** The attribute name a dataset key becomes, to find a button already added. */
const attributeOf = (marker: string) => `data-${marker.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`;

export function registerJournalDirectoryButtons(): void {
    Hooks.on('renderJournalDirectory', (_app, element) => {
        if (!game.user.isGM) return;
        const actions = element.querySelector('.header-actions');
        if (!actions) return;
        for (const { marker, icon, label, run } of BUTTONS) {
            // The sidebar re-renders often; each button is added once.
            if (actions.querySelector(`[${attributeOf(marker)}]`)) continue;
            const button = document.createElement('button');
            button.type = 'button';
            button.dataset[marker] = '';
            button.innerHTML = `<i class="fa-solid ${icon}" inert></i> <span></span>`;
            button.querySelector('span')!.textContent = localize(label);
            button.addEventListener('click', () => void run());
            actions.append(button);
        }
    });
}

async function createAndOpenStarter(): Promise<void> {
    try {
        const { journalId } = await infiltratorApi().createStarterDesign();
        const entry: JournalEntry | undefined = game.journal.get(journalId);
        void entry?.sheet.render({ force: true });
    } catch (error) {
        console.error(error);
        ui.notifications.error(error instanceof Error ? error.message : localize('Starter.Failed'));
    }
}
