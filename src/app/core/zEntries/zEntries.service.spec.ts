import { TestBed } from '@angular/core/testing';
import { AcquisitionAnalytics } from '../acquisition/acquisition-analytics.service';
import { ZEntriesRepository } from './zEntries.repository';
import { ZEntryService } from './zEntries.service';
import { diaryDay } from './zEntries.types';

describe('ZEntryService diary details', () => {
  let repository: jasmine.SpyObj<ZEntriesRepository>;
  let service: ZEntryService;
  const current = {
    $id: 'r1',
    gameId: 'g1',
    ownerFingerprint: 'f1',
    status: 'completed',
  } as any;

  beforeEach(() => {
    repository = jasmine.createSpyObj<ZEntriesRepository>('repo', [
      'saveDetails',
      'createLog',
      'getNotes',
    ]);
    TestBed.configureTestingModule({
      providers: [
        { provide: ZEntriesRepository, useValue: repository },
        { provide: AcquisitionAnalytics, useValue: { emit: () => undefined } },
      ],
    });
    service = TestBed.inject(ZEntryService);
  });

  it('writes the diary through the explicit endpoint, never the status toggle', async () => {
    repository.saveDetails.and.resolveTo({
      entry: { ...current, replays: 1 },
      note: 'nota',
    });
    const result = await service.saveDetails('f1', 'g1', current, {
      replays: 1,
      note: 'nota',
    });
    expect(repository.saveDetails).toHaveBeenCalledWith('g1', {
      replays: 1,
      note: 'nota',
    });
    expect(repository.createLog).not.toHaveBeenCalled();
    expect(result.note).toBe('nota');
  });

  it('falls back to the legacy write for old fields when the API lacks the route', async () => {
    repository.saveDetails.and.rejectWith(
      Object.assign(new Error('Not Found'), { status: 404 }),
    );
    repository.createLog.and.resolveTo({ ...current, playtimeMinutes: 90 });
    const result = await service.saveDetails('f1', 'g1', current, {
      playtimeMinutes: 90,
    });
    expect(repository.createLog).toHaveBeenCalledWith('f1', 'g1', current, {
      playtimeMinutes: 90,
    });
    expect(result.entry.playtimeMinutes).toBe(90);
    expect(result.entry.status).toBe('completed');
  });

  it('does not silently drop new fields against an old API', async () => {
    repository.saveDetails.and.rejectWith(
      Object.assign(new Error('Not Found'), { status: 404 }),
    );
    await expectAsync(
      service.saveDetails('f1', 'g1', current, { finishedAt: '2026-01-01' }),
    ).toBeRejected();
    expect(repository.createLog).not.toHaveBeenCalled();
  });

  it('surfaces validation errors instead of retrying', async () => {
    repository.saveDetails.and.rejectWith(
      Object.assign(new Error('Bad Request'), { status: 400 }),
    );
    await expectAsync(
      service.saveDetails('f1', 'g1', current, { playtimeMinutes: 1 }),
    ).toBeRejected();
    expect(repository.createLog).not.toHaveBeenCalled();
  });

  it('reads diary dates as calendar days without time zone shifts', () => {
    expect(diaryDay('2026-03-10T00:00:00.000+00:00')).toBe('2026-03-10');
    expect(diaryDay(null)).toBeNull();
    expect(diaryDay('ontem')).toBeNull();
  });
});
