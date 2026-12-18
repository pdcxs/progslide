export interface TreeFileNode {
  type: 'file';
  name: string;
  path: string;
}

export interface TreeDirNode {
  type: 'dir';
  name: string;
  path: string;
  children: TreeNode[];
}

export type TreeNode = TreeFileNode | TreeDirNode;

export function buildFileTree(paths: string[]): TreeNode[] {
  interface MutableDir {
    type: 'dir';
    name: string;
    path: string;
    children: Map<string, MutableDir | TreeFileNode>;
  }
  const root = new Map<string, MutableDir | TreeFileNode>();
  for (const raw of paths) {
    const path = raw.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (!path) continue;
    const parts = path.split('/');
    let level = root;
    let prefix = '';
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      prefix = prefix ? `${prefix}/${part}` : part;
      const last = i === parts.length - 1;
      const existing = level.get(part);
      if (last) {
        if (!existing) level.set(part, { type: 'file', name: part, path: prefix });
      } else {
        if (existing && existing.type === 'dir') {
          level = existing.children;
        } else {
          const dir: MutableDir = { type: 'dir', name: part, path: prefix, children: new Map() };
          level.set(part, dir);
          level = dir.children;
        }
      }
    }
  }
  const convert = (map: Map<string, MutableDir | TreeFileNode>): TreeNode[] => {
    const out: TreeNode[] = [];
    for (const node of map.values()) {
      if (node.type === 'dir') {
        out.push({ type: 'dir', name: node.name, path: node.path, children: convert(node.children) });
      } else out.push(node);
    }
    out.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
    return out;
  };
  return convert(root);
}

export function ancestorDirectories(paths: string[]): Set<string> {
  const dirs = new Set<string>();
  for (const raw of paths) {
    const parts = raw.replace(/\\/g, '/').split('/');
    let prefix = '';
    for (let i = 0; i < parts.length - 1; i++) {
      prefix = prefix ? `${prefix}/${parts[i]}` : parts[i];
      dirs.add(prefix);
    }
  }
  return dirs;
}

export function parseGeneratedPaths(raw: string): string[] {
  return raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((p) => p.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+|\/+$/g, ''))
    .filter(Boolean);
}
