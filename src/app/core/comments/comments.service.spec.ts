import { TestBed } from '@angular/core/testing';
import { BlocksStore } from '../safety/blocks.store';
import { CommentsRepository } from './comments.repository';
import { CommentService } from './comments.service';

describe('CommentService com bloqueios', () => {
  it('não mostra comentários de perfis que a pessoa bloqueou (leitura direta da tabela)', async () => {
    const rows = [
      { $id: 'c1', userProfile: { $id: 'p-bia', gamertag: 'bia' } },
      { $id: 'c2', userProfile: { $id: 'p-caio', gamertag: 'caio' } },
    ];
    const repo = { list: jasmine.createSpy().and.resolveTo({ rows, total: 2 }) };
    const blocked = new Set(['p-bia']);
    TestBed.configureTestingModule({
      providers: [
        { provide: CommentsRepository, useValue: repo },
        {
          provide: BlocksStore,
          useValue: {
            withoutBlocked: async (items: any[], authorOf: (item: any) => string) =>
              items.filter((item) => !blocked.has(authorOf(item))),
          },
        },
      ],
    });
    const service = TestBed.inject(CommentService);

    const result = await service.getComments('g1', { onlyRootComments: true });

    expect(result.rows.map((row) => row.$id)).toEqual(['c2']);
    blocked.clear();
    const restored = await service.getComments('g1');
    expect(restored.rows.length).toBe(2);
  });
});
