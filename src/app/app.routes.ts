import { Routes } from '@angular/router';
import { AppShellComponent } from './layout/app-shell.component';

export const routes: Routes = [
  {
    path: '',
    component: AppShellComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'calendar' },
      { path: 'calendar', loadComponent: () => import('./features/calendar/calendar.page').then(m => m.CalendarPage) },
      { path: 'people', loadComponent: () => import('./features/people/people.page').then(m => m.PeoplePage) },
      { path: 'people/:id', loadComponent: () => import('./features/people/person-detail.page').then(m => m.PersonDetailPage) },
      { path: 'wardrobe', loadComponent: () => import('./features/wardrobe/wardrobe.page').then(m => m.WardrobePage) },
      { path: 'account', loadComponent: () => import('./features/account/account.page').then(m => m.AccountPage) },
      { path: '**', redirectTo: 'calendar' },
    ],
  },
];
