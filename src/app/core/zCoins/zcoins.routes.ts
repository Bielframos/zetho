import { Routes } from '@angular/router';
import { userGuard } from '../auth/auth.guards';
import { ShopPage } from './pages/shop/shop';

export const ZCOINS_ROUTES: Routes = [
  {
    // Endereço antigo do placar semanal; o ranking vive em /ranking.
    path: 'zcoins/leaderboard/weekly',
    redirectTo: '/ranking',
    pathMatch: 'full',
  },
  {
    path: 'loja',
    canMatch: [userGuard],
    component: ShopPage,
    title: 'Zetho | Loja (Z Shop)',
  },
];
