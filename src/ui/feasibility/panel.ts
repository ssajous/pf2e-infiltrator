// Draws the feasibility panel into any element and redraws it, alone, when its own controls change. A host (the
// design sheet, the GM view, the editor) gives an element, the design, and an inputs object it keeps, so that the
// choices survive the host's own re-renders.
import type { Design } from '../../rules/schema/design';
import { templatePath } from '../templates';
import { type FeasibilityInputs, INPUT_BOUNDS, boundedInput } from '../../foundry/feasibility-inputs';
import { feasibilityPanelModel } from './model';

export interface FeasibilitySource {
    design: Design;
    /** Whether the inputs' defaults came from a real party; without one the panel says the size and level are guesses. */
    partyFound: boolean;
}

const TEMPLATE = templatePath('feasibility/panel.hbs');

/** What each mounted element draws, so one listener per element serves every redraw. */
const mounted = new WeakMap<
    HTMLElement,
    { source: FeasibilitySource; inputs: FeasibilityInputs; onInput?: InputListener | undefined }
>();

/** Told of each input the GM changes on the panel, after the change: a host that keeps only those uses it. */
export type InputListener = <Key extends keyof FeasibilityInputs>(key: Key, value: FeasibilityInputs[Key]) => void;

const isBounded = (key: string): key is keyof typeof INPUT_BOUNDS => key in INPUT_BOUNDS;

async function draw(root: HTMLElement): Promise<void> {
    const mount = mounted.get(root);
    if (!mount) return;
    const model = feasibilityPanelModel(mount.source.design, mount.inputs, mount.source.partyFound);
    root.innerHTML = await foundry.applications.handlebars.renderTemplate(TEMPLATE, model);
}

function onChange(root: HTMLElement, event: Event): void {
    const control = event.target;
    const mount = mounted.get(root);
    if (!mount || !(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) return;
    const key = control.dataset.feasibilityInput;
    if (key === undefined) return;
    // The panel's own controls change only the panel: the host never sees the event.
    event.stopPropagation();
    if (key === 'startOption') {
        mount.inputs.startOption = control.value;
        mount.onInput?.('startOption', control.value);
    } else if (isBounded(key)) {
        mount.inputs[key] = boundedInput(key, Number(control.value));
        mount.onInput?.(key, mount.inputs[key]);
    }
    void draw(root);
}

/**
 * Draws the panel for `source` into `root`, and redraws it when the GM changes its party size, level, Edge Points or
 * start option. `inputs` is changed in place: keep it to open the panel again with the same choices. `onInput`, if
 * given, is told of each change too.
 */
export async function mountFeasibilityPanel(
    root: HTMLElement,
    source: FeasibilitySource,
    inputs: FeasibilityInputs,
    onInput?: InputListener,
): Promise<void> {
    if (!mounted.has(root)) root.addEventListener('change', (event) => onChange(root, event));
    mounted.set(root, { source, inputs, onInput });
    await draw(root);
}
