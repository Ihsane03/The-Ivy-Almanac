import { Component } from '@angular/core';

@Component({
  selector: 'app-account-page',
  standalone: true,
  template: `
    <div class="page">
      <header class="page-header">
        <div>
          <h1>Personal Account</h1>
          <p class="subtitle">A dedicated space for personal finances — prepared for future integration.</p>
        </div>
      </header>

      <section class="card empty-state">
        <div class="icon">💳</div>
        <h2>Financial data not yet connected</h2>
        <p>
          This section is reserved for your personal transactions and spending insights. No financial data
          has been imported and no transactions are shown because none have been connected yet.
        </p>
        <p class="muted">
          When your Google Sheet is provided, its actual structure will be inspected before designing the
          import and data model. Future support will include importing existing transactions, categorizing
          expenses, search and filtering, spending statistics, and financial trend visualizations — all
          within a module kept independent from Calendar, People, and Wardrobe.
        </p>
        <div class="planned">
          <h3>Planned capabilities</h3>
          <ul>
            <li>Import existing transaction data from the provided sheet</li>
            <li>Display and manage transactions</li>
            <li>Categorize expenses</li>
            <li>Search and filter transactions</li>
            <li>Spending statistics and financial trend visualizations</li>
          </ul>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .page { display:flex; flex-direction:column; gap:16px; }
    .page-header h1 { margin:0; font-size:28px; color: var(--wb-text-primary,#151A3B); }
    .subtitle { margin:4px 0 0; color: var(--wb-text-secondary,#4A4740); }
    .card { background:#fff; border:1px solid var(--wb-border,#e8e6e0); border-radius:14px; padding:24px; }
    .empty-state { max-width: 760px; }
    .icon { font-size:42px; margin-bottom:8px; }
    h2 { margin:0 0 8px; color: var(--wb-text-primary,#151A3B); }
    p { line-height:1.6; color: var(--wb-text-primary,#151A3B); }
    .muted { color: var(--wb-text-secondary,#4A4740); }
    .planned { margin-top:16px; padding-top:16px; border-top:1px solid var(--wb-border,#e8e6e0); }
    .planned h3 { margin:0 0 8px; font-size:16px; }
    ul { margin:0; padding-left:20px; color: var(--wb-text-secondary,#4A4740); }
    li { margin:6px 0; }
  `]
})
export class AccountPage {}
