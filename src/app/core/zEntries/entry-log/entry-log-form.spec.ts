import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuthStore } from '../../auth/auth.store';
import { RatingsService } from '../../ratings/ratings.service';
import { PlatformsRepository } from '../platforms.repository';
import { ZEntryService } from '../zEntries.service';
import { ZEntryRow } from '../zEntries.types';
import { formatHours, parseHours, UiEntryLogForm } from './entry-log-form';

describe('UiEntryLogForm', () => {
  const game = { $id: 'g1', name: 'Hollow Knight' };
  const entry = {
    $id: 'r1',
    gameId: 'g1',
    ownerFingerprint: 'f1',
    status: 'completed',
    finishedAt: '2026-03-10T00:00:00.000+00:00',
    startedAt: null,
    replays: null,
    playtimeMinutes: 750,
    playedPlatformId: null,
    playedPlatform: null,
    completionType: null,
  } as unknown as ZEntryRow;
  let fixture: ComponentFixture<UiEntryLogForm>;
  let form: UiEntryLogForm;
  let saveDetails: jasmine.Spy;
  let getOwnNotes: jasmine.Spy;
  let getMyRating: jasmine.Spy;
  let upsertRating: jasmine.Spy;

  async function setup(current: ZEntryRow | null = entry) {
    saveDetails = jasmine
      .createSpy('saveDetails')
      .and.callFake(async (_fp, _game, base, patch) => ({
        entry: {
          ...base,
          ...patch,
          ...(patch.finishedAt
            ? { finishedAt: patch.finishedAt + 'T00:00:00.000+00:00' }
            : {}),
        },
        note: patch.note ?? 'anterior',
      }));
    getOwnNotes ??= jasmine.createSpy('getOwnNotes').and.resolveTo({ g1: 'anterior' });
    getMyRating ??= jasmine.createSpy('getMyRating').and.resolveTo({
      rating: 4,
      title: 'Obra-prima',
      content: '<p>Texto da review</p>',
    });
    upsertRating = jasmine
      .createSpy('upsertRating')
      .and.callFake(async (_id, payload) => payload);
    TestBed.configureTestingModule({
      imports: [UiEntryLogForm],
      providers: [
        {
          provide: AuthStore,
          useValue: { profile: signal({ fingerprint: 'f1' }) },
        },
        { provide: ZEntryService, useValue: { saveDetails, getOwnNotes } },
        { provide: RatingsService, useValue: { getMyRating, upsertRating } },
        {
          provide: PlatformsRepository,
          useValue: {
            list: async () => [{ value: 'ps5', label: 'PlayStation 5' }],
          },
        },
      ],
    });
    fixture = TestBed.createComponent(UiEntryLogForm);
    fixture.componentRef.setInput('game', game);
    fixture.componentRef.setInput('entry', current);
    fixture.componentRef.setInput('variant', 'sheet');
    form = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  afterEach(() => {
    getOwnNotes = undefined as any;
    getMyRating = undefined as any;
  });

  const submit = () =>
    fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement;
  const hoursInput = () =>
    fixture.nativeElement.querySelector('input[id$="-hours"]') as HTMLInputElement;
  const playtimeButtons = () =>
    Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('[aria-label="Adicionar tempo de jogo"] button'),
    );

  it('starts from the saved entry, private note and rating, with nothing to save', async () => {
    await setup();
    expect(form.values()).toEqual(
      jasmine.objectContaining({
        finishedAt: '2026-03-10',
        hours: '12h30',
        note: 'anterior',
        rating: 4,
      }),
    );
    expect(form.hasChanges()).toBeFalse();
    expect(submit().disabled).toBeTrue();
    expect(playtimeButtons()).toEqual([]);
  });

  it('adds all four shortcuts to the current playtime and only saves on submit', async () => {
    const playing = { ...entry, status: 'playing', finishedAt: null } as ZEntryRow;
    await setup(playing);

    const buttons = playtimeButtons();
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      '+30min', '+1h', '+2h', '+5h',
    ]);
    for (const button of buttons) button.click();
    fixture.detectChanges();

    expect(hoursInput().value).toBe('21');
    expect(saveDetails).not.toHaveBeenCalled();
    submit().click();
    await fixture.whenStable();
    expect(saveDetails).toHaveBeenCalledOnceWith('f1', 'g1', playing, {
      playtimeMinutes: 1260,
    });
  });

  it('adds playtime from zero or a manual edit in the inline form', async () => {
    await setup({ ...entry, status: 'playing', playtimeMinutes: null } as ZEntryRow);
    fixture.componentRef.setInput('variant', 'inline');
    fixture.detectChanges();

    playtimeButtons()[0].click();
    fixture.detectChanges();
    expect(hoursInput().value).toBe('0h30');

    const input = hoursInput();
    input.value = 'muito';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(playtimeButtons().every((button) => button.disabled)).toBeTrue();

    input.value = '1,25';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    playtimeButtons()[0].click();
    fixture.detectChanges();
    expect(input.value).toBe('1h45');
  });

  it('saves only what changed, in one step, without touching the status', async () => {
    await setup();
    form.set('startedAt', '2026-02-01');
    form.set('replays', '1');
    form.set('note', '  Zerei no sofá  ');
    form.setRating(4.5);
    const saved = jasmine.createSpy('saved');
    form.saved.subscribe(saved);
    await form.save();
    expect(saveDetails).toHaveBeenCalledOnceWith('f1', 'g1', entry, {
      startedAt: '2026-02-01',
      replays: 1,
      note: 'Zerei no sofá',
    });
    expect(saveDetails.calls.argsFor(0)[3].status).toBeUndefined();
    // A review existente (título e texto) é preservada ao mudar a nota.
    expect(upsertRating).toHaveBeenCalledOnceWith('g1', {
      rating: 4.5,
      title: 'Obra-prima',
      content: '<p>Texto da review</p>',
    });
    expect(saved).toHaveBeenCalledWith(
      jasmine.objectContaining({ detailsSaved: true, rating: 4.5 }),
    );
    expect(form.hasChanges()).toBeFalse();
  });

  it('rejects a start after the finish without any request', async () => {
    await setup();
    form.set('startedAt', '2026-04-01');
    await form.save();
    expect(saveDetails).not.toHaveBeenCalled();
    expect(form.invalid()).toBe('startedAt');
    expect(form.error()).toContain('início');
  });

  it('rejects future dates', async () => {
    await setup();
    form.set('finishedAt', '2999-01-01');
    await form.save();
    expect(saveDetails).not.toHaveBeenCalled();
    expect(form.invalid()).toBe('finishedAt');
  });

  it('never sends the note when it could not be loaded', async () => {
    getOwnNotes = jasmine.createSpy('getOwnNotes').and.rejectWith(new Error('x'));
    await setup();
    expect(form.noteState()).toBe('error');
    form.set('note', 'algo');
    form.set('hours', '13');
    await form.save();
    expect(saveDetails.calls.argsFor(0)[3]).toEqual({ playtimeMinutes: 780 });
  });

  it('keeps the form open on a partial failure and retries only what failed', async () => {
    await setup();
    upsertRating.and.rejectWith(new Error('falhou'));
    form.set('replays', '2');
    form.setRating(5);
    const saved = jasmine.createSpy('saved');
    form.saved.subscribe(saved);
    await form.save();
    expect(saved).not.toHaveBeenCalled();
    expect(form.error()).toContain('nota');
    upsertRating.and.callFake(async (_id, payload) => payload);
    saveDetails.calls.reset();
    await form.save();
    expect(saveDetails).not.toHaveBeenCalled();
    expect(upsertRating).toHaveBeenCalledTimes(2);
    expect(saved).toHaveBeenCalled();
  });

  it('does not allow saving details without a played status', async () => {
    await setup({ ...entry, status: 'wishlist' } as ZEntryRow);
    form.set('hours', '3');
    expect(form.canSave()).toBeFalse();
    await form.save();
    expect(saveDetails).not.toHaveBeenCalled();
  });

  it('shows a server rule message from the API', async () => {
    await setup();
    saveDetails.and.rejectWith(
      Object.assign(
        new Error(
          JSON.stringify({ message: 'A data não pode estar no futuro.', statusCode: 400 }),
        ),
        { status: 400 },
      ),
    );
    form.set('replays', '3');
    await form.save();
    expect(form.error()).toContain('A data não pode estar no futuro.');
  });

  it('untouched fields follow a newer entry; edited ones are kept', async () => {
    await setup();
    form.set('hours', '20');
    fixture.componentRef.setInput('entry', {
      ...entry,
      playtimeMinutes: 60,
      replays: 4,
    });
    fixture.detectChanges();
    expect(form.values().hours).toBe('20');
    expect(form.values().replays).toBe('4');
  });

  it('reads hours the way people write them', () => {
    expect(parseHours('')).toBeNull();
    expect(parseHours('12')).toBe(720);
    expect(parseHours('12,5')).toBe(750);
    expect(parseHours('12.5h')).toBe(750);
    expect(parseHours('12h30')).toBe(750);
    expect(parseHours('12:30')).toBe(750);
    expect(parseHours('45min')).toBe(45);
    expect(parseHours('12h75')).toBeNaN();
    expect(parseHours('muito')).toBeNaN();
    expect(formatHours(750)).toBe('12h30');
    expect(formatHours(720)).toBe('12');
  });

  it('does not see "12,5" as a change when 12h30 is already saved', async () => {
    await setup();
    form.set('hours', '12,5');
    expect(form.hasChanges()).toBeFalse();
    form.set('hours', '13');
    await form.save();
    expect(saveDetails.calls.argsFor(0)[3]).toEqual({ playtimeMinutes: 780 });
  });

  it('shows an unreadable amount of hours next to the field', async () => {
    await setup();
    form.set('hours', 'muito');
    await form.save();
    expect(saveDetails).not.toHaveBeenCalled();
    expect(form.invalid()).toBe('hours');
    fixture.detectChanges();
    const alert = fixture.nativeElement.querySelector('input[aria-invalid="true"] ~ [role="alert"]');
    expect(alert?.textContent).toContain('12h30');
    expect(form.footerError()).toBe('');
  });

  it('offers "Hoje" on the dates and clears it again', async () => {
    await setup();
    const link = (text: string) =>
      Array.from(
        fixture.nativeElement.querySelectorAll('button.entry-link'),
      ).find((b: any) => b.textContent.trim() === text) as HTMLButtonElement;
    link('Hoje').click();
    fixture.detectChanges();
    expect(form.values().startedAt).toBe(form.today);
    expect(link('Limpar')).toBeTruthy();
    link('Limpar').click();
    expect(form.values().startedAt).toBe('');
  });

  it('confirms the save in the form itself', async () => {
    await setup();
    form.set('replays', '2');
    await form.save();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Registro salvo');
    form.set('replays', '3');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('Registro salvo');
  });
});
