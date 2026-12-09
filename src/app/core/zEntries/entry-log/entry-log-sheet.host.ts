import { Injectable } from '@angular/core';
import { GlobalHostRegistry } from './global-host';

@Injectable({ providedIn: 'root' })
export class EntryLogSheetHostRegistry extends GlobalHostRegistry {}
