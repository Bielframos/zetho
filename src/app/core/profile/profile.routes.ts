import { userGuard } from '../auth/auth.guards';
import { AppProfileLayout } from '../../shared/app/profile-layout/profile-layout';
import { ConnectionsPage } from './pages/connections/connections';
import { ListPage } from './pages/list/list';
import { ListsPage } from './pages/lists/lists';
import { ProfilePage } from './pages/profile/profile';
import { ProfileReviewsPage } from './pages/reviews/reviews';
import { profileResolver } from './profile.resolver';

export const PROFILE_ROUTES = [
  {
    path: 'player/:gamertag/comparar',
    canMatch: [userGuard],
    loadComponent: () =>
      import('./pages/comparison/comparison').then(
        (m) => m.ProfileComparisonPage,
      ),
  },
  {
    path: 'player/:gamertag',
    component: AppProfileLayout,
    resolve: {
      profile: profileResolver,
    },
    children: [
      { path: '', component: ProfilePage },
      { path: 'listas', component: ListsPage },
      { path: 'listas/:slug', component: ListPage },
      {
        path: 'entrada/:id',
        loadComponent: () => import('./pages/record').then((m) => m.ProfileRecordPage),
      },
      {
        path: 'diario/:id',
        data: { diary: true },
        loadComponent: () => import('./pages/record').then((m) => m.ProfileRecordPage),
      },
      { path: 'conexoes', component: ConnectionsPage },
      { path: 'reviews', component: ProfileReviewsPage },
      {
        path: 'conquistas',
        loadComponent: () =>
          import('../achievements/pages/achievements/achievements').then(
            (m) => m.ProfileAchievementsPage,
          ),
      },
      {
        path: 'diario',
        loadComponent: () =>
          import('./pages/diary/diary').then((m) => m.ProfileDiaryPage),
      },
      {
        path: 'estatisticas',
        loadComponent: () =>
          import('./pages/stats/stats').then((m) => m.ProfileStatsPage),
      },
      // URLs antigas da retrospectiva (removida) levam às estatísticas. Com parâmetro, o redirect precisa ser função: a forma em texto entra em laço no SSR.
      { path: 'retrospectiva', redirectTo: 'estatisticas', pathMatch: 'full' as const },
      {
        path: 'retrospectiva/:ano',
        pathMatch: 'full' as const,
        redirectTo: () => 'estatisticas',
      },
    ],
  },
];
