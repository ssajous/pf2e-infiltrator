import { infiltratorApi } from '../api/api';
import { localize } from '../foundry/i18n';

type JournalEntry = foundry.documents.JournalEntry;

/**
 * A button in the Journal sidebar's header, beside Create Entry, that makes a new design journal from the starter
 * design and opens it. GMs only. The design editor adds its own "New design" action elsewhere.
 */
export function registerStarterDesignButton(): void {
    Hooks.on('renderJournalDirectory', (_app, element) => {
        if (!game.user.isGM) return;
        const actions = element.querySelector('.header-actions');
        if (!actions || actions.querySelector('[data-pf2e-infiltrator-starter]')) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.pf2eInfiltratorStarter = '';
        button.innerHTML = `<i class="fa-solid fa-user-secret" inert></i> <span></span>`;
        button.querySelector('span')!.textContent = localize('Starter.Button');
        button.addEventListener('click', () => void createAndOpen());
        actions.append(button);
    });
}

async function createAndOpen(): Promise<void> {
    try {
        const { journalId } = await infiltratorApi().createStarterDesign();
        const entry: JournalEntry | undefined = game.journal.get(journalId);
        void entry?.sheet.render({ force: true });
    } catch (error) {
        console.error(error);
        ui.notifications.error(error instanceof Error ? error.message : localize('Starter.Failed'));
    }
}
