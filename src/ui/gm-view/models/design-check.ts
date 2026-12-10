import { type DesignWarning, checkDesign } from '../../../rules/checker';
import type { GmViewInput } from './input';

export interface DesignCheckModel {
    noParty: boolean;
    warnings: DesignWarning[];
}

/** The design checker's warnings, and whether there is no active party to track PCs with. */
export function designCheckModel({ design, partyFound }: GmViewInput): DesignCheckModel {
    return { noParty: !partyFound, warnings: checkDesign(design) };
}
