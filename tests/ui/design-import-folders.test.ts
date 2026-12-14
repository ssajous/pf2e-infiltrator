import { describe, expect, it } from 'vitest';
import { type FolderNode, folderOptions } from '../../src/ui/design-import/folders';

const node = (id: string, children: FolderNode[] = []): FolderNode => ({
    folder: { id, name: id.toUpperCase() },
    children,
});
const root = (children: FolderNode[]): FolderNode => ({ folder: null, children });

describe('the folders the Import Infiltration dialog offers', () => {
    it('lists folders in tree order with their paths', () => {
        const tree = root([node('b', [node('c', [node('d')])]), node('a')]);
        expect(folderOptions(tree)).toEqual([
            { id: 'b', path: 'B' },
            { id: 'c', path: 'B / C' },
            { id: 'd', path: 'B / C / D' },
            { id: 'a', path: 'A' },
        ]);
    });

    it('lists nothing for a tree without folders', () => {
        expect(folderOptions(root([]))).toEqual([]);
    });
});
