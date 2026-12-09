import { SystemLists } from '../lists/system-lists';
import { Routes } from '@angular/router';
import { adminGuard } from '../auth/auth.guards';
import { AdminLayout } from './layout/admin-layout';
import { AdminGamesPage } from './pages/admin-games/admin-games';
import { AdminProfilesPage } from './pages/admin-profiles/admin-profiles';
import { AdminRafflesPage } from './pages/admin-raffles/admin-raffles';
import { AdminThemesPage } from './pages/admin-themes/admin-themes';

/**
 * Filhas de `/admin`, carregadas via `loadChildren` a partir de
 * `app.routes.ts`. O prefixo `admin` vive lá; aqui os paths são relativos.
 */
export const ADMIN_ROUTES_CHILDREN: Routes = [
  {
    path: '',
    component: AdminLayout,
    canMatch: [adminGuard],
    title: 'Zetho | Painel Admin',
    children: [
      { path: '', redirectTo: 'games', pathMatch: 'full' },
      { path: 'listas-editoriais', redirectTo: 'listas', pathMatch: 'full' },
      {
        path: 'listas',
        component: SystemLists,
        title: 'Admin | Listas oficiais',
      },
      {
        path: 'listas/:slug',
        loadComponent: () =>
          import('../profile/pages/list/list').then((m) => m.ListPage),
        data: { systemList: true, adminEditor: true },
        title: 'Admin | Revisar lista',
      },
      { path: 'games', component: AdminGamesPage, title: 'Admin | Games' },
      { path: 'perfis', component: AdminProfilesPage, title: 'Admin | Perfis' },
      {
        path: 'sorteios',
        component: AdminRafflesPage,
        title: 'Admin | Sorteios',
      },
      { path: 'temas', component: AdminThemesPage, title: 'Admin | Temas' },
      {
        path: 'moderacao',
        loadComponent: () =>
          import('./pages/admin-moderation/admin-moderation').then(
            (m) => m.AdminModerationPage,
          ),
        title: 'Admin | Moderação',
      },
    ],
  },
];
