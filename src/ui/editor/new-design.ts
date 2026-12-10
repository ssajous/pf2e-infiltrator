import { createDesign } from '../../foundry/design-edits';
import { localize } from '../../foundry/i18n';
import { askText } from './dialogs';

const NEW_DESIGN = 'Editor.Ui.NewDesign';
const BUTTON_CLASS = 'pf2e-infiltrator-new-design';

/** Asks for a name, creates a blank design journal with it, and opens its design in edit mode. */
async function newDesign(): Promise<void> {
    const name = await askText({
        title: localize(`${NEW_DESIGN}.Title`),
        label: localize('Editor.Ui.Name.Label'),
        value: localize(`${NEW_DESIGN}.Default`),
    });
    if (name === undefined) return;
    const page = await createDesign(name);
    // A page's own sheet is its edit mode (`journal-entry-page-sheet.mjs`, `mode: "edit"`).
    if (page) await page.sheet.render({ force: true });
}

function newDesignButton(): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = BUTTON_CLASS;
    const icon = document.createElement('i');
    icon.className = 'fa-solid fa-user-secret';
    icon.inert = true;
    const label = document.createElement('span');
    label.textContent = localize(`${NEW_DESIGN}.Button`);
    button.append(icon, label);
    button.addEventListener('click', () => void newDesign());
    return button;
}

/**
 * A "New design" button beside core's create buttons in the Journal sidebar, for GMs. The hook runs after every
 * render of the directory (`client/applications/api/application.mjs`, `render` hook of `_onRender`), and a render of
 * its header replaces the header's buttons, so the button is put back whenever it is missing
 * (`templates/sidebar/directory/header.hbs`, `.header-actions`).
 */
export function registerNewDesign(): void {
    Hooks.on('renderJournalDirectory', (_app, element) => {
        if (!game.user.isGM) return;
        const actions = element.querySelector('.header-actions');
        if (!actions || actions.querySelector(`.${BUTTON_CLASS}`)) return;
        actions.append(newDesignButton());
    });
}
