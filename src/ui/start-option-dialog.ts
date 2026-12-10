import { localize } from '../foundry/i18n';
import type { Design } from '../rules/schema/design';

/** No start option chosen: the dialog was closed. */
export const CANCELLED = Symbol('cancelled');

/**
 * Asks the GM how the infiltration begins: when a run starts, or when a design with preparation locks it. A design
 * without start options begins with none, without asking.
 */
export async function chooseStartOption(design: Design): Promise<string | undefined | typeof CANCELLED> {
    if (design.startOptions.length === 0) return undefined;
    const chosen = await foundry.applications.api.DialogV2.wait({
        window: { title: localize('StartRun.Title') },
        content: `<p>${localize('StartRun.Prompt')}</p>`,
        buttons: design.startOptions.map(({ id, label }, index) => ({ action: id, label, default: index === 0 })),
    });
    return chosen ?? CANCELLED;
}
