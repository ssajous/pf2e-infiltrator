import { templatePath } from '../templates';
import { FIELD_PARTIALS } from './models/form';

const editorTemplate = (name: string): string => templatePath(`editor/${name}.hbs`);

/** Every template a field is drawn with: the frame round each field, and a widget for each kind of field. */
const FIELD_TEMPLATES = [
    editorTemplate('field'),
    ...FIELD_PARTIALS.map((partial) => editorTemplate(`fields/${partial}`)),
];

/**
 * The parts of edit mode below core's page header (spec section 19): a notice across the top, then the navigation,
 * the selected part or element, and the design check, each scrolling on its own so that a redraw keeps its place.
 */
export const EDITOR_PARTS: Record<string, HandlebarsTemplatePart> = {
    notice: { template: editorTemplate('notice') },
    navigation: { template: editorTemplate('navigation'), templates: [editorTemplate('nav-item')], scrollable: [''] },
    main: { template: editorTemplate('main'), templates: FIELD_TEMPLATES, scrollable: [''] },
    side: { template: editorTemplate('side'), templates: [editorTemplate('feasibility')], scrollable: [''] },
};

/** The parts a change inside which the editor handles, rather than core's form submission. */
export const EDITOR_PART_SELECTOR = Object.keys(EDITOR_PARTS)
    .map((part) => `[data-application-part="${part}"]`)
    .join(', ');

/** Room for a navigation column, the form and the design check side by side on a 1280 by 800 screen. */
export const EDITOR_POSITION = { width: 1200, height: 760 };
