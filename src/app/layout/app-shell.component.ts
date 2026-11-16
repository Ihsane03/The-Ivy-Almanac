import { Component, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NgFor, NgIf } from '@angular/common';

interface NavItem { path: string; label: string; icon: string; }

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NgFor, NgIf],
  template: `
    <div class="shell" [class.collapsed]="collapsed()">
      <main class="main">
        <router-outlet></router-outlet>
      </main>
      <aside class="sidebar">
        <div class="sidebar-top">
          <div class="brand" *ngIf="!collapsed()">
            <div class="brand-mark">PL</div>
            <div class="brand-text">
              <div class="brand-title">Personal Life</div>
              <div class="brand-sub">Dashboard</div>
            </div>
          </div>
          <button class="collapse-btn" (click)="collapsed.set(!collapsed())" [attr.aria-label]="collapsed() ? 'Expand sidebar' : 'Collapse sidebar'">
            {{ collapsed() ? '◀' : '▶' }}
          </button>
        </div>
        <nav class="nav">
          <a *ngFor="let item of nav" [routerLink]="item.path" routerLinkActive="active" class="nav-item" [title]="item.label">
            <span class="nav-icon">{{ item.icon }}</span>
            <span class="nav-label" *ngIf="!collapsed()">{{ item.label }}</span>
          </a>
        </nav>
        <div class="sidebar-foot" *ngIf="!collapsed()">Frontend-first build · Local data</div>
      </aside>
      <nav class="mobile-nav">
        <a *ngFor="let item of nav" [routerLink]="item.path" routerLinkActive="active" class="mobile-item">
          <span>{{ item.icon }}</span><span>{{ item.short }}</span>
        </a>
      </nav>
    </div>
  `,
  styles: [`
    .shell { display:flex; min-height:100vh; background: var(--wb-cream, #fdfbf7); }
    .main { flex:1; min-width:0; padding: 24px 24px 80px; }
    .sidebar { width: 260px; border-left:1px solid var(--wb-border,#e8e6e0); background: #fff; display:flex; flex-direction:column; position:sticky; top:0; height:100vh; }
    .shell.collapsed .sidebar { width: 72px; }
    .sidebar-top { display:flex; align-items:center; justify-content:space-between; padding:16px; border-bottom:1px solid var(--wb-border,#e8e6e0); gap:8px; }
    .brand { display:flex; align-items:center; gap:10px; min-width:0; }
    .brand-mark { width:36px; height:36px; border-radius:10px; background: var(--wb-primary,#572344); color:#fff; display:flex; align-items:center; justify-content:center; font-weight:700; }
    .brand-title { font-weight:700; color: var(--wb-text-primary,#151A3B); font-size:14px; }
    .brand-sub { font-size:12px; color: var(--wb-text-secondary,#4A4740); }
    .collapse-btn { border:1px solid var(--wb-border,#e8e6e0); background:#fff; border-radius:8px; width:32px; height:32px; cursor:pointer; }
    .nav { padding:12px; display:flex; flex-direction:column; gap:6px; }
    .nav-item { display:flex; align-items:center; gap:12px; padding:10px 12px; border-radius:10px; color: var(--wb-text-secondary,#4A4740); text-decoration:none; font-weight:500; }
    .nav-item:hover { background: rgba(87,35,68,0.06); color: var(--wb-primary,#572344); }
    .nav-item.active { background: var(--wb-primary,#572344); color:#fff; }
    .nav-icon { width:22px; text-align:center; font-size:18px; }
    .sidebar-foot { margin-top:auto; padding:14px 16px; font-size:12px; color: var(--wb-text-secondary); border-top:1px solid var(--wb-border,#e8e6e0); }
    .mobile-nav { display:none; }
    @media (max-width: 900px) {
      .sidebar { display:none; }
      .main { padding:16px 16px 96px; }
      .mobile-nav { display:flex; position:fixed; bottom:0; left:0; right:0; background:#fff; border-top:1px solid var(--wb-border,#e8e6e0); justify-content:space-around; padding:8px 4px 10px; z-index:50; }
      .mobile-item { display:flex; flex-direction:column; align-items:center; gap:2px; font-size:11px; color: var(--wb-text-secondary); text-decoration:none; padding:4px 8px; border-radius:8px; }
      .mobile-item.active { color: var(--wb-primary,#572344); font-weight:600; }
    }
  `]
})
export class AppShellComponent {
  collapsed = signal(false);
  nav: (NavItem & { short: string })[] = [
    { path: '/calendar', label: 'Calendar', short: 'Calendar', icon: '📅' },
    { path: '/people', label: 'People in My Life', short: 'People', icon: '👥' },
    { path: '/wardrobe', label: 'Personal Wardrobe', short: 'Wardrobe', icon: '👗' },
    { path: '/account', label: 'Personal Account', short: 'Account', icon: '💳' },
  ];
}
