import { Node } from '@tiptap/core';

export type MentionTarget = {
  type: 'jogo' | 'listas' | 'entrada' | 'diario';
  owner?: string;
  id: string;
};

/** As menções são salvas como links internos, inclusive nas publicações anteriores. */
export function mentionTarget(href: string): MentionTarget | null {
  const direct = /^\/(jogo|listas)\/([\w-]+)$/.exec(href);
  if (direct)
    return { type: direct[1] === 'jogo' ? 'jogo' : 'listas', id: direct[2] };
  const match =
    /^\/player\/([\w-]+)\/(listas|entrada|diario)\/([\w-][\w.-]*)$/.exec(href);
  if (!match) return null;
  return {
    owner: match[1],
    type: match[2] as MentionTarget['type'],
    id: match[3],
  };
}

export const InlineMention = Node.create({
  name: 'inlineMention',
  priority: 1100,
  inline: true,
  group: 'inline',
  atom: true,
  selectable: true,
  addAttributes() {
    return { href: { default: null }, label: { default: '' } };
  },
  parseHTML() {
    return [
      {
        tag: 'a[href]',
        priority: 100,
        getAttrs: (element) => {
          const href = element.getAttribute('href') ?? '';
          return mentionTarget(href) && element.textContent
            ? { href, label: element.textContent }
            : false;
        },
      },
    ];
  },
  renderHTML({ node }) {
    return ['a', { href: node.attrs['href'] }, node.attrs['label']];
  },
  renderText({ node }) {
    return node.attrs['label'];
  },
});
