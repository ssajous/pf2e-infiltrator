// The folders the Import Infiltration dialog offers, from a sidebar directory's tree.

/** A node of a directory tree as Foundry builds it (`directory-collection-mixin.mjs`, `#buildTree`): the root has no folder. */
export interface FolderNode {
    folder: { id: string; name: string } | null;
    children: FolderNode[];
}

export interface FolderOption {
    id: string;
    /** The folder's name after its ancestors', so that two folders of one name can be told apart. */
    path: string;
}

const PATH_SEPARATOR = ' / ';

/** Every folder of a tree, each parent before its children, in the tree's own order: the order the sidebar shows. */
export function folderOptions(tree: FolderNode, ancestors: string[] = []): FolderOption[] {
    return tree.children.flatMap((child) => {
        if (!child.folder) return [];
        const names = [...ancestors, child.folder.name];
        return [{ id: child.folder.id, path: names.join(PATH_SEPARATOR) }, ...folderOptions(child, names)];
    });
}
